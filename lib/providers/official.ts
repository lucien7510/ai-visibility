import { domainOf } from "../analyze";
import { gatewayErrorHint } from "../key-guard";
import type { Citation } from "../types";
import { extractCitations, type ArkResult } from "./ark";

/**
 * 官方 API 内置联网搜索适配器（DeepSeek / 百度千帆 / 智谱 GLM / Kimi / 腾讯混元）。
 * 统一返回与 askArk / askOpenAI 对齐的 { text, citations, usage, latencyMs, raw } 结构，
 * 由 lib/model-call.ts 按平台 searchMode 分发；采集与一键测试共用同一条调用链。
 */

export interface OfficialAskOptions {
  apiKey: string;
  /** OpenAI 兼容协议的 Base URL（各平台默认值见 lib/platforms.ts） */
  baseUrl?: string;
  model: string;
  question: string;
  search: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

const DEFAULT_TIMEOUT_MS = 180_000;
const DEFAULT_MAX_TOKENS = 4096;

interface PostResult {
  res: Response;
  rawText: string;
  payload: any;
}

/** 发起一次 JSON POST（带超时与外部中止信号） */
async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
  external?: AbortSignal
): Promise<PostResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onAbort = () => ctrl.abort();
  if (external) {
    if (external.aborted) ctrl.abort();
    else external.addEventListener("abort", onAbort);
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const rawText = await res.text();
    let payload: any = null;
    try {
      payload = JSON.parse(rawText);
    } catch {
      payload = null;
    }
    return { res, rawText, payload };
  } finally {
    clearTimeout(timer);
    external?.removeEventListener("abort", onAbort);
  }
}

function apiErrorText(provider: string, res: Response, payload: any, rawText: string): string {
  const detail =
    payload?.error?.message ||
    payload?.error?.msg ||
    payload?.message ||
    payload?.msg ||
    payload?.error_msg ||
    rawText.slice(0, 220) ||
    res.statusText;
  return `${provider}接口返回 ${res.status}：${detail}`;
}

/** 从各类来源对象中提取标准引用（兼容 url/link、title/name/media 等字段名） */
function citesFromList(list: unknown): Citation[] {
  const out: Citation[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(list)) return out;
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const o = raw as Record<string, unknown>;
    const url = String(o.url ?? o.link ?? o.source_url ?? o.ref_url ?? o.web_url ?? "").trim();
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    out.push({
      url,
      title: String(o.title ?? o.name ?? o.site_name ?? o.media ?? o.website ?? o.site ?? "").trim(),
      domain: domainOf(url),
    });
  }
  return out;
}

function mergeCites(...groups: Citation[][]): Citation[] {
  const out: Citation[] = [];
  const seen = new Set<string>();
  for (const g of groups) {
    for (const c of g) {
      if (!c.url || seen.has(c.url)) continue;
      seen.add(c.url);
      out.push(c);
    }
  }
  return out;
}

/** 多个候选字段里取第一个非空数组 */
function firstArray(candidates: unknown[]): unknown[] {
  for (const c of candidates) {
    if (Array.isArray(c) && c.length) return c;
  }
  return [];
}

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/* ------------------------------------------------------------------ *
 * 1) DeepSeek 官方：Messages API（/anthropic/v1/messages）+ deepseek_web_search
 * 文档：https://api-docs.deepseek.com/zh-cn/guides/web_tools/
 * ------------------------------------------------------------------ */
export async function askDeepSeek(opts: OfficialAskOptions): Promise<ArkResult> {
  const started = Date.now();
  const base = (opts.baseUrl || "https://api.deepseek.com/v1").trim().replace(/\/+$/, "");
  // 兼容 Base URL 填 https://api.deepseek.com 或 .../v1；Messages 路径固定为 /anthropic/v1/messages
  const root = base
    .replace(/\/anthropic\/v1$/i, "")
    .replace(/\/anthropic$/i, "")
    .replace(/\/v1$/i, "");
  const url = `${root}/anthropic/v1/messages`;

  const body: Record<string, unknown> = {
    model: opts.model,
    max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
    messages: [{ role: "user", content: opts.question }],
  };
  if (typeof opts.temperature === "number") body.temperature = opts.temperature;
  if (opts.search) body.tools = [{ type: "deepseek_web_search", name: "deepseek_web_search" }];

  const { res, rawText, payload } = await postJson(
    url,
    { "x-api-key": opts.apiKey, "anthropic-version": "2023-06-01" },
    body,
    opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    opts.signal
  );

  if (!res.ok) throw new Error(apiErrorText("DeepSeek ", res, payload, rawText));
  if (payload?.type === "error") {
    throw new Error(`DeepSeek 接口返回错误：${payload?.error?.message ?? "未知错误"}`);
  }

  const blocks: any[] = Array.isArray(payload?.content) ? payload.content : [];
  let text = "";
  const citeBlocks: Citation[] = [];
  const citeResults: Citation[] = [];
  for (const b of blocks) {
    if (b?.type === "text") {
      if (typeof b.text === "string") text += b.text;
      if (Array.isArray(b.citations)) {
        for (const c of b.citations) {
          if (!c || typeof c !== "object") continue;
          const url = String((c as any).url ?? "").trim();
          if (!/^https?:\/\//i.test(url)) continue;
          citeBlocks.push({
            url,
            title: String((c as any).title ?? "").trim(),
            domain: domainOf(url),
          });
        }
      }
    } else if (b?.type === "web_search_tool_result") {
      citeResults.push(...citesFromList(b.content));
    }
  }
  text = text.trim();
  if (!text) throw new Error("模型返回为空（DeepSeek 未返回正文，可能触发内容审核或输出被截断）");

  const citations = mergeCites(citeBlocks, citeResults, extractCitations(payload, text));
  const u = payload?.usage ?? {};
  const searchCount =
    num(u?.server_tool_use?.web_search_requests) ||
    num(u?.server_tool_use?.tool_search) ||
    blocks.filter((b) => b?.type === "server_tool_use" && b?.name === "deepseek_web_search").length ||
    (citations.length ? 1 : 0);

  return {
    text,
    citations,
    usage: { input: num(u.input_tokens), output: num(u.output_tokens), search: searchCount },
    latencyMs: Date.now() - started,
    raw: payload,
  };
}

/* ------------------------------------------------------------------ *
 * 2) 百度千帆：Chat Completions + 非标字段 web_search（百度搜索）
 * 文档：https://cloud.baidu.com/doc/qianfan-docs/s/Wm8r4sw29
 * ------------------------------------------------------------------ */
export async function askQianfan(opts: OfficialAskOptions): Promise<ArkResult> {
  const started = Date.now();
  const base = (opts.baseUrl || "https://qianfan.baidubce.com/v2").trim().replace(/\/+$/, "");
  const url = `${base}/chat/completions`;

  const body: Record<string, unknown> = {
    model: opts.model,
    messages: [{ role: "user", content: opts.question }],
    max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
    stream: false,
  };
  if (typeof opts.temperature === "number") body.temperature = opts.temperature;
  if (opts.search) {
    // search_mode 固定 auto：ernie 系列不支持强制搜索（required）
    body.web_search = {
      enable: true,
      enable_trace: true,
      enable_citation: true,
      search_mode: "auto",
      search_number: 10,
      reference_number: 8,
    };
  }

  const { res, rawText, payload } = await postJson(
    url,
    { Authorization: `Bearer ${opts.apiKey}` },
    body,
    opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    opts.signal
  );

  if (!res.ok) {
    const baseMsg = apiErrorText("百度千帆", res, payload, rawText);
    const hint = gatewayErrorHint(
      "qianfan",
      opts.apiKey,
      res.status,
      `${payload?.error?.code ?? payload?.code ?? payload?.error_code ?? ""} ${baseMsg}`
    );
    const sep = hint && !/[。.!！?？]$/.test(baseMsg) ? "。" : "";
    throw new Error(hint ? `${baseMsg}${sep}${hint}` : baseMsg);
  }
  if (payload?.error) {
    const errMsg = `${payload?.error?.code ?? ""} ${payload.error?.message ?? payload.error?.code ?? "未知错误"}`;
    const hint = gatewayErrorHint("qianfan", opts.apiKey, null, errMsg);
    const detail = payload.error?.message ?? payload.error?.code ?? "未知错误";
    const sep = hint && !/[。.!！?？]$/.test(String(detail)) ? "。" : "";
    throw new Error(`百度千帆接口返回错误：${detail}${sep}${hint}`);
  }

  const choice = payload?.choices?.[0];
  const msg = choice?.message ?? {};
  const rawContent = msg.content;
  const text = (Array.isArray(rawContent) ? rawContent.map((x: any) => x?.text ?? "").join("") : String(rawContent ?? "")).trim();
  if (!text) throw new Error("模型返回为空（百度千帆未返回正文）");

  // 溯源结果可能出现在顶层 search_results、message.search_results 或 search_info.search_results
  const rawCites = firstArray([
    payload?.search_results,
    msg?.search_results,
    payload?.search_info?.search_results,
    msg?.search_info?.search_results,
    payload?.references,
    msg?.references,
    payload?.search_info?.references,
  ]);
  const citations = mergeCites(citesFromList(rawCites), extractCitations(payload, text));
  const u = payload?.usage ?? {};
  const searchCount =
    num(u?.search_count) || num(payload?.search_count) || (citations.length ? 1 : 0);

  return {
    text,
    citations,
    usage: { input: num(u.prompt_tokens ?? u.input_tokens), output: num(u.completion_tokens ?? u.output_tokens), search: searchCount },
    latencyMs: Date.now() - started,
    raw: payload,
  };
}

/* ------------------------------------------------------------------ *
 * 3) 智谱 GLM：Chat Completions + web_search 工具（自研引擎聚合搜狗/夸克）
 * 文档：https://docs.bigmodel.cn/cn/guide/tools
 * ------------------------------------------------------------------ */
export async function askZhipu(opts: OfficialAskOptions): Promise<ArkResult> {
  const started = Date.now();
  const base = (opts.baseUrl || "https://open.bigmodel.cn/api/paas/v4").trim().replace(/\/+$/, "");
  const url = `${base}/chat/completions`;

  const body: Record<string, unknown> = {
    model: opts.model,
    messages: [{ role: "user", content: opts.question }],
    max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
    stream: false,
  };
  if (typeof opts.temperature === "number") body.temperature = opts.temperature;
  if (opts.search) {
    body.tools = [
      {
        type: "web_search",
        web_search: {
          enable: true,
          search_result: true,
          count: 8,
          content_size: "high",
        },
      },
    ];
  }

  const { res, rawText, payload } = await postJson(
    url,
    { Authorization: `Bearer ${opts.apiKey}` },
    body,
    opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    opts.signal
  );

  if (!res.ok) throw new Error(apiErrorText("智谱清言", res, payload, rawText));
  if (payload?.error) {
    throw new Error(`智谱清言接口返回错误：${payload.error?.message ?? payload.error?.code ?? "未知错误"}`);
  }

  const choice = payload?.choices?.[0];
  const msg = choice?.message ?? {};
  const text = String(msg.content ?? "").trim();
  if (!text) throw new Error("模型返回为空（智谱清言未返回正文）");

  // 智谱联网来源通常在响应的 web_search 数组（或 web_search 工具结果字段）
  const rawCites = firstArray([
    payload?.web_search,
    msg?.web_search,
    payload?.search_results,
    msg?.search_results,
    payload?.search_result,
    msg?.search_result,
    payload?.references,
    msg?.references,
  ]);
  const citations = mergeCites(citesFromList(rawCites), extractCitations(payload, text));
  const u = payload?.usage ?? {};
  const searchCount =
    num(u?.web_search?.count) || num(u?.web_search) || num(u?.tool_usage?.web_search) || (citations.length ? 1 : 0);

  return {
    text,
    citations,
    usage: { input: num(u.prompt_tokens ?? u.input_tokens), output: num(u.completion_tokens ?? u.output_tokens), search: searchCount },
    latencyMs: Date.now() - started,
    raw: payload,
  };
}

/* ------------------------------------------------------------------ *
 * 4) Kimi（Moonshot）：builtin_function $web_search
 * 文档：https://platform.moonshot.cn/docs/guide/use-official-tools
 * 流程：模型返回 $web_search tool_calls → 客户端把 arguments 原样作为 role=tool 的 content 回传
 *      → Kimi 服务端代为检索 → 模型基于检索结果生成最终回答
 * ------------------------------------------------------------------ */
export async function askKimi(opts: OfficialAskOptions): Promise<ArkResult> {
  const started = Date.now();
  const base = (opts.baseUrl || "https://api.moonshot.cn/v1").trim().replace(/\/+$/, "");
  const url = `${base}/chat/completions`;
  const messages: any[] = [{ role: "user", content: opts.question }];
  const tools = opts.search ? [{ type: "builtin_function", function: { name: "$web_search" } }] : undefined;

  let searchCount = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let finalText = "";
  let finalPayload: any = null;

  for (let round = 0; round < 4; round++) {
    const body: Record<string, unknown> = {
      model: opts.model,
      messages,
      max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
    };
    if (tools) body.tools = tools;

    const { res, rawText, payload } = await postJson(
      url,
      { Authorization: `Bearer ${opts.apiKey}` },
      body,
      opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      opts.signal
    );
    if (!res.ok) throw new Error(apiErrorText("Kimi ", res, payload, rawText));
    finalPayload = payload;

    const u = payload?.usage ?? {};
    inputTokens += num(u.prompt_tokens ?? u.input_tokens);
    outputTokens += num(u.completion_tokens ?? u.output_tokens);

    const choice = payload?.choices?.[0];
    const msg = choice?.message ?? {};
    const calls: any[] = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
    const searchCalls = calls.filter((c) => c?.function?.name === "$web_search");

    if (opts.search && choice?.finish_reason === "tool_calls" && searchCalls.length) {
      searchCount += searchCalls.length;
      // 原样回传 assistant(tool_calls) 与 arguments，由服务端执行检索
      messages.push({ role: "assistant", content: msg.content ?? "", tool_calls: msg.tool_calls });
      for (const c of msg.tool_calls as any[]) {
        messages.push({
          role: "tool",
          tool_call_id: c.id,
          name: c?.function?.name ?? "$web_search",
          content: String(c?.function?.arguments ?? "{}"),
        });
      }
      continue;
    }
    if (calls.length) {
      throw new Error(`Kimi 返回了未预期的工具调用：${calls.map((c) => c?.function?.name ?? "unknown").join("、")}`);
    }
    finalText = String(msg.content ?? "").trim();
    break;
  }

  if (!finalText) {
    throw new Error(
      searchCount > 0 ? "Kimi 联网检索后未返回正文（工具调用轮次过多）" : "模型返回为空（Kimi 未返回正文）"
    );
  }

  const rawCites = firstArray([
    finalPayload?.search_results,
    finalPayload?.choices?.[0]?.message?.search_results,
    finalPayload?.references,
    finalPayload?.choices?.[0]?.message?.references,
    finalPayload?.choices?.[0]?.message?.annotations,
  ]);
  const citations = mergeCites(citesFromList(rawCites), extractCitations(finalPayload, finalText));

  return {
    text: finalText,
    citations,
    usage: {
      input: inputTokens,
      output: outputTokens,
      search: searchCount || (citations.length ? 1 : 0),
    },
    latencyMs: Date.now() - started,
    raw: finalPayload,
  };
}

/* ------------------------------------------------------------------ *
 * 5) 腾讯混元：OpenAI 兼容 /chat/completions + enable_enhancement 搜索增强
 * 文档：https://cloud.tencent.com/document/product/1729/111007
 * 返回的搜索来源字段兼容 search_info.search_results / message.search_results / search_results
 * ------------------------------------------------------------------ */
export async function askHunyuan(opts: OfficialAskOptions): Promise<ArkResult> {
  const started = Date.now();
  const base = (opts.baseUrl || "https://api.hunyuan.cloud.tencent.com/v1").trim().replace(/\/+$/, "");
  const url = `${base}/chat/completions`;

  const body: Record<string, unknown> = {
    model: opts.model,
    messages: [{ role: "user", content: opts.question }],
    max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
    stream: false,
  };
  if (typeof opts.temperature === "number") body.temperature = opts.temperature;
  if (opts.search) body.enable_enhancement = true;

  const { res, rawText, payload } = await postJson(
    url,
    { Authorization: `Bearer ${opts.apiKey}` },
    body,
    opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    opts.signal
  );

  if (!res.ok) throw new Error(apiErrorText("腾讯混元", res, payload, rawText));
  if (payload?.error) {
    throw new Error(`腾讯混元接口返回错误：${payload.error?.message ?? payload.error?.code ?? "未知错误"}`);
  }

  const choice = payload?.choices?.[0];
  const msg = choice?.message ?? {};
  const text = String(msg.content ?? "").trim();
  if (!text) throw new Error("模型返回为空（腾讯混元未返回正文）");

  const rawCites = firstArray([
    payload?.search_info?.search_results,
    msg?.search_info?.search_results,
    payload?.search_results,
    msg?.search_results,
    payload?.search_info?.results,
    msg?.search_info?.results,
    payload?.references,
    payload?.search_info?.references,
  ]);
  const citations = mergeCites(citesFromList(rawCites), extractCitations(payload, text));
  const u = payload?.usage ?? {};
  const searchCount =
    num(u?.tool_usage?.web_search_call) ||
    num(u?.tool_usage?.web_search) ||
    num(u?.server_tool_use?.web_search_requests) ||
    (citations.length ? 1 : 0);

  return {
    text,
    citations,
    usage: { input: num(u.prompt_tokens ?? u.input_tokens), output: num(u.completion_tokens ?? u.output_tokens), search: searchCount },
    latencyMs: Date.now() - started,
    raw: payload,
  };
}
