import { NextResponse } from "next/server";
import { engineKey } from "@/lib/platform-keys";
import { mutate, readDb } from "@/lib/db";
import { runSiteAudit } from "@/lib/sitecheck";
import { startRun } from "@/lib/collect";

export const dynamic = "force-dynamic";

/**
 * 发起诊断 = 官网诊断（如有）+ 联网检索（按已接入平台逐题采集）
 * 两者都执行完（官网诊断同步、采集异步）后返回，新数据由前端轮询 /api/state 获取
 */
export async function POST(req: Request) {
  let qids: string[] | undefined;
  try {
    const body = await req.json();
    if (Array.isArray(body?.qids)) qids = body.qids;
  } catch {
    /* 空 body 也可以 */
  }

  try {
    const db = await readDb();
    const key = engineKey(db, "ark-doubao");
    if (!key) {
      return NextResponse.json({ ok: false, error: "缺少 ARK_API_KEY，请先到「系统设置」填写" }, { status: 400 });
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
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
