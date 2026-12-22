import type { DB, EngineConfig } from "./types";
import { fileEnv } from "./server-env";
import {
  enginesConflict,
  gatewayOf,
  GATEWAY_MAP,
  PLATFORM_MAP,
  vendorOf,
  VENDOR_ORDER,
  type GatewayId,
} from "./platforms";

/**
 * 平台 API Key 解析（仅服务端使用）。
 * 读取顺序：项目根目录 .env / .env.local → 系统设置（.data/db.json）。
 * 不读取终端 / 系统环境变量，避免本机 shell 里其他项目的同名变量串入导致「未填却显示已配置」。
 */

export type KeySource = "env" | "db";

interface KeySlot {
  envName: string;
  dbKey: string;
}

function keySlotOf(db: DB, e: EngineConfig): KeySlot | null {
  const gw = gatewayOf(e);
  if (gw === "ark") return { envName: "ARK_API_KEY", dbKey: db.settings.arkApiKey ?? "" };
  if (gw === "bailian") return { envName: "DASHSCOPE_API_KEY", dbKey: db.settings.platformKeys?.qwen ?? "" };
  if (gw === "qianfan") return { envName: "QIANFAN_API_KEY", dbKey: db.settings.platformKeys?.wenxin ?? "" };
  const def = PLATFORM_MAP[e.id];
  if (!def) return null;
  return { envName: def.envKey, dbKey: db.settings.platformKeys?.[e.id] ?? "" };
}

/** 读取某平台可用的 API Key：项目 .env 优先，其次系统设置；多模型平台下的模型共用平台 Key */
export function engineKey(db: DB, engine: EngineConfig | string): string {
  const e = typeof engine === "string" ? db.engines.find((x) => x.id === engine) : engine;
  if (!e) return "";
  const slot = keySlotOf(db, e);
  if (!slot) return "";
  return (fileEnv(slot.envName) || slot.dbKey || "").trim();
}

/** Key 来源：项目 .env 文件 / 系统设置；未配置返回 null */
export function engineKeySource(db: DB, engine: EngineConfig | string): KeySource | null {
  const e = typeof engine === "string" ? db.engines.find((x) => x.id === engine) : engine;
  if (!e) return null;
  const slot = keySlotOf(db, e);
  if (!slot) return null;
  if (fileEnv(slot.envName)) return "env";
  return slot.dbKey.trim() ? "db" : null;
}

export function isEngineConfigured(db: DB, engine: EngineConfig | string): boolean {
  return !!engineKey(db, engine);
}

/** 某多模型平台（火山方舟 / 阿里云百炼 / 百度千帆）是否已配置 Key */
export function isGatewayConfigured(db: DB, gwId: GatewayId): boolean {
  const gw = GATEWAY_MAP[gwId];
  const dbKey = gwId === "ark" ? db.settings.arkApiKey : db.settings.platformKeys?.[gw.credentialId];
  return !!(fileEnv(gw.envKey) || String(dbKey ?? "").trim());
}

/** 某多模型平台的 Key 是否来自项目 .env 文件（来自 .env 时界面无法清除，需改 .env） */
export function isGatewayKeyFromEnv(gwId: GatewayId): boolean {
  return !!fileEnv(GATEWAY_MAP[gwId].envKey);
}

/**
 * 生效引擎兜底：若历史数据里仍有互相冲突的多条启用，按
 * 已配置 Key > 参与最近一轮采集 > 官方 API > 原顺序 贪心保留，冲突的跳过。
 * 返回值只含「启用且生效」的引擎，顺序按平台目录（自定义排后）。
 */
export function enabledEngines(db: DB): EngineConfig[] {
  const lastRun = [...db.runs].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0];
  const lastIds = new Set<string>(lastRun ? lastRun.engineIds ?? [lastRun.engineId] : []);
  const originalIndex = new Map(db.engines.map((e, i) => [e.id, i] as const));
  const score = (e: EngineConfig) =>
    (isEngineConfigured(db, e) ? 4 : 0) + (lastIds.has(e.id) ? 2 : 0) + (e.provider !== "ark" ? 1 : 0);
  const candidates = db.engines
    .filter((e) => e.enabled !== false && isEngineConfigured(db, e))
    .sort((a, b) => score(b) - score(a) || (originalIndex.get(a.id) ?? 0) - (originalIndex.get(b.id) ?? 0));
  const picked: EngineConfig[] = [];
  for (const e of candidates) {
    if (picked.some((x) => enginesConflict(x, e))) continue;
    picked.push(e);
  }
  picked.sort((a, b) => {
    const va = VENDOR_ORDER.indexOf(vendorOf(a));
    const vb = VENDOR_ORDER.indexOf(vendorOf(b));
    const oa = va >= 0 ? va : 1000 + (originalIndex.get(a.id) ?? 0);
    const ob = vb >= 0 ? vb : 1000 + (originalIndex.get(b.id) ?? 0);
    return oa - ob || (originalIndex.get(a.id) ?? 0) - (originalIndex.get(b.id) ?? 0);
  });
  return picked;
}

/** 参与采集的引擎：启用（同平台互斥后生效）且已配置 API Key */
export function activeEngines(db: DB): EngineConfig[] {
  return enabledEngines(db).filter((e) => isEngineConfigured(db, e));
}

/**
 * 启用状态归一化：
 * - 未配置 API Key 的平台自动关闭启用（配置后由保存接口自动打开）；
 * - 已配置平台允许手动关闭，保持关闭不回弹；
 * - 同平台多条启用时按互斥规则只保留一条生效。
 */
export function normalizeEngineEnabled(db: DB): void {
  for (const e of db.engines) {
    if (!isEngineConfigured(db, e)) e.enabled = false;
  }
  const keep = new Set(enabledEngines(db).map((e) => e.id));
  for (const e of db.engines) {
    if (e.enabled !== false && !keep.has(e.id)) e.enabled = false;
  }
}
