import { NextResponse } from "next/server";
import { buildState } from "@/lib/analyze";
import { readDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const runId = url.searchParams.get("runId");
  const db = await readDb();
  const state = buildState(db, runId);
  return NextResponse.json(state, {
    headers: { "Cache-Control": "no-store" },
  });
}
