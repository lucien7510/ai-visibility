import { NextResponse } from "next/server";
import { mutate, readDb } from "@/lib/db";
import { resolveSourceOwnership } from "@/lib/sources";
import { guardRequest } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 手动修改信源归属：
 * - body.manualSelf: true=自身资产，false=非自身资产，null=清除手动修改恢复自动判定
 * - 兼容旧参数 body.nonSelf: true/false（等价于 manualSelf = !nonSelf）
 */
export async function POST(req: Request) {
  const bad = guardRequest(req);
  if (bad) return bad;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }
  const url = String(body.url ?? "").trim();
  if (!url) return NextResponse.json({ ok: false, error: "缺少信源 URL" }, { status: 400 });

  let manualSelf: boolean | null;
  if (body.manualSelf === null) manualSelf = null;
  else if (typeof body.manualSelf === "boolean") manualSelf = body.manualSelf;
  else if (typeof body.nonSelf === "boolean") manualSelf = !body.nonSelf;
  else return NextResponse.json({ ok: false, error: "manualSelf 必须为布尔值或 null" }, { status: 400 });

  try {
    let found = false;
    await mutate((db) => {
      const rec = (db.sources ?? []).find((r) => r.url === url);
      if (!rec) return;
      found = true;
      if (manualSelf === null) delete rec.manualSelf;
      else rec.manualSelf = manualSelf;
    });
    if (!found) return NextResponse.json({ ok: false, error: "未找到该信源" }, { status: 404 });
    const db = await readDb();
    const rec = (db.sources ?? []).find((r) => r.url === url);
    const own = rec ? resolveSourceOwnership(db, rec) : null;
    return NextResponse.json({ ok: true, nonSelf: own?.nonSelf, autoSelf: own?.autoSelf, manualSelf: own?.manualSelf ?? null });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
