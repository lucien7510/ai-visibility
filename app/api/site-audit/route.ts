import { NextResponse } from "next/server";
import { mutate, readDb } from "@/lib/db";
import { runSiteAudit } from "@/lib/sitecheck";
import { guardRequest } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

/** 只刷新官网诊断，不发起联网检索采集 */
export async function POST(req: Request) {
  // 不带请求体：只做同源校验
  const bad = guardRequest(req, { requireJson: false });
  if (bad) return bad;
  try {
    const db = await readDb();
    if (!db.brand.site) return NextResponse.json({ ok: false, error: "未配置官网域名" }, { status: 400 });
    const audit = await runSiteAudit(db.brand.site);
    await mutate((d) => {
      d.siteAudit = audit;
    });
    return NextResponse.json({ ok: true, audit });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
