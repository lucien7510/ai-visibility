import { NextResponse } from "next/server";
import { startRun } from "@/lib/collect";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let qids: string[] | undefined;
  try {
    const body = await req.json();
    if (Array.isArray(body?.qids)) qids = body.qids;
  } catch {
    /* 空 body 也可以 */
  }
  try {
    const run = await startRun({ qids });
    return NextResponse.json({ ok: true, run });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
