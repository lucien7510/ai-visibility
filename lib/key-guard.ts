import type { GatewayId } from "./platforms";

/**
 * 多模型平台 API Key / Base URL 合规与配对检查（前后端共用，不依赖 Node API）。
 *
 * 背景（官方口径）：
 * - 阿里云百炼：按量付费 Key（sk- 开头）、Token Plan / Coding Plan 专属 Key（sk-sp- 开头）与各自 Base URL
 *   相互隔离、必须配套，混用会 401/403 或误走按量计费；各地域 API Key 独立、不能跨地域使用；
 *   业务空间专属域名仅接受该业务空间所属 Key。其中 Token Plan / Coding Plan 官方仅允许在 Claude Code、
 *   Codex 等编程工具中交互式使用，禁止用于自动化脚本 / 后端服务。
 * - 百度千帆：新版 API Key（通常 bce-v3/ALTAK-… 开头，Bearer 直传）配 https://qianfan.baidubce.com/v2；
 *   旧版 AK/SK 换取的 access_token 只适用于旧接口，不能用于 v2。Coding Plan 专属 Key（sk-sp- 开头）与
 *   专属地址 https://qianfan.baidubce.com/v2/coding 同样仅限编程工具，禁止后端 / 自动化调用。
 * - 火山方舟：普通方舟按量 Key 与 Agent Plan 订阅 Key 均可合法用于程序化调用，由 ark-detect 自动对齐地址。
 */

export interface GatewayKeyCheck {
  /** 是否禁止保存（订阅套餐专属 Key，官方禁止用于后端 / 自动化调用） */
  blocked: boolean;
  error?: string;
  /** 允许保存，但需提醒的疑似问题（如千帆 Key 不是新版 bce-v3 形态） */
  warning?: string;
}

const EMPTY_OK: GatewayKeyCheck = { blocked: false };

/** 是否为编程订阅套餐专属 Key（百炼 Token Plan / Coding Plan、千帆 Coding Plan 均为 sk-sp- 开头） */
export function isSubscriptionPlanKey(rawKey?: string): boolean {
  return /^sk-sp-/i.test((rawKey || "").trim());
}

/** 是否为订阅套餐专属 Base URL（仅限编程工具交互式使用，禁止后端 / 自动化调用） */
export function isSubscriptionPlanBaseUrl(gw: GatewayId, rawBase?: string): boolean {
  const u = (rawBase || "").trim().toLowerCase();
  if (!u) return false;
  let host = "";
  try {
    host = new URL(u).hostname.toLowerCase();
  } catch {
    const m = u.match(/^[a-z]+:\/\/([^/?#]+)/);
    host = m ? m[1].split(":")[0] : "";
  }
  if (gw === "bailian") {
    return (
      host.startsWith("coding.") ||
      host.startsWith("coding-intl.") ||
      host.startsWith("token-plan.") ||
      /(?:^|\/\/)(?:coding|coding-intl|token-plan)[.-]/.test(u)
    );
  }
  if (gw === "qianfan") {
    return /\/v2\/coding(?:\/|$|\?)/.test(u) || /\/anthropic\/coding(?:\/|$)/.test(u);
  }
  return false;
}

/** 该平台官方默认域名（用于判断是否官方接口，自定义代理地址不做 Key 形态告警） */
function isOfficialBase(gw: GatewayId, rawBase?: string): boolean {
  const u = (rawBase || "").trim().toLowerCase();
  if (!u) return true;
  if (gw === "bailian") return /dashscope(-intl|-us)?\.aliyuncs\.com|maas\.aliyuncs\.com/.test(u);
  if (gw === "qianfan") return /qianfan\.baidubce\.com/.test(u);
  return true;
}

const PLAN_KEY_BLOCKED: Record<"bailian" | "qianfan", string> = {
  bailian:
    "这是阿里云百炼编程订阅套餐（Coding Plan / Token Plan）的专属 API Key（sk-sp- 开头）：官方仅允许在 Claude Code 等编程工具中交互式使用，禁止用于自动化脚本或后端服务（违规可能导致订阅停用或 Key 被封禁）。请到百炼控制台改用按量付费 API Key（sk- 开头）后重新保存。若该 Key 写在项目 .env 的 DASHSCOPE_API_KEY 中，请一并修改 .env。",
  qianfan:
    "这是百度千帆 Coding Plan 编程订阅套餐的专属 API Key（sk-sp- 开头）：官方仅允许在编程工具中交互式使用，禁止用于自动化脚本或后端服务（违规可能导致限流、订阅停用或账号封禁）。请到千帆控制台「系统管理 → API Key」改用按量付费 Key（bce-v3/ALTAK-… 开头）配 https://qianfan.baidubce.com/v2 后重新保存。若该 Key 写在项目 .env 的 QIANFAN_API_KEY 中，请一并修改 .env。",
};

/** 检查平台 API Key 形态（保存前 + 保存接口共用） */
export function checkGatewayKey(gw: GatewayId, rawKey?: string, rawBase?: string): GatewayKeyCheck {
  const key = (rawKey || "").trim();
  if (!key) return EMPTY_OK;

  if ((gw === "bailian" || gw === "qianfan") && isSubscriptionPlanKey(key)) {
    return { blocked: true, error: PLAN_KEY_BLOCKED[gw] };
  }

  // 千帆：新版按量付费 Key 通常以 bce-v3/ALTAK- 开头；旧版 AK/SK 或 access_token 不能用于 v2
  if (gw === "qianfan" && isOfficialBase(gw, rawBase) && !/^bce-v3\//i.test(key)) {
    return {
      blocked: false,
      warning:
        "该 Key 不像千帆新版 API Key（通常以 bce-v3/ALTAK-… 开头）：若填的是旧版 AK/SK 或 access_token，无法用于 v2 接口（会返回 401），请到千帆控制台「系统管理 → API Key」创建新版 Key。",
    };
  }

  // 百炼：按量付费 DashScope Key 通常以 sk- 开头
  if (gw === "bailian" && isOfficialBase(gw, rawBase) && !/^sk-/i.test(key)) {
    return {
      blocked: false,
      warning:
        "该 Key 不像百炼按量付费 API Key（通常以 sk- 开头）：请确认没有填成阿里云 AccessKey（AK/SK）或其他平台的 Key。",
    };
  }

  return EMPTY_OK;
}

/** 检查平台 Base URL 是否为官方禁止后端调用的订阅套餐专属地址 */
export function checkGatewayBase(gw: GatewayId, rawBase?: string): GatewayKeyCheck {
  const base = (rawBase || "").trim();
  if (!base || !isSubscriptionPlanBaseUrl(gw, base)) return EMPTY_OK;
  if (gw === "bailian") {
    return {
      blocked: true,
      error:
        "这是阿里云百炼编程订阅套餐（Coding Plan / Token Plan）的专属接口地址：官方仅允许编程工具交互式使用，禁止后端 / 自动化调用。请恢复按量付费地址：北京 https://dashscope.aliyuncs.com/compatible-mode/v1（新加坡 https://dashscope-intl.aliyuncs.com/compatible-mode/v1）。",
    };
  }
  if (gw === "qianfan") {
    return {
      blocked: true,
      error:
        "这是百度千帆 Coding Plan 的专属接口地址（…/v2/coding）：官方仅允许编程工具交互式使用，禁止后端 / 自动化调用。请恢复通用地址 https://qianfan.baidubce.com/v2。",
    };
  }
  return EMPTY_OK;
}

/**
 * 运行时错误提示：根据平台、Key 形态、HTTP 状态与报错内容，给出可执行的中文建议。
 * 返回空字符串表示无需追加提示（如方舟由 ark.ts 自行处理）。
 */
export function gatewayErrorHint(
  gw: GatewayId,
  rawKey: string | undefined,
  status: number | null,
  rawMessage: string
): string {
  const msg = (rawMessage || "").toLowerCase();
  const planKey = isSubscriptionPlanKey(rawKey);

  if (gw === "bailian") {
    if (planKey || /sk-sp-|coding.?plan|token.?plan/.test(msg)) {
      return "该 Key / 地址属于百炼编程订阅套餐（Coding Plan / Token Plan，sk-sp- 开头），官方禁止后端 / 自动化调用；请改用按量付费 API Key（sk- 开头）与按量付费地址（北京 dashscope.aliyuncs.com / 新加坡 dashscope-intl.aliyuncs.com）。";
    }
    if (status === 401 || status === 403 || /invalidapikey|invalid api[-_ ]?key|unauthorized|鉴权/.test(msg)) {
      return "百炼鉴权失败：请确认 ① 使用的是按量付费 API Key（不是编程订阅套餐专属 Key）；② Key 与 Base URL 地域配套（北京 dashscope.aliyuncs.com / 新加坡 dashscope-intl.aliyuncs.com，各地域 Key 独立不通用）；③ 使用业务空间专属域名时须使用该空间的 Key。";
    }
    if (status === 404 || /model_not_found|model not found|no such model|model.*does not exist|invalid.*model/.test(msg)) {
      return "请核对模型名（如 qwen-plus / qwen-max，以百炼控制台当前可用的模型为准）以及该地域是否提供该模型。";
    }
    return "";
  }

  if (gw === "qianfan") {
    if (planKey || /coding.?plan|sk-sp-|coding_plan_/.test(msg)) {
      return "Coding Plan 专属 Key / 地址仅限编程工具交互式使用，官方禁止后端 / 自动化调用；请改用千帆新版按量付费 API Key（bce-v3/ALTAK-… 开头）配 https://qianfan.baidubce.com/v2。";
    }
    if (status === 401 || status === 403 || /invalid.*api.?key|unauthorized|access.?denied|鉴权/.test(msg)) {
      return "千帆鉴权失败：请确认 ① 使用的是千帆新版 API Key（通常以 bce-v3/ALTAK-… 开头，直接 Bearer 传递）；旧版 AK/SK 换取的 access_token 只适用于旧接口，不能用于 v2；② 未误填编程订阅套餐专属 Key；③ 该 Key 的权限包含模型服务。";
    }
    if (status === 404 || /model.*not.*(found|exist)|no such model|invalid.*model|模型.*不存在/.test(msg)) {
      return "请核对模型名（如 ernie-5.1 等，以千帆控制台当前可用的模型为准）。";
    }
    return "";
  }

  return "";
}
