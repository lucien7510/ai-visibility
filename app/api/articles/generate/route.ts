import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";
import { DEFAULT_ARTICLE_SYSTEM_PROMPT, generateArticle, type ArticleGenerateInput } from "@/lib/article";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 根据知识库生成 GEO 宣传文章：不写库，仅返回文本供前端预览/下载 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as ArticleGenerateInput;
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
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
