import { NextResponse } from "next/server";
import { checkApiRequest, createLimiter } from "@/lib/api-guard";
import { startRun } from "@/lib/collect";

export const dynamic = "force-dynamic";

const limiter = createLimiter("run", { label: "采集", perHour: 10, minIntervalMs: 10_000 });

function reject(status: number, error: string, retryAfterSec?: number) {
  return NextResponse.json(
    { ok: false, error },
    { status, headers: retryAfterSec ? { "Retry-After": String(retryAfterSec) } : undefined }
  );
}

export async function POST(req: Request) {
  // 请求头防护：JSON 格式 / 同源校验 / 请求体大小
  const head = checkApiRequest(req);
  if (!head.ok) return reject(head.status, head.error, head.retryAfterSec);

  let qids: string[] | undefined;
  try {
    const body = await req.json();
    if (Array.isArray(body?.qids)) qids = body.qids;
  } catch {
    /* 空 body 也可以 */
  }

  // 限流：每小时次数 + 最小间隔 + 并发锁
  const slot = limiter.acquire();
  if (!slot.ok) return reject(slot.status, slot.error, slot.retryAfterSec);
  try {
    const run = await startRun({ qids });
    return NextResponse.json({ ok: true, run });
  } catch (e) {
    return reject(400, e instanceof Error ? e.message : String(e));
  } finally {
    limiter.release();
  }
}
