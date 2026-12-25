import { NextResponse } from "next/server";
import { engineKey } from "@/lib/platform-keys";
import { mutate, readDb } from "@/lib/db";
import { runSiteAudit } from "@/lib/sitecheck";
import { startRun } from "@/lib/collect";
import { checkApiRequest, createLimiter } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

const limiter = createLimiter("diagnose", { label: "诊断", perHour: 10, minIntervalMs: 10_000 });

function reject(status: number, error: string, retryAfterSec?: number) {
  return NextResponse.json(
    { ok: false, error },
    { status, headers: retryAfterSec ? { "Retry-After": String(retryAfterSec) } : undefined }
  );
}

/**
 * 发起诊断 = 官网诊断（如有）+ 联网检索（按已接入平台逐题采集）
 * 两者都执行完（官网诊断同步、采集异步）后返回，新数据由前端轮询 /api/state 获取
 */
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
    const db = await readDb();
    const key = engineKey(db, "ark-doubao");
    if (!key) {
      return reject(400, "缺少 ARK_API_KEY，请先到「系统设置」填写");
    }

    let audit = null;
    if (db.brand.site && qids === undefined) {
      audit = await runSiteAudit(db.brand.site);
      await mutate((d) => {
        d.siteAudit = audit!;
      });
    }

    const run = await startRun({ qids });
    return NextResponse.json({ ok: true, run, audit });
  } catch (e) {
    return reject(400, e instanceof Error ? e.message : String(e));
  } finally {
    limiter.release();
  }
}
