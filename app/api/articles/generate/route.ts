import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";
import { DEFAULT_ARTICLE_SYSTEM_PROMPT, generateArticle, type ArticleGenerateInput } from "@/lib/article";
import { acquireArticleSlot, checkArticleFields, checkArticleRequestHeaders, releaseArticleSlot } from "@/lib/article-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 统一返回拒绝响应，429 时附带 Retry-After */
function reject(status: number, error: string, retryAfterSec?: number) {
  const headers: Record<string, string> = {};
  if (retryAfterSec) headers["Retry-After"] = String(retryAfterSec);
  return NextResponse.json({ ok: false, error }, { status, headers });
}

/** 根据知识库生成 GEO 宣传文章：不写库，仅返回文本供前端预览/下载 */
export async function POST(req: Request) {
  // 1) 请求头防护：Content-Type / 同源校验 / 请求体大小
  const head = checkArticleRequestHeaders(req);
  if (!head.ok) return reject(head.status, head.error, head.retryAfterSec);

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return reject(400, "请求内容不是合法的 JSON");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return reject(400, "请求内容格式不正确");
  }
  const body = raw as ArticleGenerateInput;

  // 2) 字段长度 / 数量上限（在调模型之前拦下，不计入限流额度）
  const fieldErr = checkArticleFields(raw as Record<string, unknown>);
  if (fieldErr) return reject(400, fieldErr);

  // 3) 限流：每小时次数 + 最小间隔 + 并发锁
  const slot = acquireArticleSlot();
  if (!slot.ok) return reject(slot.status, slot.error, slot.retryAfterSec);

  try {
    const db = await readDb();
    const result = await generateArticle(db, {
      systemPrompt: typeof body.systemPrompt === "string" ? body.systemPrompt : DEFAULT_ARTICLE_SYSTEM_PROMPT,
      productIds: Array.isArray(body.productIds) ? body.productIds.filter((x) => typeof x === "string") : [],
      questionIds: Array.isArray(body.questionIds) ? body.questionIds.filter((x) => typeof x === "string") : [],
      images: Array.isArray(body.images)
        ? body.images.filter((x) => x && typeof x.name === "string").map((x) => ({ name: x.name, note: x.note }))
        : [],
      videos: Array.isArray(body.videos)
        ? body.videos.filter((x) => x && typeof x.name === "string").map((x) => ({ name: x.name, note: x.note }))
        : [],
      engineId: typeof body.engineId === "string" ? body.engineId : undefined,
      topic: typeof body.topic === "string" ? body.topic : undefined,
    });
    if (!result.ok) return reject(400, result.error ?? "生成失败");
    return NextResponse.json(result, { status: 200 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  } finally {
    releaseArticleSlot();
  }
}
