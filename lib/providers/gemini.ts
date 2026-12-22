import { domainOf } from "../analyze";
import type { Citation } from "../types";
import type { ArkResult } from "./ark";

export interface GeminiAskOptions {
  apiKey: string;
  /** Gemini API 根地址（默认 https://generativelanguage.googleapis.com/v1beta） */
  baseUrl: string;
  model: string;
  question: string;
  /** 是否开启 Google 搜索接地（tools: [{ google_search: {} }]） */
  search: boolean;
  temperature?: number;
  /** Gemini 思考模型不保证接受自定义 temperature 时省略 */
  omitTemperature?: boolean;
  /** 输出 token 上限（默认 8192，需覆盖思考 + 正文） */
  maxTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** 从 groundingChunks 提取引用（web.uri / web.title），并去重 */
function groundingCitations(payload: any): Citation[] {
  const out: Citation[] = [];
  const seen = new Set<string>();
  const chunks = payload?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (Array.isArray(chunks)) {
    for (const c of chunks) {
      const web = c?.web;
      const uri = typeof web?.uri === "string" ? web.uri.trim() : "";
      if (!uri || seen.has(uri)) continue;
      seen.add(uri);
      out.push({
        url: uri,
        title: typeof web?.title === "string" ? web.title : "",
        domain: domainOf(uri),
      });
    }
  }
  return out;
}

/**
 * Google Gemini 原生调用：
 * POST {base}/models/{model}:generateContent，header x-goog-api-key，
 * tools: [{ google_search: {} }] 走 Google 搜索接地，引用在 groundingMetadata.groundingChunks。
 */
export async function askGemini(opts: GeminiAskOptions): Promise<ArkResult> {
  const { apiKey, search, timeoutMs = 180_000 } = opts;
  const base = (opts.baseUrl || "https://generativelanguage.googleapis.com/v1beta").trim().replace(/\/+$/, "");
  const modelId = opts.model.trim().replace(/^models\//, "");
  const url = `${base}/models/${encodeURIComponent(modelId)}:generateContent`;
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
    const generationConfig: Record<string, unknown> = { maxOutputTokens: opts.maxTokens ?? 8192 };
    if (!opts.omitTemperature && typeof opts.temperature === "number") {
      generationConfig.temperature = opts.temperature;
    }
    const body: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text: opts.question }] }],
      generationConfig,
    };
    if (search) body.tools = [{ google_search: {} }];

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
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
      throw new Error(`Google Gemini 返回错误（HTTP ${res.status}）：${msg}`);
    }

    const cand = payload?.candidates?.[0];
    const parts: any[] = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
    // 跳过 thought（思考）片段，只取正式正文
    const text = parts
      .filter((p) => typeof p?.text === "string" && !p.thought)
      .map((p) => p.text as string)
      .join("")
      .trim();

    if (!text) {
      const blockReason = payload?.promptFeedback?.blockReason;
      const finishReason = cand?.finishReason;
      const why = blockReason
        ? `promptFeedback.blockReason=${blockReason}`
        : finishReason
          ? `finishReason=${finishReason}`
          : "返回为空";
      throw new Error(`模型返回为空（${why}）`);
    }

    const citations = groundingCitations(payload);
    const usage = payload?.usageMetadata ?? {};
    const queries = cand?.groundingMetadata?.webSearchQueries;
    return {
      text,
      citations,
      usage: {
        input: Number(usage.promptTokenCount ?? 0) || 0,
        output: Number(usage.candidatesTokenCount ?? 0) || 0,
        search: Array.isArray(queries) ? queries.length : 0,
      },
      latencyMs: Date.now() - started,
      raw: payload,
    };
  } finally {
    clearTimeout(timer);
    external?.removeEventListener("abort", onAbort);
  }
}
