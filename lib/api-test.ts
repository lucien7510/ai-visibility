import { classifyFatalError, truncateError } from "./errors";
import { adviceFor, type FailureCategory } from "./failure-analysis";
import { searchModeOfEngine, vendorOf } from "./platforms";
import { engineKey } from "./platform-keys";
import { callEngineModel } from "./model-call";
import type { ArkResult } from "./providers/ark";
import type { DB, EngineConfig } from "./types";

/** 单次测试请求超时（毫秒）：测试请求本身很短，90 秒足够覆盖思考模型的推理耗时 */
const TEST_TIMEOUT_MS = 90_000;
/** 同时测试的模型数量 */
const TEST_CONCURRENCY = 4;

/** 基础调用测试问题：极短、无时效性，只验证 Key / 模型 / 网络 / 额度是否可用 */
const BASE_QUESTION = "请只回复两个字母：OK";
/** 联网搜索测试问题：强时效性，必须联网搜索才能给出引用来源 */
const SEARCH_QUESTION = "请联网搜索后回答：北京时间今天是几月几日、星期几？再列出一条今天的新闻标题并附上来源链接。";

export type SearchStatus = "ok" | "fail" | "unverified" | "off" | "unsupported" | "skip";

export interface ApiTestSearch {
  /** 该平台是否支持联网搜索 */
  supported: boolean;
  /** 设置中该模型的「联网检索」开关是否开启 */
  enabled: boolean;
  status: SearchStatus;
  label: string;
  latencyMs?: number;
  /** 返回引用条数 */
  citations?: number;
  /** 接口返回的联网搜索次数 */
  searchCount?: number;
  /** 搜索测试回答摘录 */
  preview?: string;
  /** 完整报错信息 */
  message?: string;
  category?: FailureCategory;
  advice?: string;
}

export interface ApiTestItem {
  engineId: string;
  name: string;
  vendor: string;
  model: string;
  provider: "ark" | "openai";
  configured: boolean;
  enabled: boolean;
  /** 基础调用状态：ok=正常 / fail=失败 / skip=未配置 Key 未测试 */
  status: "ok" | "fail" | "skip";
  label: string;
  latencyMs?: number;
  /** 回答摘录 */
  preview?: string;
  /** 完整报错信息 */
  error?: string;
  category?: FailureCategory;
  advice?: string;
  search: ApiTestSearch;
}

export interface ApiTestResult {
  testedAt: string;
  durationMs: number;
  summary: {
    total: number;
    tested: number;
    ok: number;
    failed: number;
    skipped: number;
    /** 支持联网搜索的已测模型数 */
    searchSupported: number;
    /** 其中开启了联网检索的模型数 */
    searchEnabled: number;
    searchOk: number;
    searchFailed: number;
    /** 返回正常但未检测到联网引用 / 搜索用量 */
    searchUnverified: number;
    /** 无任何异常（基础调用全部正常，联网搜索没有失败或未确认） */
    allOk: boolean;
  };
  items: ApiTestItem[];
}

/** 判断平台联网搜索方式：多模型平台按平台协议，其余平台按目录 searchMode（官方内置搜索适配器） */
function searchModeOf(e: EngineConfig) {
  return searchModeOfEngine(e);
}

/** 与采集链路一致：思考模型偶发把输出预算耗尽导致正文为空，空正文重试一次 */
async function callWithRetry(
  e: EngineConfig,
  key: string,
  question: string,
  search: boolean,
  temperature: number,
  arkBaseUrl?: string
): Promise<ArkResult> {
  const call = () =>
    callEngineModel(e, key, question, { search, temperature, arkBaseUrl, timeoutMs: TEST_TIMEOUT_MS });
  try {
    return await call();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/返回为空/.test(msg)) throw err;
    return call();
  }
}

/** 测试报错归类：优先复用致命错误分类，再补充超时 / 限流 / 5xx / 空正文等 */
function classifyTestError(message: string): { category: FailureCategory; label: string } {
  const fatal = classifyFatalError(message);
  if (fatal) return { category: fatal.category as FailureCategory, label: fatal.label };
  if (/timeout|timed out|超时|ETIMEDOUT|AbortError|aborted/i.test(message)) {
    return { category: "transient", label: "请求超时" };
  }
  if (/rate.?limit|too many requests|429|限流|频率/i.test(message)) {
    return { category: "transient", label: "限流 / 频率超限" };
  }
  if (/\b5\d\d\b|server error|service unavailable|bad gateway|gateway timeout/i.test(message)) {
    return { category: "transient", label: "服务端异常（5xx）" };
  }
  if (/返回为空/.test(message)) return { category: "unknown", label: "模型返回为空" };
  return { category: "unknown", label: "调用异常" };
}

function adviceOf(category: FailureCategory, message: string): string {
  if (/返回为空/.test(message)) {
    return "模型接口已返回但正文为空：可能是思考预算耗尽、触发内容审核或该模型不支持当前请求参数；可换用默认模型名 / 接入点，或联系服务商确认模型是否可用。";
  }
  return adviceFor(category, message);
}

const clip = (text: string, n = 140) => text.replace(/\s+/g, " ").trim().slice(0, n);

/** 测试单个模型：先测基础调用，再按开关测联网搜索 */
async function testEngine(db: DB, e: EngineConfig): Promise<ApiTestItem> {
  const mode = searchModeOf(e);
  const supported = mode !== "none";
  const searchEnabled = e.search !== false;
  const base = {
    engineId: e.id,
    name: e.name,
    vendor: vendorOf(e),
    model: e.model,
    provider: e.provider,
    enabled: e.enabled !== false,
  };
  const key = engineKey(db, e).trim();

  // 未配置 API Key：不发起请求，直接标注跳过
  if (!key) {
    return {
      ...base,
      configured: false,
      status: "skip",
      label: "未配置 API Key",
      search: {
        supported,
        enabled: searchEnabled,
        status: !supported ? "unsupported" : "skip",
        label: !supported ? "平台不支持联网搜索" : "未配置 API Key，未测试",
      },
    };
  }

  const temperature = Math.min(Math.max(db.settings.temperature ?? 0.3, 0.01), 1);
  const arkBaseUrl = db.settings.arkBaseUrl;

  // 1) 基础调用测试（不开启联网）
  let baseOk: Omit<ApiTestItem, "search">;
  try {
    const r = await callWithRetry(e, key, BASE_QUESTION, false, temperature, arkBaseUrl);
    baseOk = { ...base, configured: true, status: "ok", label: "调用正常", latencyMs: r.latencyMs, preview: clip(r.text) };
  } catch (err) {
    const message = truncateError(err);
    const cls = classifyTestError(message);
    return {
      ...base,
      configured: true,
      status: "fail",
      label: cls.label,
      error: message,
      category: cls.category,
      advice: adviceOf(cls.category, message),
      search: {
        supported,
        enabled: searchEnabled,
        status: !supported ? "unsupported" : "skip",
        label: !supported ? "平台不支持联网搜索" : "基础调用失败，未测试联网搜索",
      },
    };
  }

  // 2) 联网搜索测试
  if (!supported) {
    return {
      ...baseOk,
      search: { supported: false, enabled: searchEnabled, status: "unsupported", label: "平台不支持联网搜索" },
    };
  }
  if (!searchEnabled) {
    return { ...baseOk, search: { supported: true, enabled: false, status: "off", label: "未开启联网检索" } };
  }

  try {
    const r = await callWithRetry(e, key, SEARCH_QUESTION, true, temperature, arkBaseUrl);
    const searchCount = Number(r.usage?.search ?? 0) || 0;
    const citations = Array.isArray(r.citations) ? r.citations.length : 0;
    const ok = searchCount > 0 || citations > 0;
    return {
      ...baseOk,
      search: ok
        ? {
            supported: true,
            enabled: true,
            status: "ok",
            label: "联网搜索正常",
            latencyMs: r.latencyMs,
            citations,
            searchCount,
            preview: clip(r.text),
          }
        : {
            supported: true,
            enabled: true,
            status: "unverified",
            label: "调用正常，但未检测到联网引用",
            latencyMs: r.latencyMs,
            citations,
            searchCount,
            preview: clip(r.text),
            message: "联网检索开启后返回了正文，但既没有引用来源也没有搜索次数，可能该模型不支持联网检索，或本次回答未触发搜索。",
            category: "config",
            advice:
              "核对模型名是否支持该平台的官方联网搜索（方舟 web_search / 通义 enable_search / DeepSeek deepseek_web_search / 千帆 web_search / 智谱 web_search 工具 / Kimi $web_search / 混元搜索增强）；若该模型不支持，请改用支持联网的模型名或停用该平台，避免采集时误以为有信源。",
          },
    };
  } catch (err) {
    const message = truncateError(err);
    const cls = classifyTestError(message);
    return {
      ...baseOk,
      search: {
        supported: true,
        enabled: true,
        status: "fail",
        label: `联网搜索失败：${cls.label}`,
        message,
        category: cls.category,
        advice: adviceOf(cls.category, message),
      },
    };
  }
}

/** 一键测试所有模型：逐个真实调用，返回基础调用与联网搜索状态（不写入数据库） */
export async function runApiTests(db: DB): Promise<ApiTestResult> {
  const started = Date.now();
  const engines = db.engines ?? [];
  const results: (ApiTestItem | null)[] = new Array(engines.length).fill(null);
  let cursor = 0;

  const worker = async () => {
    while (true) {
      const i = cursor++;
      if (i >= engines.length) break;
      try {
        results[i] = await testEngine(db, engines[i]);
      } catch (err) {
        // 兜底：testEngine 内部已捕获，这里防止单个模型异常拖垮整轮测试
        const message = truncateError(err);
        const e = engines[i];
        results[i] = {
          engineId: e.id,
          name: e.name,
          vendor: vendorOf(e),
          model: e.model,
          provider: e.provider,
          configured: false,
          enabled: e.enabled !== false,
          status: "fail",
          label: "测试异常",
          error: message,
          advice: "测试过程发生未知错误，请稍后重试或查看服务端日志。",
          search: { supported: searchModeOf(e) !== "none", enabled: e.search !== false, status: "skip", label: "未测试" },
        };
      }
    }
  };

  const workers = Math.max(1, Math.min(TEST_CONCURRENCY, engines.length || 1));
  await Promise.all(Array.from({ length: workers }, () => worker()));

  const items = results.filter((x): x is ApiTestItem => !!x);
  // 已配置且启用 → 已配置已停用 → 未配置，同组内保持原有平台顺序
  const order = new Map(engines.map((e, i) => [e.id, i] as const));
  items.sort((a, b) => {
    const ga = a.configured ? (a.enabled ? 0 : 1) : 2;
    const gb = b.configured ? (b.enabled ? 0 : 1) : 2;
    return ga - gb || (order.get(a.engineId) ?? 0) - (order.get(b.engineId) ?? 0);
  });

  const configured = items.filter((x) => x.configured);
  const searchList = items.filter((x) => x.search.supported && x.search.enabled && x.configured);
  const summary = {
    total: items.length,
    tested: configured.length,
    ok: configured.filter((x) => x.status === "ok").length,
    failed: configured.filter((x) => x.status === "fail").length,
    skipped: items.filter((x) => !x.configured).length,
    searchSupported: configured.filter((x) => x.search.supported).length,
    searchEnabled: searchList.length,
    searchOk: searchList.filter((x) => x.search.status === "ok").length,
    searchFailed: searchList.filter((x) => x.search.status === "fail").length,
    searchUnverified: searchList.filter((x) => x.search.status === "unverified").length,
    allOk: false,
  };
  summary.allOk = summary.failed === 0 && summary.searchFailed === 0 && summary.searchUnverified === 0;

  return { testedAt: new Date().toISOString(), durationMs: Date.now() - started, summary, items };
}
