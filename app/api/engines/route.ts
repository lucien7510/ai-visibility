import { NextResponse } from "next/server";
import { mutate } from "@/lib/db";
import {
  deriveShort,
  enableEngineWithExclusion,
  GATEWAY_MAP,
  gatewayOf,
  nextGatewayEngineId,
  normalizeEngineEnabled,
  normalizeModelId,
  type GatewayId,
} from "@/lib/platforms";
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
  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");

  try {
    const res = await mutate((d) => {
      if (action !== "gateway-save") throw new Error("未知操作");

      const gwId = String(body.gateway ?? "") as GatewayId;
      const gw = GATEWAY_MAP[gwId];
      if (!gw) throw new Error("未知的多模型平台");

      // 1) API Key / Base URL
      const key = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      if (key) {
        if (gw.id === "ark") d.settings.arkApiKey = key;
        else d.settings.platformKeys = { ...(d.settings.platformKeys ?? {}), [gw.credentialId]: key };
      }
      // Base URL：三个平台均可修改，留空恢复平台默认。
      // 方舟存 settings.arkBaseUrl；百炼 / 千帆统一写入该平台下各引擎的 baseUrl（主引擎与新增模型共用）
      const rawBase = typeof body.baseUrl === "string" ? body.baseUrl.trim().replace(/\/+$/, "") : null;
      if (rawBase && !/^https?:\/\//i.test(rawBase)) {
        throw new Error("Base URL 需以 http:// 或 https:// 开头");
      }
      const platformBaseUrl = gw.id === "ark" ? undefined : rawBase || gw.baseUrl;
      if (gw.id === "ark" && rawBase !== null) d.settings.arkBaseUrl = rawBase || undefined;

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
      const configured =
        gw.id === "ark"
          ? !!(process.env.ARK_API_KEY || d.settings.arkApiKey)
          : !!(process.env[gw.envKey] || d.settings.platformKeys?.[gw.credentialId]);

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
        models: gatewayEngines().map((e) => ({ id: e.id, name: e.name, model: e.model, enabled: e.enabled !== false })),
      };
    });
    return NextResponse.json(res);
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
