import { NextResponse } from "next/server";
import { mutate } from "@/lib/db";
import { enableEngineWithExclusion, enginesConflict } from "@/lib/platforms";
import { isEngineConfigured, normalizeEngineEnabled } from "@/lib/platform-keys";
import type { DB, EngineConfig } from "@/lib/types";
import { guardRequest } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

interface DisabledItem {
  id: string;
  name: string;
  model: string;
}

export async function POST(req: Request) {
  const bad = guardRequest(req);
  if (bad) return bad;
  const body = await req.json().catch(() => ({}));
  const result = await mutate((d) => {
    const disabled: DisabledItem[] = [];
    const autoEnabled: string[] = [];

    // 火山方舟 Key：首次/重新填写后，自动打开方舟下各模型通道（同模型 ID 不重复启用，跨平台同 vendor 互斥）
    if (typeof body.arkApiKey === "string" && body.arkApiKey.trim()) {
      d.settings.arkApiKey = body.arkApiKey.trim();
      for (const e of d.engines) {
        if (e.provider !== "ark") continue;
        if (e.enabled !== false) continue;
        const conflictOn = d.engines.some((x) => x.enabled !== false && enginesConflict(e, x));
        enableEngineWithExclusion(d, e, disabled);
        if (!conflictOn) autoEnabled.push(e.id);
      }
    }
    if (body.clearKey) d.settings.arkApiKey = undefined;
    if (typeof body.arkBaseUrl === "string") d.settings.arkBaseUrl = body.arkBaseUrl.trim() || undefined;
    if (typeof body.model === "string" && body.model.trim()) {
      const e = d.engines.find((x) => x.id === "ark-doubao") ?? d.engines.find((x) => x.enabled);
      if (e) e.model = body.model.trim();
    }

    // 其他平台 API Key（平台 id → key），留空不修改；新填 Key 即配置成功，自动打开该平台启用
    const newlyKeyed: string[] = [];
    if (body.platformKeys && typeof body.platformKeys === "object") {
      const pk: Record<string, string> = { ...(d.settings.platformKeys ?? {}) };
      for (const [id, v] of Object.entries(body.platformKeys as Record<string, unknown>)) {
        if (typeof v === "string" && v.trim() && id !== "ark-doubao") {
          pk[id] = v.trim();
          newlyKeyed.push(id);
        }
      }
      d.settings.platformKeys = pk;
    }
    for (const id of newlyKeyed) {
      const e = d.engines.find((x) => x.id === id);
      if (!e) continue;
      const wasOn = e.enabled !== false;
      enableEngineWithExclusion(d, e, disabled);
      if (!wasOn) autoEnabled.push(e.id);
    }

    // 清除指定平台的 Key：清掉后该平台不再算已配置，自动关闭启用
    if (Array.isArray(body.clearPlatforms) && d.settings.platformKeys) {
      for (const id of body.clearPlatforms as string[]) delete d.settings.platformKeys[id];
    }

    // 各平台模型名
    if (body.engineModels && typeof body.engineModels === "object") {
      for (const [id, v] of Object.entries(body.engineModels as Record<string, unknown>)) {
        if (typeof v !== "string" || !v.trim()) continue;
        const e = d.engines.find((x) => x.id === id);
        if (e) e.model = v.trim();
      }
    }

    // 各平台启用开关（id → boolean）：手动切换；未配置的平台不允许打开
    if (body.engineEnabled && typeof body.engineEnabled === "object") {
      for (const [id, v] of Object.entries(body.engineEnabled as Record<string, unknown>)) {
        if (typeof v !== "boolean") continue;
        const e = d.engines.find((x) => x.id === id);
        if (!e) continue;
        if (v) {
          if (!isEngineConfigured(d, e)) continue;
          enableEngineWithExclusion(d, e, disabled);
        } else {
          e.enabled = false;
        }
      }
    }
    if (Number.isFinite(body.concurrency)) d.settings.concurrency = Math.max(1, Math.min(8, body.concurrency));
    if (Number.isFinite(body.temperature)) d.settings.temperature = Math.max(0, Math.min(2, body.temperature));
    if (typeof body.questionEditLocked === "boolean") d.settings.questionEditLocked = body.questionEditLocked;

    // 兜底归一化：未配置 Key（含刚清除或清空方舟 Key）的平台一律自动关闭启用
    normalizeEngineEnabled(d);
    return { ok: true, disabled, autoEnabled };
  });
  return NextResponse.json(result);
}
