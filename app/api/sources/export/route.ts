import { NextResponse } from "next/server";
import { buildState } from "@/lib/analyze";
import { readDb } from "@/lib/db";
import { buildSourcesContentExport } from "@/lib/sources-io";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 导出信源资产完整内容（带排版与表格样式的 Excel，仅供查看 / 归档） */
export async function GET() {
  const db = await readDb();
  const state = buildState(db);
  const buf = buildSourcesContentExport(state);
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const name = `信源资产内容_${db.brand.shortName || "企业"}_${ymd}.xlsx`;
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="sources-content.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
