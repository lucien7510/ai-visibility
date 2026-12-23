import { ARK_BASE_PLAN, ARK_BASE_STANDARD, type ArkEndpointKind } from "./platforms";

const DETECT_TIMEOUT_MS = 6000;

/**
 * 识别火山方舟 API Key 的类型（仅服务端）：
 * - "standard"：普通方舟（按量付费）API Key —— GET /api/v3/models 返回 200（免费，不消耗生成额度）
 * - "plan"：Agent Plan（订阅套餐）专属 Key —— 普通接口 401；Agent Plan 接口不支持 GET /models，
 *   用套餐内 Lite 模型发一个最小 responses 请求（16 tokens），只要不是 401 即说明 Key 被接受
 * - null：无法识别（Key 无效，或网络异常）
 */
export async function detectArkKeyKind(apiKey: string): Promise<ArkEndpointKind | null> {
  const key = (apiKey || "").trim();
  if (!key) return null;

  const probeStandard = async (): Promise<boolean> => {
    try {
      const res = await fetch(`${ARK_BASE_STANDARD}/models`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(DETECT_TIMEOUT_MS),
      });
      return res.ok;
    } catch {
      return false;
    }
  };

  const probePlan = async (): Promise<boolean> => {
    try {
      const res = await fetch(`${ARK_BASE_PLAN}/responses`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "doubao-seed-2.1-lite",
          input: [{ role: "user", content: [{ type: "input_text", text: "ping" }] }],
          max_output_tokens: 16,
        }),
        signal: AbortSignal.timeout(DETECT_TIMEOUT_MS),
      });
      // 401 = Key 不被 Agent Plan 接口接受；200 / 429（额度用尽）/ 404（模型未开通）等都说明 Key 类型匹配
      return res.status !== 401;
    } catch {
      return false;
    }
  };

  const [standard, plan] = await Promise.all([probeStandard(), probePlan()]);
  if (standard) return "standard";
  if (plan) return "plan";
  return null;
}
