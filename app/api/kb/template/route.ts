import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";
import { buildTemplate } from "@/lib/kb-io";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 导出品牌知识库空白模板：只有表头、示例行与填写要求，不含线上数据 */
export async function GET() {
  const db = await readDb();
  const buf = buildTemplate(db);
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const name = `品牌知识库模板_${db.brand.shortName || "企业"}_${ymd}.xlsx`;
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="kb-template.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
