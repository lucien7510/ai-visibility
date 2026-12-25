import { NextResponse } from "next/server";
import { mutate } from "@/lib/db";
import { QuestionLockedError, applyQuestionImport } from "@/lib/questions-io";
import { guardRequest } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SIZE = 8 * 1024 * 1024;

/** 导入填好的题库模板：整体覆盖问题集基线（题干相同的已有题保留原身份与历史采集） */
export async function POST(req: Request) {
  // 上传为 multipart 表单：不要求 JSON，只做同源校验与体积上限（文件上限 8MB，留出表单开销）
  const bad = guardRequest(req, { requireJson: false, maxBodyBytes: 16 * 1024 * 1024 });
  if (bad) return bad;
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") {
      return NextResponse.json({ ok: false, error: "未收到上传文件" }, { status: 400 });
    }
    const f = file as File;
    if (!/\.(xlsx|xls)$/i.test(f.name || "")) {
      return NextResponse.json({ ok: false, error: "仅支持 .xlsx / .xls 格式，请使用「导出模板」得到的 Excel 文件" }, { status: 400 });
    }
    if (f.size > MAX_SIZE) {
      return NextResponse.json({ ok: false, error: "文件超过 8MB，请精简后再导入" }, { status: 400 });
    }
    const buffer = Buffer.from(await f.arrayBuffer());
    const summary = await mutate((db) => applyQuestionImport(db, buffer));
    return NextResponse.json({ ok: true, summary });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "导入失败";
    if (e instanceof QuestionLockedError) {
      return NextResponse.json({ ok: false, error: msg }, { status: 403 });
    }
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}
