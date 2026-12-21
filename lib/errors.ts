import type { EngineErrorCategory } from "./types";

export interface FatalErrorMatch {
  category: EngineErrorCategory;
  label: string;
}

const cleanMsg = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 300);

/** 去掉「模型名 接口返回 xxx：」等前缀便于归类（只用于匹配，不改展示文案） */
function compact(message: string): string {
  return cleanMsg(message);
}

/**
 * 判断诊断调用错误是否属于「应立即停止该平台后续题目」的致命问题：
 * - 预算 / 额度不足（余额不足、欠费、insufficient quota、402 等）
 * - API Key / 鉴权配置错误（401 / 403、invalid api key 等）
 * - 模型或请求配置错误（400 / 404 / 422、model not found、invalid model 等）
 * - 接口地址 / 网络不可达（fetch failed、ENOTFOUND、ECONNREFUSED、证书错误等）
 * 返回 null 表示临时性错误（超时、429 限流未带额度说明、5xx 服务端异常等），可继续后续题目。
 */
export function classifyFatalError(rawMessage: string): FatalErrorMatch | null {
  const msg = compact(rawMessage);

  // 先匹配 429/403 里常见的「额度/预算」说明，避免被归为限流或鉴权
  if (
    /余额不足|欠费|额度(不足|已用尽|用完|超限)|预算(不足|超限|用完)|费用不足|账户.*(欠费|冻结|受限)|insufficient[_ ]?(quota|balance|funds|credit)|quota|arrearage|budget|billing|payment required|account.*(overdue|suspend)|(?:接口返回|HTTP)\s*402\b/i.test(
      msg
    )
  ) {
    return { category: "quota", label: "预算/额度不足" };
  }

  if (
    /(?:接口返回|HTTP)\s*(401|403)\b|invalid[_ ]?api[_ ]?key|incorrect api key|api[_ ]?key.*(invalid|missing|expired|not valid)|unauthorized|authentication|鉴权失败|鉴权错误|密钥.*(无效|错误|过期|缺失)|令牌.*(无效|过期)|permission denied|access denied/i.test(
      msg
    )
  ) {
    return { category: "auth", label: "API Key 配置错误" };
  }

  if (
    /(?:接口返回|HTTP)\s*(400|404|422)\b|model[_ ]?not[_ ]?found|no such model|invalid[_ ]?model|unsupported model|does not exist|模型.*(不存在|无效|未找到|不支持)|invalid[_ ]?parameter|bad request|参数(错误|无效)/i.test(
      msg
    )
  ) {
    return { category: "model", label: "模型/请求配置错误" };
  }

  if (
    /fetch failed|ENOTFOUND|ECONNREFUSED|EAI_AGAIN|getaddrinfo|certificate|CERT_|ERR_TLS|self[- ]signed|invalid url|failed to parse url|ECONNRESET|socket hang up/i.test(
      msg
    )
  ) {
    return { category: "endpoint", label: "接口地址/网络配置错误" };
  }

  return null;
}

export function truncateError(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : String(raw ?? "");
  return cleanMsg(msg) || "未知错误";
}
