import { domainOf } from "../analyze";
import { gatewayErrorHint } from "../key-guard";
import type { Citation } from "../types";
import type { ArkResult } from "./ark";

export interface QwenAskOptions {
  apiKey: string;
  /** 兼容模式 Base URL（系统设置中的配置项），内部自动换算为原生多模态接口地址 */
  baseUrl?: string;
  model: string;
  question: string;
  search: boolean;
  temperature: number;
  maxTokens?: number;
  timeoutMs?: number;
  /** 诊断中止信号：同一平台已判定配置错误时取消在途请求 */
  signal?: AbortSignal;
}

const DEFAULT_QWEN_BASE = "https://dashscope.aliyuncs.com/compatible-mode/v1";
const QWEN_NATIVE_PATH = "/api/v1/services/aigc/multimodal-generation/generation";

/**
 * 通义千问联网检索的引用来源只在 DashScope 原生接口的 output.search_info.search_results 里返回，
 * 兼容模式（compatible-mode/v1/chat/completions）不返回来源映射，正文只有 [ref_1] 编号，
 * 导致无法归档信源。这里统一走原生多模态接口并解析 search_info。
 */
export function qwenNativeUrl(baseUrl?: string): string {
  const base = (baseUrl || "").trim().replace(/\/+$/, "") || DEFAULT_QWEN_BASE;
  // 百炼兼容模式地址（含国际站 / 自定义代理）：按同源换算为原生多模态接口
  if (/\/compatible-mode\/v\d+$/i.test(base)) return base.replace(/\/compatible-mode\/v\d+$/i, QWEN_NATIVE_PATH);
  if (/\/api\/v1\/services\/aigc\/multimodal-generation\/generation$/i.test(base)) return base;
  // 自定义以 /v1、/v2 结尾的地址：按同源换算；其余地址原样请求（如用户直接填写完整原生接口地址）
  if (/\/v\d+$/i.test(base)) {
    try {
      return `${new URL(base).origin}${QWEN_NATIVE_PATH}`;
    } catch {
      /* fallthrough */
    }
  }
  return base;
}

function contentText(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((c) => {
        if (typeof c === "string") return c;
        if (c && typeof c === "object" && typeof (c as { text?: unknown }).text === "string") {
          return (c as { text: string }).text;
        }
        return "";
      })
      .join("")
      .trim();
  }
  if (content && typeof content === "object" && typeof (content as { text?: unknown }).text === "string") {
    return (content as { text: string }).text.trim();
  }
  return "";
}

/** 从 output.search_info.search_results 提取联网引用来源（兼容兼容模式字段位置，兜底正文 URL） */
export function qwenCitations(payload: unknown, text: string): Citation[] {
  const out: Citation[] = [];
  const seen = new Set<string>();
  const p = payload as { output?: { search_info?: { search_results?: unknown } }; search_info?: { search_results?: unknown } } | null;
  const raw = p?.output?.search_info?.search_results ?? p?.search_info?.search_results ?? [];
  if (Array.isArray(raw)) {
    for (const r of raw) {
      const item = r as { url?: unknown; title?: unknown; site_name?: unknown };
      const url = typeof item?.url === "string" ? item.url.trim() : "";
      if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      out.push({
        url,
        title: String(item?.title ?? item?.site_name ?? "").trim(),
        domain: domainOf(url),
      });
    }
  }
  if (!out.length && text) {
    const re = /https?:\/\/[^\s，。；）)"'<>]+/g;
    for (const m of text.match(re) ?? []) {
      if (seen.has(m)) continue;
      seen.add(m);
      out.push({ url: m, title: "", domain: domainOf(m) });
    }
  }
  return out;
}

/**
 * 通义千问调用：走 DashScope 原生多模态生成接口，开启 enable_search 并请求来源标注（enable_citation），
 * 返回正文、联网引用来源与用量，结构与 askArk / askOpenAI 对齐。
 */
export async function askQwen(opts: QwenAskOptions): Promise<ArkResult> {
  const { apiKey, model, question, search, temperature, maxTokens = 8192, timeoutMs = 180000 } = opts;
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
    const parameters: Record<string, unknown> = {
      result_format: "message",
      max_tokens: maxTokens,
      temperature,
    };
    if (search) {
      parameters.enable_search = true;
      parameters.search_options = {
        forced_search: true,
        enable_source: true,
        enable_citation: true,
        citation_format: "[ref_]",
      };
    }
    const res = await fetch(qwenNativeUrl(opts.baseUrl), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        input: { messages: [{ role: "user", content: [{ text: question }] }] },
        parameters,
      }),
      signal: ctrl.signal,
    });

    const rawText = await res.text();
    let payload: unknown = null;
    try {
      payload = JSON.parse(rawText);
    } catch {
      payload = null;
    }
    const obj = payload as {
      code?: string;
      message?: string;
      error?: { message?: string };
      output?: { choices?: { message?: { content?: unknown } }[]; search_info?: { search_results?: unknown[] } };
      usage?: {
        input_tokens?: number;
        output_tokens?: number;
        prompt_tokens?: number;
        completion_tokens?: number;
        plugins?: { search?: { count?: number } };
      };
    } | null;
    if (!res.ok) {
      const msg = obj?.error?.message || obj?.message || obj?.code || rawText.slice(0, 200) || res.statusText;
      const hint = gatewayErrorHint("bailian", apiKey, res.status, `${obj?.code ?? ""} ${msg}`);
      const sep = hint && !/[。.!！?？]$/.test(msg) ? "。" : "";
      throw new Error(`${model} 接口返回 ${res.status}：${msg}${sep}${hint}`);
    }

    const text = contentText(obj?.output?.choices?.[0]?.message?.content);
    if (!text) throw new Error("模型返回为空");

    const citations = qwenCitations(payload, text);
    const u = obj?.usage ?? {};
    const searchCount =
      Number(u.plugins?.search?.count ?? 0) ||
      (Array.isArray(obj?.output?.search_info?.search_results) && obj.output.search_info.search_results.length ? 1 : 0);
    return {
      text,
      citations,
      usage: {
        input: Number(u.input_tokens ?? u.prompt_tokens ?? 0) || 0,
        output: Number(u.output_tokens ?? u.completion_tokens ?? 0) || 0,
        search: searchCount,
      },
      latencyMs: Date.now() - started,
      raw: payload,
    };
  } finally {
    clearTimeout(timer);
    external?.removeEventListener("abort", onAbort);
  }
}
