/** 知识库上传限制（前后端共用，勿引入 node 模块） */

export type UploadKind = "image" | "brochure" | "video";

export const UPLOAD_LIMITS: Record<
  UploadKind,
  { maxBytes: number; maxLabel: string; accept: string[]; label: string }
> = {
  image: {
    maxBytes: 5 * 1024 * 1024,
    maxLabel: "5 MB",
    accept: [".jpg", ".jpeg", ".png", ".webp", ".gif"],
    label: "产品图片",
  },
  brochure: {
    maxBytes: 20 * 1024 * 1024,
    maxLabel: "20 MB",
    accept: [".pdf", ".doc", ".docx", ".ppt", ".pptx", ".zip"],
    label: "产品彩页 / 资料",
  },
  video: {
    maxBytes: 200 * 1024 * 1024,
    maxLabel: "200 MB",
    accept: [".mp4", ".webm", ".mov", ".ogg"],
    label: "视频",
  },
};

export function fmtBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function extOf(name: string): string {
  const m = /\.([A-Za-z0-9]+)$/.exec(name.trim());
  return m ? `.${m[1].toLowerCase()}` : "";
}
