import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";
import { buildQuestionsContentExport } from "@/lib/questions-io";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 导出问题集基线完整内容（带排版与表格样式的 Excel，仅供查看 / 归档） */
export async function GET() {
  const db = await readDb();
  const buf = buildQuestionsContentExport(db);
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const name = `问题集基线内容_${db.brand.shortName || "企业"}_${ymd}.xlsx`;
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="questions-content.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
