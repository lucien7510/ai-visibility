import { domainOf } from "../analyze";
import { ARK_BASE_PLAN, ARK_BASE_STANDARD, arkEndpointKind } from "../platforms";
import type { Citation } from "../types";

/**
 * 火山方舟有两类 API Key，接口地址不同：
 * - 普通方舟（按量付费）API Key：https://ark.cn-beijing.volces.com/api/v3（默认）
 * - Agent Plan（订阅套餐）专属 Key：https://ark.cn-beijing.volces.com/api/plan/v3
 * 混用会返回 401 "The API key or AK/SK in the request is missing or invalid."
 * 调用时若官方地址返回 401，会自动改用另一个官方地址重试一次，用户填哪类 Key 都能直接用。
 */
export const DEFAULT_ARK_BASE_URL = ARK_BASE_STANDARD;

export function normalizeBaseUrl(url?: string): string {
  const u = (url || "").trim().replace(/\/+$/, "");
  return u || DEFAULT_ARK_BASE_URL;
}

export interface ArkAskOptions {
  apiKey: string;
  baseUrl?: string;
  model: string;
  question: string;
  search: boolean;
  temperature: number;
  timeoutMs?: number;
  /** 输出 token 上限（默认 8192；调研等长 JSON 输出可调大，避免思考耗尽预算导致正文为空） */
  maxOutputTokens?: number;
  /** 诊断中止信号：同一平台已判定配置错误时取消在途请求 */
  signal?: AbortSignal;
}

export interface ArkResult {
  text: string;
  citations: Citation[];
  usage: { input: number; output: number; search: number };
  latencyMs: number;
  raw: unknown;
}

function walk(node: unknown, fn: (o: Record<string, unknown>) => void): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((n) => walk(n, fn));
    return;
  }
  const obj = node as Record<string, unknown>;
  fn(obj);
  Object.values(obj).forEach((v) => walk(v, fn));
}

/** 从返回体里挖出所有 url_citation（content 项 + 输出项两处都收） */
export function extractCitations(payload: unknown, text: string): Citation[] {
  const out: Citation[] = [];
  const seen = new Set<string>();
  walk(payload, (o) => {
    if (o.type === "url_citation" && typeof o.url === "string") {
      if (seen.has(o.url)) return;
      seen.add(o.url);
      out.push({
        url: o.url,
        title: typeof o.title === "string" ? o.title : "",
        domain: domainOf(o.url),
      });
    }
  });
  // 兜底：正文里出现了 URL 但 annotations 没给
  if (!out.length) {
    const re = /https?:\/\/[^\s，。；）)"'<>]+/g;
    for (const m of text.match(re) ?? []) {
      if (seen.has(m)) continue;
      seen.add(m);
      out.push({ url: m, title: "", domain: domainOf(m) });
    }
  }
  return out;
}

export function extractText(payload: any): string {
  if (typeof payload?.output_text === "string" && payload.output_text) return payload.output_text;
  const parts: string[] = [];
  const items = Array.isArray(payload?.output) ? payload.output : [];
  for (const item of items) {
    if (item?.type !== "message") continue;
    const content = Array.isArray(item.content) ? item.content : [];
    for (const c of content) {
      if (typeof c?.text === "string" && c.text) parts.push(c.text);
    }
  }
  return parts.join("\n").trim();
}

interface ArkHttpResult {
  ok: boolean;
  status: number;
  rawText: string;
  payload: any;
}

async function postResponses(
  base: string,
  apiKey: string,
  body: Record<string, unknown>,
  signal: AbortSignal
): Promise<ArkHttpResult> {
  const res = await fetch(`${base}/responses`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal,
  });
  const rawText = await res.text();
  let payload: any = null;
  try {
    payload = JSON.parse(rawText);
  } catch {
    payload = null;
  }
  return { ok: res.ok, status: res.status, rawText, payload };
}

/** 方舟非 2xx 报错提示：401 / 模型未开通等给出可执行说明 */
function arkErrorHint(status: number, msg: string): string {
  if (status === 401) {
    return `（火山方舟有两类 Key，需与接口地址配对：普通方舟按量 API Key → ${ARK_BASE_STANDARD}；Agent Plan 订阅专属 Key → ${ARK_BASE_PLAN}。系统已自动尝试两个官方地址，仍失败请确认 Key 有效、未失效，或在「系统设置 → 火山方舟」重新粘贴保存）`;
  }
  if (/ModelNotOpen|InvalidEndpointOrModel|UnsupportedModel|not activated|not support/i.test(msg)) {
    return "（模型未开通或不可用：普通方舟请到火山方舟控制台「开通管理」开通对应模型，或改填接入点 ID（ep-xxxx）；Agent Plan 订阅请改用套餐内支持的模型）";
  }
  return "";
}

export async function askArk(opts: ArkAskOptions): Promise<ArkResult> {
  const { apiKey, model, question, search, temperature, timeoutMs = 180000 } = opts;
  const base = normalizeBaseUrl(opts.baseUrl);
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const external = opts.signal;
  const onAbort = () => ctrl.abort();
  if (external) {
    if (external.aborted) ctrl.abort();
    else external.addEventListener("abort", onAbort);
  }

  try {
    const body: Record<string, unknown> = {
      model,
      input: [{ role: "user", content: [{ type: "input_text", text: question }] }],
      temperature,
      // 豆包 Seed 2.x 会先输出 reasoning，预算需覆盖思考 + 正文，否则正文被截断/为空
      max_output_tokens: opts.maxOutputTokens ?? 8192,
    };
    if (search) body.tools = [{ type: "web_search" }];

    let result = await postResponses(base, apiKey, body, ctrl.signal);

    // 官方地址 401 时，自动改用另一类 Key 对应的官方地址重试一次（自定义代理地址不猜测）
    const kind = arkEndpointKind(base);
    if (!result.ok && result.status === 401 && kind) {
      const alt = kind === "plan" ? ARK_BASE_STANDARD : ARK_BASE_PLAN;
      const retry = await postResponses(alt, apiKey, body, ctrl.signal);
      // 另一地址只要不是 401（成功 / 模型未开通 / 额度不足等），说明它才是与该 Key 匹配的接口，采用它的结果
      if (retry.ok || retry.status !== 401) {
        console.warn(`[ark] Key 类型与 Base URL 不匹配，已自动由 ${base} 切换到 ${alt}`);
        result = retry;
      }
    }

    if (!result.ok) {
      const msg =
        result.payload?.error?.message ??
        result.payload?.message ??
        `HTTP ${result.status} ${result.rawText.slice(0, 200)}`;
      throw new Error(`火山方舟返回错误（HTTP ${result.status}）：${msg}${arkErrorHint(result.status, msg)}`);
    }

    const payload = result.payload;
    const text = extractText(payload);
    if (!text) {
      throw new Error("模型返回为空（可能是 max_output_tokens 不足或触发内容审核）");
    }
    const citations = extractCitations(payload, text);
    const usage = {
      input: Number(payload?.usage?.input_tokens ?? payload?.usage?.prompt_tokens ?? 0),
      output: Number(payload?.usage?.output_tokens ?? payload?.usage?.completion_tokens ?? 0),
      // Agent Plan 返回 usage.tool_usage.web_search；普通方舟为 server_tool_use.web_search_requests
      search: Number(
        payload?.usage?.tool_usage?.web_search ??
          payload?.usage?.server_tool_use?.web_search_requests ??
          0
      ),
    };

    if (payload?.status === "incomplete" && payload?.incomplete_details?.reason === "length") {
      // 正文被截断仍有内容可观，但标注出来避免当作完整答案
      console.warn(`[ark] output truncated (length): ${text.slice(0, 40)}...`);
    }

    return { text, citations, usage, latencyMs: Date.now() - started, raw: payload };
  } finally {
    clearTimeout(timer);
    external?.removeEventListener("abort", onAbort);
  }
}
