import type { DB, EngineConfig } from "./types";

/**
 * 官方 API 联网搜索方式：
 * - web_search：火山方舟 Responses web_search 工具
 * - enable_search：通义千问 DashScope 原生 enable_search（夸克）
 * - deepseek_tool：DeepSeek 官方 deepseek_web_search（Messages API 服务端工具，自研搜索）
 * - qianfan_param：百度千帆 Chat Completions 非标字段 web_search（百度搜索）
 * - zhipu_tool：智谱 GLM Chat Completions web_search 工具（自研 + 搜狗/夸克聚合）
 * - kimi_builtin：Kimi builtin_function $web_search（服务端检索，arguments 原样回传）
 * - hunyuan_enhance：腾讯混元 OpenAI 兼容 enable_enhancement 搜索增强
 * - responses_web_search：OpenAI Responses API / xAI Responses API + web_search 工具（GPT / Grok）
 * - gemini_search：Google Gemini generateContent + google_search grounding（Google 搜索）
 * - none：无内置联网（仅模型自身知识）
 */
export type SearchMode =
  | "web_search"
  | "enable_search"
  | "deepseek_tool"
  | "qianfan_param"
  | "zhipu_tool"
  | "kimi_builtin"
  | "hunyuan_enhance"
  | "responses_web_search"
  | "gemini_search"
  | "none";

export interface PlatformDef {
  id: string;
  /** 完整名称 */
  name: string;
  /** 列头等窄处使用的短名 */
  short: string;
  provider: "ark" | "openai";
  /** OpenAI 兼容接口的 Base URL（火山方舟走 settings.arkBaseUrl） */
  baseUrl?: string;
  defaultModel: string;
  envKey: string;
  /** 联网搜索能力方式（见 SearchMode） */
  searchMode: SearchMode;
  protocol: string;
  /** 部分平台不支持 temperature 参数（如 MiniMax M 系列固定为 1），调用时省略 */
  omitTemperature?: boolean;
  /** 平台 max_tokens 上限更小时使用（默认 4096，百川为 2048） */
  maxTokens?: number;
}

/**
 * 采集平台目录。每个平台对应一个模型提供方；
 * 在「系统设置」里填写 API Key 后即视为已配置，诊断时会逐题询问全部已配置平台。
 */
export const PLATFORMS: PlatformDef[] = [
  {
    id: "ark-doubao",
    name: "豆包（火山方舟）",
    short: "豆包",
    provider: "ark",
    defaultModel: "doubao-seed-2-1-pro-260915",
    envKey: "ARK_API_KEY",
    searchMode: "web_search",
    protocol: "Responses API + web_search",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    short: "DeepSeek",
    provider: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-flash",
    envKey: "DEEPSEEK_API_KEY",
    searchMode: "deepseek_tool",
    protocol: "Messages API + deepseek_web_search（自研搜索）",
  },
  {
    id: "kimi",
    name: "Kimi（月之暗面）",
    short: "Kimi",
    provider: "openai",
    baseUrl: "https://api.moonshot.cn/v1",
    defaultModel: "kimi-k2.6",
    envKey: "MOONSHOT_API_KEY",
    searchMode: "kimi_builtin",
    protocol: "OpenAI 兼容 + $web_search 官方工具（服务端检索）",
  },
  {
    id: "hunyuan",
    name: "腾讯元宝（混元）",
    short: "腾讯元宝",
    provider: "openai",
    baseUrl: "https://api.hunyuan.cloud.tencent.com/v1",
    defaultModel: "hunyuan-turbos-latest",
    envKey: "HUNYUAN_API_KEY",
    searchMode: "hunyuan_enhance",
    protocol: "OpenAI 兼容 + 搜索增强 EnableEnhancement",
  },
  {
    id: "qwen",
    name: "通义千问",
    short: "通义千问",
    provider: "openai",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-plus",
    envKey: "DASHSCOPE_API_KEY",
    searchMode: "enable_search",
    protocol: "DashScope 原生多模态（含联网引用）",
  },
  {
    id: "wenxin",
    name: "文心一言",
    short: "文心一言",
    provider: "openai",
    baseUrl: "https://qianfan.baidubce.com/v2",
    defaultModel: "ernie-5.1",
    envKey: "QIANFAN_API_KEY",
    searchMode: "qianfan_param",
    protocol: "千帆 v2 + web_search（百度搜索）",
  },
  {
    id: "zhipu",
    name: "智谱清言（GLM）",
    short: "智谱清言",
    provider: "openai",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    defaultModel: "glm-5.4",
    envKey: "ZHIPU_API_KEY",
    searchMode: "zhipu_tool",
    protocol: "OpenAI 兼容 + web_search 工具（自研聚合搜狗/夸克）",
  },
  {
    id: "spark",
    name: "讯飞星火",
    short: "讯飞星火",
    provider: "openai",
    baseUrl: "https://spark-api-open.xf-yun.com/v1",
    defaultModel: "generalv3.5",
    envKey: "SPARK_API_KEY",
    searchMode: "none",
    protocol: "OpenAI 兼容（星火 HTTP）",
  },
  {
    id: "stepfun",
    name: "阶跃星辰（跃问）",
    short: "阶跃跃问",
    provider: "openai",
    baseUrl: "https://api.stepfun.com/v1",
    defaultModel: "step-3.5-flash",
    envKey: "STEPFUN_API_KEY",
    searchMode: "none",
    protocol: "OpenAI 兼容",
  },
  {
    id: "minimax",
    name: "MiniMax（海螺）",
    short: "海螺",
    provider: "openai",
    baseUrl: "https://api.minimax.cn/v1",
    defaultModel: "MiniMax-M4",
    envKey: "MINIMAX_API_KEY",
    searchMode: "none",
    protocol: "OpenAI 兼容（MiniMax）",
    omitTemperature: true,
  },
  {
    id: "baichuan",
    name: "百川智能（百小应）",
    short: "百川",
    provider: "openai",
    baseUrl: "https://api.baichuan-ai.com/v1",
    defaultModel: "Baichuan4-Turbo",
    envKey: "BAICHUAN_API_KEY",
    searchMode: "none",
    protocol: "OpenAI 兼容（百川）",
    maxTokens: 2048,
  },
  {
    id: "yi",
    name: "零一万物（万知）",
    short: "零一万物",
    provider: "openai",
    baseUrl: "https://api.lingyiwanwu.com/v1",
    defaultModel: "yi-lightning",
    envKey: "YI_API_KEY",
    searchMode: "none",
    protocol: "OpenAI 兼容（零一万物）",
  },
  {
    id: "gpt",
    name: "ChatGPT（OpenAI）",
    short: "ChatGPT",
    provider: "openai",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-6.3-astra",
    envKey: "OPENAI_API_KEY",
    searchMode: "responses_web_search",
    protocol: "Responses API + web_search",
    omitTemperature: true,
  },
  {
    id: "gemini",
    name: "Gemini（Google）",
    short: "Gemini",
    provider: "openai",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-4-hydrogen",
    envKey: "GEMINI_API_KEY",
    searchMode: "gemini_search",
    protocol: "generateContent + google_search grounding",
    omitTemperature: true,
  },
  {
    id: "grok",
    name: "Grok（xAI）",
    short: "Grok",
    provider: "openai",
    baseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-4.7",
    envKey: "XAI_API_KEY",
    searchMode: "responses_web_search",
    protocol: "Responses API + web_search（Live Search）",
    omitTemperature: true,
  },
];

export const PLATFORM_MAP: Record<string, PlatformDef> = Object.fromEntries(PLATFORMS.map((p) => [p.id, p]));

/* ------------------------------------------------------------------ *
 * 多模型平台（同一个平台 Key 下可挂多个模型）
 * - 火山方舟（ark）：豆包及方舟托管模型，Key 存 settings.arkApiKey，Base URL 走 settings.arkBaseUrl
 * - 阿里云百炼（bailian）：千问系列，Key 存 platformKeys.qwen，联网走 DashScope enable_search（夸克）
 * - 百度千帆（qianfan）：文心 / ERNIE 系列，Key 存 platformKeys.wenxin，联网走 web_search（百度）
 * 平台内置模型使用目录里已有的引擎（ark-doubao / qwen / wenxin），其余模型作为自定义引擎追加，
 * 通过 gateway 字段归属到对应平台并共用平台 Key / Base URL / 联网协议。
 * ------------------------------------------------------------------ */

export type GatewayId = "ark" | "bailian" | "qianfan";

export interface GatewayPreset {
  model: string;
  name: string;
  search: boolean;
}

export interface GatewayDef {
  id: GatewayId;
  /** 卡片名称 */
  name: string;
  /** 卡片一句话说明 */
  desc: string;
  /** 卡片 logo 用的模型 vendor */
  logoVendor: string;
  /** 平台内置主引擎 id（固定存在，不可删除；用于 Key 槽位与卡片状态） */
  primaryId: string;
  /** Key 存储槽位：ark → settings.arkApiKey；其余 → settings.platformKeys[credentialId] */
  credentialId: string;
  envKey: string;
  baseUrl: string;
  protocol: string;
  searchMode: SearchMode;
  /** 联网搜索底座说明 */
  searchNote: string;
  presets: GatewayPreset[];
}

export const GATEWAYS: GatewayDef[] = [
  {
    id: "ark",
    name: "火山方舟",
    desc: "豆包系列及方舟托管模型，同一把 ARK_API_KEY 可挂多个模型",
    logoVendor: "doubao",
    primaryId: "ark-doubao",
    credentialId: "ark",
    envKey: "ARK_API_KEY",
    baseUrl: "https://ark.cn-beijing.volces.com/api/plan/v3",
    protocol: "Responses API + web_search",
    searchMode: "web_search",
    searchNote: "联网搜索走方舟 web_search 工具（豆包搜索）",
    presets: [
      { model: "doubao-seed-2-1-pro-260915", name: "豆包 Pro", search: true },
      { model: "doubao-seed-2-1-lite", name: "豆包 Lite", search: true },
    ],
  },
  {
    id: "bailian",
    name: "阿里云百炼",
    desc: "通义千问 Qwen 系列，同一把 DashScope Key 可挂多个模型",
    logoVendor: "qwen",
    primaryId: "qwen",
    credentialId: "qwen",
    envKey: "DASHSCOPE_API_KEY",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    protocol: "DashScope 原生接口 + enable_search（夸克搜索）",
    searchMode: "enable_search",
    searchNote: "联网搜索走百炼 enable_search（夸克搜索），当前适配 Qwen 系列",
    presets: [
      { model: "qwen-plus", name: "通义千问 Plus", search: true },
      { model: "qwen-max", name: "通义千问 Max", search: true },
      { model: "qwen-turbo", name: "通义千问 Turbo", search: true },
    ],
  },
  {
    id: "qianfan",
    name: "百度千帆",
    desc: "文心 / ERNIE 系列，同一把千帆 Key 可挂多个模型",
    logoVendor: "wenxin",
    primaryId: "wenxin",
    credentialId: "wenxin",
    envKey: "QIANFAN_API_KEY",
    baseUrl: "https://qianfan.baidubce.com/v2",
    protocol: "千帆 v2 Chat Completions + web_search（百度搜索）",
    searchMode: "qianfan_param",
    searchNote: "联网搜索走千帆 web_search 参数（百度搜索），第三方模型支持度以平台为准",
    presets: [
      { model: "ernie-5.1", name: "文心 5.1", search: true },
      { model: "ernie-4.5-turbo-128k", name: "文心 4.5 Turbo", search: true },
    ],
  },
];

export const GATEWAY_MAP: Record<GatewayId, GatewayDef> = Object.fromEntries(
  GATEWAYS.map((g) => [g.id, g])
) as Record<GatewayId, GatewayDef>;

/** 判断引擎归属的多模型平台：方舟按 provider；百炼 / 千帆按内置主引擎 id 或自定义 gateway 字段 */
export function gatewayOf(e: EngineConfig): GatewayId | null {
  if (e.provider === "ark") return "ark";
  if (e.gateway === "bailian" || e.id === "qwen") return "bailian";
  if (e.gateway === "qianfan" || e.id === "wenxin") return "qianfan";
  return null;
}

/** 引擎的联网搜索方式：多模型平台按平台协议，其余按平台目录 */
export function searchModeOfEngine(e: EngineConfig): SearchMode {
  const gw = gatewayOf(e);
  if (gw) return GATEWAY_MAP[gw].searchMode;
  return PLATFORM_MAP[e.id]?.searchMode ?? "none";
}

/** 生成新的自定义模型引擎 id（前缀按平台区分，如 ark-m1 / bailian-m1 / qianfan-m1） */
export function nextGatewayEngineId(existing: string[], gateway: GatewayId): string {
  const prefix = `${gateway}-m`;
  let n = 1;
  while (existing.includes(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

/** 平台目录对应的默认引擎配置（全新库或迁移时使用） */
export function catalogEngines(): EngineConfig[] {
  return PLATFORMS.map((p) => ({
    id: p.id,
    name: p.name,
    provider: p.provider,
    model: p.defaultModel,
    baseUrl: p.baseUrl,
    search: p.searchMode !== "none",
    enabled: true,
  }));
}

/** 把旧数据里的 engines 与平台目录合并：保留已有模型 / 启用状态，补齐缺失平台 */
export function mergeEngines(raw: unknown): EngineConfig[] {
  const list = Array.isArray(raw) ? (raw as Partial<EngineConfig>[]) : [];
  const out: EngineConfig[] = [];
  for (const def of PLATFORMS) {
    const old = list.find((e) => e && e.id === def.id) ?? (def.provider === "ark" ? list[0] : undefined);
    out.push({
      id: def.id,
      name: def.name,
      short: typeof old?.short === "string" && old.short.trim() ? old.short.trim() : def.short,
      provider: def.provider,
      model: String(old?.model ?? "").trim() || def.defaultModel,
      baseUrl: String(old?.baseUrl ?? "").trim() || def.baseUrl,
      search: typeof old?.search === "boolean" ? old.search : def.searchMode !== "none",
      enabled: old?.enabled !== false,
    });
  }
  // 保留目录之外的自定义引擎（如在各多模型平台下追加的模型），顺序跟在目录之后
  for (const e of list) {
    if (!e || !e.id || PLATFORMS.some((p) => p.id === e.id)) continue;
    if (out.some((x) => x.id === e.id)) continue;
    const gateway = e.gateway === "bailian" || e.gateway === "qianfan" ? e.gateway : undefined;
    out.push({
      id: String(e.id),
      name: String(e.name ?? e.model ?? e.id),
      short: typeof e.short === "string" && e.short.trim() ? e.short.trim() : deriveShort(String(e.name ?? e.id)),
      provider: e.provider === "openai" ? "openai" : "ark",
      gateway,
      model: String(e.model ?? "").trim(),
      baseUrl: String(e.baseUrl ?? "").trim() || (gateway ? GATEWAY_MAP[gateway].baseUrl : undefined),
      search: e.search !== false,
      enabled: e.enabled !== false,
    });
  }
  return out;
}

/** 从模型显示名派生短名：去括号备注与空格，最多 10 字（如「豆包 Pro」→「豆包Pro」） */
export function deriveShort(name: string): string {
  const s = String(name ?? "")
    .replace(/（[^）]*）|\([^)]*\)/g, "")
    .replace(/\s+/g, "")
    .trim();
  return s.slice(0, 10) || "方舟";
}

/** 读取某平台可用的 API Key：环境变量优先，其次系统设置；多模型平台下的模型共用平台 Key */
export function engineKey(db: DB, engine: EngineConfig | string): string {
  const e = typeof engine === "string" ? db.engines.find((x) => x.id === engine) : engine;
  if (!e) return "";
  const gw = gatewayOf(e);
  if (gw === "ark") return (process.env.ARK_API_KEY || db.settings.arkApiKey || "").trim();
  if (gw === "bailian") return (process.env.DASHSCOPE_API_KEY || db.settings.platformKeys?.qwen || "").trim();
  if (gw === "qianfan") return (process.env.QIANFAN_API_KEY || db.settings.platformKeys?.wenxin || "").trim();
  const def = PLATFORM_MAP[e.id];
  const env = def ? process.env[def.envKey] : undefined;
  return (env || db.settings.platformKeys?.[e.id] || "").trim();
}

export function isEngineConfigured(db: DB, engine: EngineConfig | string): boolean {
  return !!engineKey(db, engine);
}

/* ------------------------------------------------------------------ *
 * 同平台去重（跨接入方式）
 * 同一个模型平台可能同时存在两条接入通道：官方 API（openai 兼容）与火山方舟托管
 * （如用户在方舟下挂了 DeepSeek / Kimi）。前端与采集只认一个，避免重复统计。
 * 注意：同一接入方式下的多个模型（如方舟下同时挂豆包 Pro + 豆包 Lite）属于不同模型，全部保留。
 * ------------------------------------------------------------------ */

/** 平台归属（vendor）关键词：从自定义引擎的名称 + 模型 ID 中识别所属模型平台 */
const VENDOR_PATTERNS: { vendor: string; re: RegExp }[] = [
  { vendor: "doubao", re: /doubao|seedream|seedance|seed[-_. ]?\d|bytedance|volc/i },
  { vendor: "deepseek", re: /deepseek|deep[-_ ]?seek/i },
  { vendor: "kimi", re: /kimi|moonshot/i },
  { vendor: "hunyuan", re: /hunyuan|yuanbao|tencent/i },
  { vendor: "qwen", re: /qwen|tongyi|dashscope/i },
  { vendor: "wenxin", re: /ernie|wenxin|qianfan/i },
  { vendor: "zhipu", re: /(^|[^a-z])(glm|chatglm)[-_ .]?\d|zhipu/i },
  { vendor: "spark", re: /spark|xfyun|xinghuo|iflytek/i },
  { vendor: "stepfun", re: /stepfun|step[-_ ]?\d/i },
  { vendor: "minimax", re: /minimax|abab|hailuo|海螺/i },
  { vendor: "baichuan", re: /baichuan/i },
  { vendor: "yi", re: /(^|[^a-z])yi[-_ ]?(lightning|large|medium|mini|vision)|lingyi|零一万物/i },
  { vendor: "gpt", re: /(^|[^a-z])(gpt|chatgpt|openai)/i },
  { vendor: "gemini", re: /gemini|gemma/i },
  { vendor: "grok", re: /grok|xai/i },
];

/** 各模型平台的规范展示名 */
export const VENDOR_NAMES: Record<string, string> = {
  doubao: "豆包",
  deepseek: "DeepSeek",
  kimi: "Kimi",
  hunyuan: "腾讯元宝",
  qwen: "通义千问",
  wenxin: "文心一言",
  zhipu: "智谱清言",
  spark: "讯飞星火",
  stepfun: "阶跃星辰",
  minimax: "MiniMax",
  baichuan: "百川智能",
  yi: "零一万物",
  gpt: "ChatGPT",
  gemini: "Gemini",
  grok: "Grok",
};

/** 规范排序：按平台目录顺序，未知 vendor 排最后 */
const VENDOR_ORDER = [
  "doubao",
  "deepseek",
  "kimi",
  "hunyuan",
  "qwen",
  "wenxin",
  "zhipu",
  "spark",
  "stepfun",
  "minimax",
  "baichuan",
  "yi",
  "gpt",
  "gemini",
  "grok",
];

/** 识别一个引擎属于哪个模型平台（返回 vendor key；无法识别时返回 custom:<id>） */
export function vendorOf(e: EngineConfig): string {
  const cat = PLATFORM_MAP[e.id];
  if (cat) return cat.id === "ark-doubao" ? "doubao" : cat.id;
  const text = `${e.name ?? ""} ${e.model ?? ""}`;
  for (const v of VENDOR_PATTERNS) if (v.re.test(text)) return v.vendor;
  return `custom:${e.id}`;
}

/**
 * 跨接入方式同平台互斥：
 * - 同一个模型平台（vendor）同时只允许一条采集通道生效（如方舟托管的 DeepSeek 与 DeepSeek 官方只认一条）；
 * - 同一个多模型平台（火山方舟 / 阿里云百炼 / 百度千帆）下的多个不同模型可以同时启用（如百炼 qwen-plus + qwen-max）；
 *   只有模型 ID 完全相同时才视为重复冲突。
 */
export function normalizeModelId(model: string): string {
  return String(model ?? "").trim().toLowerCase();
}

export function enginesConflict(a: EngineConfig, b: EngineConfig): boolean {
  if (a.id === b.id) return false;
  const ga = gatewayOf(a);
  const gb = gatewayOf(b);
  if (ga && ga === gb) return normalizeModelId(a.model) === normalizeModelId(b.model);
  return vendorOf(a) === vendorOf(b);
}

/** 打开某条通道并按互斥规则自动关闭冲突通道，返回被关闭的通道列表 */
export function enableEngineWithExclusion(
  d: DB,
  e: EngineConfig,
  disabled: { id: string; name: string; model: string }[]
): void {
  e.enabled = true;
  for (const other of d.engines) {
    if (other.id === e.id || other.enabled === false) continue;
    if (enginesConflict(e, other)) {
      other.enabled = false;
      disabled.push({ id: other.id, name: other.name, model: other.model });
    }
  }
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

export function maskKey(key: string): string {
  if (!key) return "";
  return `${key.slice(0, 6)}${"*".repeat(Math.max(4, key.length - 10))}${key.slice(-4)}`;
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
