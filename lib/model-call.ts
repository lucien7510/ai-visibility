import { GATEWAY_MAP, gatewayOf, PLATFORM_MAP } from "./platforms";
import { askArk, type ArkResult } from "./providers/ark";
import { askOpenAI } from "./providers/openai";
import { askQwen } from "./providers/qwen";
import { askDeepSeek, askHunyuan, askKimi, askQianfan, askZhipu } from "./providers/official";
import { askResponsesWeb } from "./providers/responses-web";
import { askGemini } from "./providers/gemini";
import type { EngineConfig } from "./types";

export interface EngineCallOptions {
  /** 是否开启官方联网搜索（engine.search） */
  search: boolean;
  temperature: number;
  arkBaseUrl?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * 统一的模型调用入口：按平台类型与 searchMode 分发到对应适配器。
 * 采集（lib/collect.ts）与一键测试（lib/api-test.ts）共用此函数，
 * 保证「测试通过」等价于「采集链路可用」。
 */
export async function callEngineModel(
  engine: EngineConfig,
  key: string,
  question: string,
  opts: EngineCallOptions
): Promise<ArkResult> {
  const timeoutMs = opts.timeoutMs ?? 180_000;
  if (engine.provider === "ark") {
    return askArk({
      apiKey: key,
      baseUrl: opts.arkBaseUrl,
      model: engine.model,
      question,
      search: opts.search,
      temperature: opts.temperature,
      timeoutMs,
      signal: opts.signal,
    });
  }

  const def = PLATFORM_MAP[engine.id];
  const gw = gatewayOf(engine);
  const gwDef = gw ? GATEWAY_MAP[gw] : undefined;
  // 多模型平台下的自定义模型：沿用平台的 Base URL 与联网协议（方舟已在上方单独处理）
  const baseUrl = engine.baseUrl || gwDef?.baseUrl || def?.baseUrl || "";
  const mode = gwDef ? gwDef.searchMode : def?.searchMode ?? "none";
  const shared = {
    apiKey: key,
    baseUrl,
    model: engine.model,
    question,
    search: opts.search,
    temperature: opts.temperature,
    timeoutMs,
    signal: opts.signal,
  };

  switch (mode) {
    case "enable_search":
      return askQwen({ ...shared, maxTokens: def?.maxTokens });
    case "deepseek_tool":
      return askDeepSeek({ ...shared, maxTokens: def?.maxTokens });
    case "qianfan_param":
      return askQianfan({ ...shared, maxTokens: def?.maxTokens });
    case "zhipu_tool":
      return askZhipu({ ...shared, maxTokens: def?.maxTokens });
    case "kimi_builtin":
      return askKimi({ ...shared, maxTokens: def?.maxTokens });
    case "hunyuan_enhance":
      return askHunyuan({ ...shared, maxTokens: def?.maxTokens });
    case "responses_web_search":
      return askResponsesWeb({
        ...shared,
        providerLabel: def?.name ?? engine.name ?? "模型平台",
        omitTemperature: def?.omitTemperature,
        maxTokens: def?.maxTokens,
      });
    case "gemini_search":
      return askGemini({
        ...shared,
        omitTemperature: def?.omitTemperature,
        maxTokens: def?.maxTokens,
      });
    default:
      return askOpenAI({
        apiKey: key,
        baseUrl,
        model: engine.model,
        question,
        temperature: opts.temperature,
        omitTemperature: def?.omitTemperature,
        maxTokens: def?.maxTokens,
        timeoutMs,
        signal: opts.signal,
      });
  }
}
