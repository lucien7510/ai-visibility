import { domainOf } from "../analyze";
import type { Citation } from "../types";
import { extractText, type ArkResult } from "./ark";

export interface ResponsesWebOptions {
  /** 报错文案里展示的平台名（如「ChatGPT（OpenAI）」「Grok（xAI）」） */
  providerLabel: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  question: string;
  /** 是否开启服务端联网搜索（tools: web_search，OpenAI / xAI 协议一致） */
  search: boolean;
  temperature?: number;
  /** 推理模型不支持 temperature 参数时省略该字段 */
  omitTemperature?: boolean;
  /** 输出 token 上限（默认 8192，推理模型需覆盖思考 + 正文） */
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** 收集引用：兼容 Responses API 的 url_citation（扁平 / 嵌套两种形态）、顶层 citations 数组，以及正文里的 URL 兜底 */
function collectCitations(payload: any, text: string): Citation[] {
  const out: Citation[] = [];
  const seen = new Set<string>();
  const push = (url: unknown, title?: unknown) => {
    if (typeof url !== "string") return;
    const u = url.trim();
    if (!/^https?:\/\//i.test(u) || seen.has(u)) return;
    seen.add(u);
    out.push({ url: u, title: typeof title === "string" ? title : "", domain: domainOf(u) });
  };

  // 1) 顶层 citations（xAI 某些版本返回 { citations: [{ url, title }] } 或字符串数组）
  if (Array.isArray(payload?.citations)) {
    for (const c of payload.citations) {
      if (typeof c === "string") push(c);
      else if (c && typeof c === "object") push((c as any).url, (c as any).title);
    }
  }

  // 2) 递归扫描 annotations / 任意对象里的 url_citation
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const o = node as Record<string, any>;
    if (o.type === "url_citation") {
      if (typeof o.url === "string") push(o.url, o.title);
      else if (o.url_citation && typeof o.url_citation.url === "string") {
        push(o.url_citation.url, o.url_citation.title);
      }
    }
    Object.values(o).forEach(walk);
  };
  walk(payload);

  // 3) 正文里出现了 URL 但引用没给出来
  if (!out.length) {
    const re = /https?:\/\/[^\s，。；）)"'<>]+/g;
    for (const m of text.match(re) ?? []) push(m);
  }
  return out;
}

/** 统计服务端搜索调用次数：Responses API 输出项里每个 web_search_call 计一次 */
function countSearchCalls(payload: unknown): number {
  let n = 0;
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const o = node as Record<string, any>;
    if (typeof o.type === "string" && /^(web_search_call|web_search)$/.test(o.type)) n += 1;
    Object.values(o).forEach(walk);
  };
  walk(payload);
  return n;
}

/**
 * OpenAI Responses API 兼容调用（GPT / Grok 共用）：
 * POST {base}/responses，tools: [{ type: "web_search" }] 走服务端联网搜索，引用在 annotations.url_citation。
 */
export async function askResponsesWeb(opts: ResponsesWebOptions): Promise<ArkResult> {
  const { providerLabel, apiKey, search, timeoutMs = 180_000 } = opts;
  const base = opts.baseUrl.trim().replace(/\/+$/, "");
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
      model: opts.model,
      input: [{ role: "user", content: [{ type: "input_text", text: opts.question }] }],
      max_output_tokens: opts.maxTokens ?? 8192,
    };
    if (!opts.omitTemperature && typeof opts.temperature === "number") body.temperature = opts.temperature;
    if (search) body.tools = [{ type: "web_search" }];

    const res = await fetch(`${base}/responses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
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

    if (!res.ok) {
      const msg =
        payload?.error?.message ?? payload?.message ?? rawText.slice(0, 200) ?? res.statusText;
      throw new Error(`${providerLabel} 返回错误（HTTP ${res.status}）：${msg}`);
    }

    let text = extractText(payload);
    if (!text) {
      // 兜底：个别兼容实现直接给 output_text 字符串或 chat 风格 choices
      if (typeof payload?.output_text === "string") text = payload.output_text.trim();
      if (!text && typeof payload?.choices?.[0]?.message?.content === "string") {
        text = payload.choices[0].message.content.trim();
      }
    }
    if (!text) throw new Error("模型返回为空（可能输出预算不足或触发内容审核）");

    const citations = collectCitations(payload, text);
    const u = payload?.usage ?? {};
    return {
      text,
      citations,
      usage: {
        input: Number(u.input_tokens ?? u.prompt_tokens ?? 0) || 0,
        output: Number(u.output_tokens ?? u.completion_tokens ?? 0) || 0,
        search: countSearchCalls(payload),
      },
      latencyMs: Date.now() - started,
      raw: payload,
    };
  } finally {
    clearTimeout(timer);
    external?.removeEventListener("abort", onAbort);
  }
}
