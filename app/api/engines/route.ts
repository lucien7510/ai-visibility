import { NextResponse } from "next/server";
import { detectArkKeyKind } from "@/lib/ark-detect";
import { mutate, readDb } from "@/lib/db";
import {
  ARK_BASE_PLAN,
  ARK_BASE_STANDARD,
  arkEndpointKind,
  deriveShort,
  enableEngineWithExclusion,
  GATEWAY_MAP,
  gatewayOf,
  nextGatewayEngineId,
  normalizeModelId,
  type ArkEndpointKind,
  type GatewayId,
} from "@/lib/platforms";
import { engineKey, isGatewayConfigured, isGatewayKeyFromEnv, normalizeEngineEnabled } from "@/lib/platform-keys";
import { checkGatewayBase, checkGatewayKey } from "@/lib/key-guard";
import { guardRequest } from "@/lib/api-guard";
import type { EngineConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

interface GatewayModelInput {
  id?: string;
  name?: string;
  model?: string;
  search?: boolean;
  enabled?: boolean;
}

/**
 * 多模型平台配置保存（火山方舟 / 阿里云百炼 / 百度千帆）：
 * 一次提交完成 API Key、Base URL（仅方舟）、模型增删改与启用状态，全部校验通过才写入。
 * - models：本次弹窗中保留的全部模型行（含默认模型与新增模型），id 为空表示新增
 * - removed：本次删除的已有模型 id（默认主模型不可删除）
 */
export async function POST(req: Request) {
  const bad = guardRequest(req);
  if (bad) return bad;
  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");

  try {
    // 火山方舟：保存前先识别 Key 类型（普通方舟按量 / Agent Plan 订阅），用于自动对齐 Base URL。
    // 仅当提交的地址是官方方舟地址时识别；自定义代理地址保持原样。识别失败（Key 无效或网络异常）不阻止保存。
    let arkDetectTried = false;
    let arkDetected: ArkEndpointKind | null = null;
    if (action === "gateway-save" && String(body.gateway ?? "") === "ark") {
      const cur = await readDb();
      const submittedKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      const keyNow = submittedKey || engineKey(cur, "ark-doubao") || cur.settings.arkApiKey || "";
      const rawBasePre =
        typeof body.baseUrl === "string" ? body.baseUrl.trim().replace(/\/+$/, "") : null;
      const baseNow =
        rawBasePre !== null ? rawBasePre || ARK_BASE_STANDARD : cur.settings.arkBaseUrl || ARK_BASE_STANDARD;
      if (keyNow && arkEndpointKind(baseNow)) {
        arkDetectTried = true;
        arkDetected = await detectArkKeyKind(keyNow);
      }
    }

    const res = await mutate((d) => {
      if (action !== "gateway-save") throw new Error("未知操作");

      const gwId = String(body.gateway ?? "") as GatewayId;
      const gw = GATEWAY_MAP[gwId];
      if (!gw) throw new Error("未知的多模型平台");

      // 1) API Key / Base URL
      const key = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      // Base URL：三个平台均可修改，留空恢复平台默认。
      // 方舟存 settings.arkBaseUrl；百炼 / 千帆统一写入该平台下各引擎的 baseUrl（主引擎与新增模型共用）
      const rawBase = typeof body.baseUrl === "string" ? body.baseUrl.trim().replace(/\/+$/, "") : null;
      if (rawBase && !/^https?:\/\//i.test(rawBase)) {
        throw new Error("Base URL 需以 http:// 或 https:// 开头");
      }

      // 百炼 / 千帆：拒绝编程订阅套餐专属地址与专属 Key（官方禁止用于后端 / 自动化调用）；疑似旧版 Key 只提醒不阻止
      const baseCheck = checkGatewayBase(gw.id, rawBase || "");
      if (baseCheck.blocked) throw new Error(baseCheck.error);
      // 本次保存后实际生效的 Key：项目 .env 优先；否则本次提交的新 Key 优先于旧 Key
      const envKeyNow = isGatewayKeyFromEnv(gw.id) ? engineKey(d, gw.primaryId) : "";
      const effectiveKeyNow = envKeyNow || key || engineKey(d, gw.primaryId) || "";
      for (const k of Array.from(new Set([key, effectiveKeyNow].filter(Boolean)))) {
        const kc = checkGatewayKey(gw.id, k, rawBase || gw.baseUrl);
        if (kc.blocked) throw new Error(kc.error);
      }
      const keyWarning = checkGatewayKey(gw.id, effectiveKeyNow, rawBase || gw.baseUrl).warning ?? null;

      if (key) {
        if (gw.id === "ark") d.settings.arkApiKey = key;
        else d.settings.platformKeys = { ...(d.settings.platformKeys ?? {}), [gw.credentialId]: key };
      }
      const platformBaseUrl = gw.id === "ark" ? undefined : rawBase || gw.baseUrl;
      if (gw.id === "ark" && rawBase !== null) d.settings.arkBaseUrl = rawBase || undefined;

      // 方舟：按识别出的 Key 类型自动对齐官方地址（当前是另一官方地址时切换；自定义代理地址不动）
      let arkAdjusted: { from: string; to: string; kind: ArkEndpointKind } | null = null;
      let arkKeyCheck: "ok" | "invalid" | "skipped" = "skipped";
      if (gw.id === "ark" && arkDetectTried) {
        if (!arkDetected) {
          arkKeyCheck = "invalid";
        } else {
          arkKeyCheck = "ok";
          const curBase = (d.settings.arkBaseUrl || ARK_BASE_STANDARD).replace(/\/+$/, "");
          const wantBase = arkDetected === "plan" ? ARK_BASE_PLAN : ARK_BASE_STANDARD;
          if (arkEndpointKind(curBase) && curBase !== wantBase) {
            arkAdjusted = { from: curBase, to: wantBase, kind: arkDetected };
            d.settings.arkBaseUrl = wantBase;
          }
        }
      }

      // 2) 删除本平台下的非默认模型
      const removed = new Set(
        Array.isArray(body.removed) ? (body.removed as unknown[]).map(String) : []
      );
      if (removed.size) {
        d.engines = d.engines.filter((e) => {
          if (!removed.has(e.id)) return true;
          // 属于本平台且不是内置主模型才允许删除；其余一律保留
          return gatewayOf(e) !== gw.id || e.id === gw.primaryId;
        });
      }

      const gatewayEngines = () => d.engines.filter((e) => gatewayOf(e) === gw.id);
      if (gw.id !== "ark" && rawBase !== null) {
        for (const e of gatewayEngines()) e.baseUrl = platformBaseUrl;
      }
      const items: GatewayModelInput[] = Array.isArray(body.models) ? body.models : [];
      const itemIds = new Set(items.map((it) => (it?.id ? String(it.id) : "")).filter(Boolean));

      const disabled: { id: string; name: string; model: string }[] = [];
      const autoEnabled: string[] = [];
      const touched: { e: EngineConfig; want: boolean }[] = [];
      const seenModels = new Map<string, string>();

      // 3) 校验并 upsert 模型行（校验失败会抛错，mutate 不会写回）
      for (const it of items) {
        const model = String(it?.model ?? "").trim();
        const name = String(it?.name ?? "").trim();
        if (!model) throw new Error("模型 ID 不能为空：每个模型都需要填写模型 ID");

        let e = it?.id ? d.engines.find((x) => x.id === it.id && gatewayOf(x) === gw.id) : undefined;
        if (it?.id && !e) throw new Error(`模型记录不存在或不属于「${gw.name}」`);

        const norm = normalizeModelId(model);
        const seen = seenModels.get(norm);
        if (seen) throw new Error(`模型 ${model} 重复：本次保存里已出现在「${seen}」中`);
        // 与本次未提交、也未删除的本平台模型查重
        const clash = gatewayEngines().find(
          (x) =>
            !removed.has(x.id) &&
            !itemIds.has(x.id) &&
            normalizeModelId(x.model) === norm
        );
        if (clash) throw new Error(`模型 ${model} 已在本平台列表中（${clash.name}），无需重复添加`);
        seenModels.set(norm, name || e?.name || model);

        if (!e) {
          const created: EngineConfig = {
            id: nextGatewayEngineId(d.engines.map((x) => x.id), gw.id),
            name: name || model,
            short: deriveShort(name || model),
            provider: gw.id === "ark" ? "ark" : "openai",
            model,
            ...(gw.id === "ark" ? {} : { gateway: gw.id as "bailian" | "qianfan", baseUrl: platformBaseUrl }),
            search: it?.search !== false,
            enabled: false,
          };
          d.engines.push(created);
          e = created;
        } else {
          if (name && name !== e.name) {
            e.name = name;
            e.short = deriveShort(name);
          }
          e.model = model;
          e.search = it?.search !== false;
        }
        touched.push({ e, want: it?.enabled !== false });
      }

      // 4) 启用状态：未配置 Key 全部关闭；已配置按本次提交的开关 + 跨接入方式互斥执行
      const configured = isGatewayConfigured(d, gw.id);

      if (!configured) {
        for (const e of gatewayEngines()) e.enabled = false;
      } else {
        for (const { e, want } of touched) if (!want) e.enabled = false;
        for (const { e, want } of touched) {
          if (!want) continue;
          const wasOn = e.enabled !== false;
          enableEngineWithExclusion(d, e, disabled);
          if (!wasOn) autoEnabled.push(e.id);
        }
      }

      normalizeEngineEnabled(d);
      return {
        ok: true,
        configured,
        disabled,
        autoEnabled,
        arkAdjusted,
        arkKeyCheck,
        keyWarning,
        models: gatewayEngines().map((e) => ({ id: e.id, name: e.name, model: e.model, enabled: e.enabled !== false })),
      };
    });
    return NextResponse.json(res);
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
