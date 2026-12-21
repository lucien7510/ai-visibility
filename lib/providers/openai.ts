import { extractCitations, type ArkResult } from "./ark";
import type { Citation } from "../types";

export interface OpenAIAskOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  question: string;
  temperature: number;
  /** 是否为支持 enable_search 的平台（通义千问 DashScope 兼容模式）开启联网检索 */
  enableSearch?: boolean;
  /** 不支持 temperature 参数时省略该字段（MiniMax M 系列固定为 1） */
  omitTemperature?: boolean;
  /** max_tokens 上限，默认 4096（百川为 2048） */
  maxTokens?: number;
  timeoutMs?: number;
  /** 诊断中止信号：同一平台已判定配置错误时取消在途请求 */
  signal?: AbortSignal;
}

/**
 * 通用 OpenAI Chat Completions 兼容调用：用于 DeepSeek / Kimi / 腾讯混元 / 通义千问 / 文心一言。
 * 返回结构对齐 askArk（text / citations / usage / latencyMs）。
 */
export async function askOpenAI(opts: OpenAIAskOptions): Promise<ArkResult> {
  const { apiKey, baseUrl, model, question, temperature, enableSearch, omitTemperature, maxTokens = 4096, timeoutMs = 180000 } = opts;
  const base = baseUrl.trim().replace(/\/+$/, "");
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
      messages: [{ role: "user", content: question }],
      max_tokens: maxTokens,
      stream: false,
    };
    if (!omitTemperature) body.temperature = temperature;
    if (enableSearch) body.enable_search = true;

    const res = await fetch(`${base}/chat/completions`, {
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
      const msg = payload?.error?.message || payload?.message || rawText.slice(0, 200) || res.statusText;
      throw new Error(`${model} 接口返回 ${res.status}：${msg}`);
    }

    const text: string =
      payload?.choices?.[0]?.message?.content ??
      payload?.choices?.[0]?.text ??
      "";
    const cleanText = String(text ?? "").trim();
    if (!cleanText) throw new Error("模型返回为空");

    const citations: Citation[] = extractCitations(payload, "");
    const u = payload?.usage ?? {};
    return {
      text: cleanText,
      citations,
      usage: {
        input: Number(u.prompt_tokens ?? u.input_tokens ?? 0) || 0,
        output: Number(u.completion_tokens ?? u.output_tokens ?? 0) || 0,
        search: 0,
      },
      latencyMs: Date.now() - started,
      raw: payload,
    };
  } finally {
    clearTimeout(timer);
    external?.removeEventListener("abort", onAbort);
  }
}
