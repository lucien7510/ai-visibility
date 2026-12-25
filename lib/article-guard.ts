import { ARTICLE_LIMITS } from "./article-limits";
import { checkApiRequest, createLimiter, type GuardResult } from "./api-guard";

/**
 * 文章生成接口（/api/articles/generate）专用防护：
 * 请求头 / 来源 / 体积校验复用 lib/api-guard.ts；
 * 这里补充字段长度与数量上限（限制输入 Token），以及每小时 5 次、间隔 5 秒、并发 1 的限流。
 */

export type { GuardResult };

const limiter = createLimiter("articles-generate", {
  label: "文章生成",
  perHour: ARTICLE_LIMITS.perHour,
  minIntervalMs: ARTICLE_LIMITS.minIntervalMs,
});

/** 校验请求头：Content-Type、Origin / Sec-Fetch-Site、Content-Length */
export function checkArticleRequestHeaders(req: Request): GuardResult {
  return checkApiRequest(req, { requireJson: true, maxBodyBytes: ARTICLE_LIMITS.bodyBytes });
}

/** 校验字段长度与数量上限；返回第一条错误文案，全部通过返回 null */
export function checkArticleFields(body: Record<string, unknown>): string | null {
  const str = (v: unknown) => (typeof v === "string" ? v : "");

  if (str(body.systemPrompt).length > ARTICLE_LIMITS.systemPromptChars) {
    return `系统提示词过长：最多 ${ARTICLE_LIMITS.systemPromptChars} 字符`;
  }
  if (str(body.topic).length > ARTICLE_LIMITS.topicChars) {
    return `主题 / 补充要求过长：最多 ${ARTICLE_LIMITS.topicChars} 字符`;
  }
  for (const key of ["images", "videos"] as const) {
    const arr = body[key];
    if (!Array.isArray(arr)) continue;
    if (arr.length > ARTICLE_LIMITS.mediaCount) {
      return `素材数量过多：最多 ${ARTICLE_LIMITS.mediaCount} 条`;
    }
    for (const item of arr) {
      const m = item as { name?: unknown; note?: unknown } | null;
      if (str(m?.name).length > ARTICLE_LIMITS.mediaNameChars) return "素材名称过长";
      if (str(m?.note).length > ARTICLE_LIMITS.mediaNoteChars) {
        return `素材说明过长：单条最多 ${ARTICLE_LIMITS.mediaNoteChars} 字符`;
      }
    }
  }
  for (const key of ["productIds", "questionIds"] as const) {
    const arr = body[key];
    if (Array.isArray(arr) && arr.length > ARTICLE_LIMITS.idCount) {
      return `选择项过多：最多 ${ARTICLE_LIMITS.idCount} 个`;
    }
  }
  return null;
}

/** 申请一次生成名额（含每小时次数 / 最小间隔 / 并发锁） */
export function acquireArticleSlot(now = Date.now()): GuardResult {
  return limiter.acquire(now);
}

/** 释放并发锁 */
export function releaseArticleSlot(): void {
  limiter.release();
}
