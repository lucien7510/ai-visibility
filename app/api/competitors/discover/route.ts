import { NextResponse } from "next/server";
import { identifyScopeCandidates } from "@/lib/candidates";
import { checkApiRequest, createLimiter } from "@/lib/api-guard";
import type { CompetitorScope } from "@/lib/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const SCOPES: CompetitorScope[] = ["latest", "all"];

/** 该接口会调用模型批量识别竞品，成本较高：每小时最多 5 次、间隔 15 秒、并发 1 */
const limiter = createLimiter("competitors-discover", { label: "竞品识别", perHour: 5, minIntervalMs: 15_000 });

function reject(status: number, error: string, retryAfterSec?: number) {
  return NextResponse.json(
    { ok: false, error },
    { status, headers: retryAfterSec ? { "Retry-After": String(retryAfterSec) } : undefined }
  );
}

/**
 * 「自动识别」：按当前统计范围（本轮 / 最近 30 轮）识别疑似竞品，
 * 写入「竞品洞察」候选池（不自动加入竞品列表），由用户查看筛选后一键添加。
 */
export async function POST(req: Request) {
  // 请求头防护：JSON 格式 / 同源校验 / 请求体大小
  const head = checkApiRequest(req);
  if (!head.ok) return reject(head.status, head.error, head.retryAfterSec);

  let scope: CompetitorScope = "all";
  try {
    const body = await req.json();
    if (body && SCOPES.includes(body.scope)) scope = body.scope;
  } catch {
    /* 空 body 默认最近 30 轮 */
  }

  // 限流：每小时次数 + 最小间隔 + 并发锁
  const slot = limiter.acquire();
  if (!slot.ok) return reject(slot.status, slot.error, slot.retryAfterSec);
  try {
    const r = await identifyScopeCandidates(scope);
    return NextResponse.json(r);
  } catch (e) {
    return reject(400, e instanceof Error ? e.message : String(e));
  } finally {
    limiter.release();
  }
}
