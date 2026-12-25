import fs from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { UPLOAD_LIMITS, extOf, fmtBytes } from "@/lib/upload-limits";
import { guardRequest } from "@/lib/api-guard";
import type { UploadKind } from "@/lib/upload-limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DIR = path.join(process.cwd(), ".data", "uploads");

/** 上传产品图片 / 产品彩页，校验格式与大小后保存到 .data/uploads */
export async function POST(req: Request) {
  // 上传为 multipart 表单：不要求 JSON，只做同源校验与体积上限（视频最大 200MB，留出表单开销）
  const bad = guardRequest(req, { requireJson: false, maxBodyBytes: 220 * 1024 * 1024 });
  if (bad) return bad;
  try {
    const form = await req.formData();
    const file = form.get("file");
    const kindRaw = String(form.get("kind") ?? "image");
    const kind: UploadKind = kindRaw === "brochure" || kindRaw === "video" ? kindRaw : "image";
    const category = String(form.get("category") ?? "").trim().slice(0, 80);
    const lim = UPLOAD_LIMITS[kind];

    if (!file || typeof file === "string") {
      return NextResponse.json({ ok: false, error: "未收到上传文件" }, { status: 400 });
    }
    const f = file as File;
    const name = (f.name || "未命名文件").trim();
    const ext = extOf(name);
    if (!ext || !lim.accept.includes(ext)) {
      return NextResponse.json(
        {
          ok: false,
          error: `${lim.label}仅支持 ${lim.accept.join(" / ")} 格式，当前文件「${name}」不符合要求`,
        },
        { status: 400 }
      );
    }
    if (f.size <= 0) {
      return NextResponse.json({ ok: false, error: `「${name}」是空文件，无法上传` }, { status: 400 });
    }
    if (f.size > lim.maxBytes) {
      return NextResponse.json(
        {
          ok: false,
          error: `「${name}」大小 ${fmtBytes(f.size)}，超过${lim.label}上限 ${lim.maxLabel}，请压缩后再上传`,
        },
        { status: 400 }
      );
    }

    const buf = Buffer.from(await f.arrayBuffer());
    await fs.mkdir(DIR, { recursive: true });
    const stored = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}${ext}`;
    await fs.writeFile(path.join(DIR, stored), buf);

    return NextResponse.json({
      ok: true,
      asset: {
        id: `as_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        name,
        url: `/api/files/${stored}`,
        size: f.size,
        mime: f.type || undefined,
        kind,
        category,
        uploadedAt: new Date().toISOString(),
      },
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "上传失败" }, { status: 500 });
  }
}
