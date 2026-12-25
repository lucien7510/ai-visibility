import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { mutate, readDb } from "@/lib/db";
import { guardRequest } from "@/lib/api-guard";

/** 为一条快照生成（或复用）公开分享 token；返回 /s/<token> 路径 */
export async function POST(req: Request) {
  const bad = guardRequest(req);
  if (bad) return bad;
  let snapshotId = "";
  try {
    const body = await req.json();
    snapshotId = String(body?.snapshotId ?? "").trim();
  } catch {
    snapshotId = "";
  }
  if (!snapshotId) return NextResponse.json({ error: "缺少快照标识" }, { status: 400 });

  const db = await readDb();
  const exists = db.answers.some((a) => a.id === snapshotId && !a.error && !!a.text?.trim());
  if (!exists) return NextResponse.json({ error: "快照不存在或没有可分享的正文" }, { status: 404 });

  let token = "";
  await mutate((d) => {
    if (!Array.isArray(d.shareLinks)) d.shareLinks = [];
    let link = d.shareLinks.find((x) => x.snapshotId === snapshotId);
    if (!link) {
      let t = "";
      do {
        t = randomBytes(6).toString("base64url").replace(/[^A-Za-z0-9]/g, "x");
      } while (t.length < 8 || d.shareLinks.some((x) => x.token === t));
      link = { token: t, snapshotId, createdAt: new Date().toISOString() };
      d.shareLinks.push(link);
    }
    token = link.token;
  });

  return NextResponse.json({ token, path: `/s/${token}` });
}
