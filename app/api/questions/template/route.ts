import { NextResponse } from "next/server";
import { buildQuestionsTemplate } from "@/lib/questions-io";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 导出问题集基线空白模板：只有表头、示例行与填写要求，不含线上题库数据 */
export async function GET() {
  const buf = buildQuestionsTemplate();
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const name = `问题集基线模板_${ymd}.xlsx`;
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="questions-template.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
