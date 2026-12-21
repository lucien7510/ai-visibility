import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";
import { runApiTests } from "@/lib/api-test";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** 系统设置：API 调用一键测试（逐个真实调用已配置的模型，检查基础调用与联网搜索是否正常） */
export async function POST() {
  try {
    const db = await readDb();
    const result = await runApiTests(db);
    return NextResponse.json({ ok: true, result }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : String(e) },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
