import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";
import { runApiTests } from "@/lib/api-test";
import { checkApiRequest, createLimiter } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** 该接口会逐个真实调用已配置模型：每小时最多 10 次、间隔 10 秒、并发 1；不读请求体，故不要求 JSON */
const limiter = createLimiter("settings-test", { label: "API 测试", perHour: 10, minIntervalMs: 10_000 });

function reject(status: number, error: string, retryAfterSec?: number) {
  return NextResponse.json(
    { ok: false, error },
    { status, headers: { "Cache-Control": "no-store", ...(retryAfterSec ? { "Retry-After": String(retryAfterSec) } : {}) } }
  );
}

/** 系统设置：API 调用一键测试（逐个真实调用已配置的模型，检查基础调用与联网搜索是否正常） */
export async function POST(req: Request) {
  // 请求头防护：同源校验 / 请求体大小（前端此接口不带 body，不做 JSON 要求）
  const head = checkApiRequest(req, { requireJson: false });
  if (!head.ok) return reject(head.status, head.error, head.retryAfterSec);

  // 限流：每小时次数 + 最小间隔 + 并发锁
  const slot = limiter.acquire();
  if (!slot.ok) return reject(slot.status, slot.error, slot.retryAfterSec);
  try {
    const db = await readDb();
    const result = await runApiTests(db);
    return NextResponse.json({ ok: true, result }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return reject(500, e instanceof Error ? e.message : String(e));
  } finally {
    limiter.release();
  }
}
