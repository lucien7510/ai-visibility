import { NextResponse } from "next/server";
import { identifyScopeCandidates } from "@/lib/candidates";
import type { CompetitorScope } from "@/lib/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const SCOPES: CompetitorScope[] = ["latest", "all"];

/**
 * 「自动识别」：按当前统计范围（本轮 / 最近 30 轮）识别疑似竞品，
 * 写入「竞品洞察」候选池（不自动加入竞品列表），由用户查看筛选后一键添加。
 */
export async function POST(req: Request) {
  let scope: CompetitorScope = "all";
  try {
    const body = await req.json();
    if (body && SCOPES.includes(body.scope)) scope = body.scope;
  } catch {
    /* 空 body 默认最近 30 轮 */
  }
  try {
    const r = await identifyScopeCandidates(scope);
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
