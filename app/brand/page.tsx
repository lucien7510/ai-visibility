"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import { useData } from "@/components/DataProvider";
import { Card, Chip, PageHeader, Progress, Ring, SectionCard, Td } from "@/components/ui";
import {
  FACT_GROUPS,
  SOCIAL_PLATFORMS,
  type FactRow,
  blankProduct,
  brandSectionErrors,
  certState,
  honorProductIds,
  isFilled,
  linkedForProduct,
  newContact,
  newCustomerCase,
  newHonor,
  newPatent,
  newSocialAccount,
  normalizeBrand,
  patentProductIds,
  splitList,
} from "@/lib/kb";
import { UPLOAD_LIMITS, extOf, fmtBytes } from "@/lib/upload-limits";
import type { UploadKind } from "@/lib/upload-limits";
import { fmtCST } from "@/lib/view";
import type {
  Brand,
  BrandAsset,
  ContactItem,
  CustomerCase,
  HonorItem,
  MediaKind,
  PatentItem,
  Product,
  ProductAsset,
  SocialAccount,
  SpecRow,
} from "@/lib/types";

type Tab = "profile" | "products" | "facts";

type EditState =
  | { kind: "base"; brand: Brand; contacts: ContactItem[] }
  | { kind: "extended"; brand: Brand }
  | { kind: "product"; draft: Product; isNew: boolean };

type ModalState =
  | { mode: "view"; view: "base" | "extended" }
  | { mode: "view"; view: "product"; productId: string }
  | { mode: "edit"; edit: EditState };

interface Notice {
  tone: "ok" | "err" | "warn";
  text: string;
  lines?: string[];
}

const noticeStyle: Record<Notice["tone"], string> = {
  ok: "border-[#BFE8D6] bg-[#F0FAF5] text-[#0B6B4A]",
  err: "border-[#F5C2BE] bg-[#FDF3F2] text-[#9B2C24]",
  warn: "border-[#F3D9AE] bg-[#FFF8EC] text-[#8A5600]",
};

const CONTACT_SUGGESTIONS = [
  "销售电话",
  "售后电话",
  "客服热线",
  "商务合作",
  "电子邮箱",
  "微信公众号",
  "公司地址",
  "传真",
];

const PATENT_TYPES = ["发明专利", "实用新型", "外观设计", "软件著作权", "商标", "其他"];

const isPhone = (v: string) => /^[0-9+\-\s()]{6,20}$/.test(v.trim());

const CLAMP2 = "overflow-hidden [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical]";

// ───────────────────────── 小组件 ─────────────────────────

function Field({
  id,
  label,
  required,
  hint,
  className = "",
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div id={id} className={className}>
      <label className="inp-lbl">
        {label}
        {required ? <span className="text-rise ml-0.5">*</span> : null}
      </label>
      {children}
      {hint ? <div className="text-[10px] text-[#94A3B8] mt-1 leading-snug">{hint}</div> : null}
    </div>
  );
}

function Info({
  label,
  value,
  wide,
  multiline,
  children,
}: {
  label: string;
  value?: string;
  wide?: boolean;
  multiline?: boolean;
  children?: ReactNode;
}) {
  const filled = isFilled(value);
  return (
    <div className={wide ? "col-span-2 min-w-0" : "min-w-0"}>
      <div className="text-[11px] text-sub">{label}</div>
      {children ? (
        <div className="mt-1">{children}</div>
      ) : (
        <div
          className={`text-[13px] mt-1 leading-relaxed break-words ${
            filled ? "text-ink" : "text-[#B0B8C4]"
          } ${multiline ? "whitespace-pre-line" : ""}`}
        >
          {filled ? value : "待填写"}
        </div>
      )}
    </div>
  );
}

function EmptyHint({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-[12px] text-sub">{children}</div>
  );
}

function NoticeBanner({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  return (
    <div className={`mb-3 rounded-xl border px-4 py-3 text-[12px] leading-relaxed ${noticeStyle[notice.tone]}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="font-medium">{notice.text}</div>
          {notice.lines?.length ? (
            <ul className="mt-1.5 space-y-1 max-h-48 overflow-y-auto pr-1">
              {notice.lines.map((l, i) => (
                <li key={i} className="whitespace-pre-wrap break-words">
                  {l}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <button onClick={onClose} className="text-[12px] opacity-70 hover:opacity-100 shrink-0">
          关闭
        </button>
      </div>
    </div>
  );
}

/** 非受控的「多个值」输入：显示用逗号连接，输入过程中不回写显示，变更时同步成数组 */
function ListInput({
  value,
  onChange,
  placeholder,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
}) {
  return (
    <input
      className="inp"
      defaultValue={value.join(", ")}
      placeholder={placeholder}
      onChange={(e) => onChange(splitList(e.target.value))}
    />
  );
}

/** 标签编辑器：标签可点删除、手动添加；传入 onAi 时额外提供「AI 一键拓展」 */
function KeywordEditor({
  value,
  onChange,
  onAi,
  aiBusy,
  placeholder = "输入关键词，回车或点「添加」；多个用逗号分隔",
  emptyText = "暂无关键词，可手动添加或 AI 一键拓展",
  hint = "AI 会结合品牌档案与产品信息生成品类词、技术词、场景词并去重；点击标签上的 × 可删除，保存后生效。",
}: {
  value: string[];
  onChange: (v: string[]) => void;
  onAi?: () => void;
  aiBusy?: boolean;
  placeholder?: string;
  emptyText?: string;
  hint?: string;
}) {
  const [input, setInput] = useState("");

  const add = () => {
    const parts = splitList(input);
    if (!parts.length) return;
    const next = [...value];
    for (const p of parts) {
      if (!next.some((x) => x.toLowerCase() === p.toLowerCase())) next.push(p);
    }
    onChange(next);
    setInput("");
  };

  return (
    <div>
      <div className="flex flex-wrap gap-1.5 items-center min-h-[28px]">
        {value.length ? (
          value.map((k) => (
            <span key={k} className="chip bg-brand-soft text-brand pr-1">
              {k}
              <button
                type="button"
                title="删除该项"
                onClick={() => onChange(value.filter((x) => x !== k))}
                className="ml-0.5 w-3.5 h-3.5 inline-flex items-center justify-center rounded hover:bg-brand hover:text-white leading-none"
              >
                ×
              </button>
            </span>
          ))
        ) : (
          <span className="text-[12px] text-[#B0B8C4]">{emptyText}</span>
        )}
      </div>
      <div className="flex items-center gap-2 mt-2">
        <input
          className="inp h-8 text-[12px] flex-1"
          value={input}
          placeholder={placeholder}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" onClick={add} className="btn-ghost h-8 text-[12px]">
          添加
        </button>
        {onAi ? (
          <button type="button" onClick={onAi} disabled={aiBusy} className="btn-primary h-8 text-[12px] disabled:opacity-60">
            {aiBusy ? "AI 拓展中…" : "AI 一键拓展"}
          </button>
        ) : null}
      </div>
      {hint ? <div className="text-[10px] text-[#94A3B8] mt-1 leading-snug">{hint}</div> : null}
    </div>
  );
}

/** 产品图片 / 彩页上传 */
function AssetUpload({
  kind,
  assets,
  onChange,
}: {
  kind: UploadKind;
  assets: ProductAsset[];
  onChange: (list: ProductAsset[]) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lim = UPLOAD_LIMITS[kind];

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    setErr(null);
    const valid: File[] = [];
    for (const f of files) {
      const ext = extOf(f.name);
      if (!lim.accept.includes(ext)) {
        setErr(`「${f.name}」格式不支持，仅支持 ${lim.accept.join(" / ")}`);
        continue;
      }
      if (f.size <= 0) {
        setErr(`「${f.name}」是空文件`);
        continue;
      }
      if (f.size > lim.maxBytes) {
        setErr(`「${f.name}」大小 ${fmtBytes(f.size)}，超过${lim.label}上限 ${lim.maxLabel}，已跳过`);
        continue;
      }
      valid.push(f);
    }
    if (!valid.length) return;
    setBusy(true);
    const next = [...assets];
    try {
      for (const f of valid) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("kind", kind);
        const res = await fetch("/api/kb/upload", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setErr(data?.error ?? `「${f.name}」上传失败`);
          continue;
        }
        next.push(data.asset);
        onChange([...next]);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {assets.length ? (
        kind === "image" ? (
          <div className="grid grid-cols-4 gap-2 mb-2">
            {assets.map((a) => (
              <div key={a.id} className="relative group rounded-lg border border-line overflow-hidden bg-canvas">
                <a href={a.url} target="_blank" rel="noreferrer" title={`${a.name}（${fmtBytes(a.size)}）`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.url} alt={a.name} className="w-full h-16 object-cover" />
                </a>
                <button
                  type="button"
                  onClick={() => onChange(assets.filter((x) => x.id !== a.id))}
                  title="移除"
                  className="absolute top-1 right-1 w-5 h-5 rounded bg-black/55 text-white text-[11px] leading-none hover:bg-rise"
                >
                  ×
                </button>
                <div className="px-1.5 py-1 text-[10px] text-sub truncate">{a.name}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-1.5 mb-2">
            {assets.map((a) => (
              <div key={a.id} className="flex items-center gap-2 rounded-lg border border-line bg-[#FCFDFE] px-2.5 py-1.5 text-[12px]">
                <a href={a.url} target="_blank" rel="noreferrer" className="text-brand hover:underline truncate flex-1">
                  {a.name}
                </a>
                <span className="text-[11px] text-sub shrink-0">{fmtBytes(a.size)}</span>
                <button
                  type="button"
                  onClick={() => onChange(assets.filter((x) => x.id !== a.id))}
                  className="text-[11px] text-rise hover:underline shrink-0"
                >
                  移除
                </button>
              </div>
            ))}
          </div>
        )
      ) : null}
      <input ref={ref} type="file" accept={lim.accept.join(",")} multiple className="hidden" onChange={onPick} />
      <button
        type="button"
        onClick={() => ref.current?.click()}
        disabled={busy}
        className="btn-ghost h-8 text-[12px] disabled:opacity-60"
      >
        {busy ? "上传中…" : `+ 上传${kind === "image" ? "图片" : "彩页"}`}
      </button>
      <span className="ml-2 text-[10px] text-[#94A3B8]">
        {lim.accept.join(" / ")}，单个 ≤ {lim.maxLabel}
      </span>
      {err ? <div className="text-[11px] text-rise mt-1.5 leading-snug">{err}</div> : null}
    </div>
  );
}

const MEDIA_LABELS: Record<MediaKind, string> = { image: "图片", brochure: "画册 / 资料", video: "视频" };
const MEDIA_KINDS: MediaKind[] = ["image", "brochure", "video"];
const MEDIA_CATEGORY_HINT: Record<MediaKind, string> = {
  image: "产品图 / 资质证书",
  brochure: "产品彩页 / 资质证书",
  video: "宣传视频 / 操作演示",
};

/**
 * 品牌宣传资料：图片 / 画册 / 视频，支持自定义分类。
 * 按类型分页展示（选图片只看图片、选视频只看视频），下方展示区固定高度、框内滚动。
 * 每次增改删后立即 POST 保存 brand.assets（整表提交），不依赖基础信息弹窗。
 */
function BrandMediaPanel({ assets, onSaved }: { assets: BrandAsset[]; onSaved: (next: BrandAsset[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<MediaKind>(() => MEDIA_KINDS.find((k) => assets.some((a) => a.kind === k)) ?? "image");
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lim = UPLOAD_LIMITS[kind];
  const items = assets.filter((a) => a.kind === kind);

  /** 提交整份 assets 到后端 */
  const persist = async (next: BrandAsset[]) => {
    setSaving(true);
    setErr(null);
    try {
      const res = await fetch("/api/kb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brand: { assets: next } }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? "保存失败");
      onSaved(next);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    setErr(null);
    const pickedKind = kind;
    const pickedLabel = MEDIA_LABELS[pickedKind];
    const valid: File[] = [];
    for (const f of files) {
      if (!lim.accept.includes(extOf(f.name))) {
        setErr(`「${f.name}」格式不支持，仅支持 ${lim.accept.join(" / ")}`);
        continue;
      }
      if (f.size <= 0) {
        setErr(`「${f.name}」是空文件`);
        continue;
      }
      if (f.size > lim.maxBytes) {
        setErr(`「${f.name}」大小 ${fmtBytes(f.size)}，超过 ${lim.maxLabel}，已跳过`);
        continue;
      }
      valid.push(f);
    }
    if (!valid.length) return;
    setBusy(true);
    const next = [...assets];
    try {
      for (const f of valid) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("kind", pickedKind);
        fd.append("category", category.trim());
        const res = await fetch("/api/kb/upload", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok || !data?.ok) {
          setErr(data?.error ?? `「${f.name}」上传失败`);
          continue;
        }
        next.push(data.asset as BrandAsset);
      }
      await persist(next);
    } catch (e) {
      setErr(e instanceof Error ? e.message : `${pickedLabel}上传失败`);
    } finally {
      setBusy(false);
    }
  };

  const updateAsset = (id: string, patch: Partial<BrandAsset>) => persist(assets.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const removeAsset = (id: string) => persist(assets.filter((a) => a.id !== id));

  return (
    <div>
      {/* 类型分页：选哪个类型，上传入口与下方列表都只针对该类型 */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex rounded-lg border border-line bg-[#F8FAFC] p-0.5" role="tablist" aria-label="宣传资料类型">
          {MEDIA_KINDS.map((k) => {
            const n = assets.filter((a) => a.kind === k).length;
            const active = k === kind;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setKind(k);
                  setErr(null);
                }}
                className={`h-7 px-2.5 rounded-md text-[12px] transition-colors ${
                  active ? "bg-white text-ink font-medium shadow-sm" : "text-sub hover:text-ink"
                }`}
              >
                {MEDIA_LABELS[k]}
                <span className="ml-1 text-[11px] text-[#94A3B8] font-num">{n}</span>
              </button>
            );
          })}
        </div>
        <span className="text-[10px] text-[#94A3B8]">
          {lim.accept.join(" / ")}，单个 ≤ {lim.maxLabel}
        </span>
      </div>

      <div className="flex items-center gap-2 mt-2">
        <input
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder={`分类（选填），如 ${MEDIA_CATEGORY_HINT[kind]}`}
          className="inp h-8 text-[12px] flex-1 min-w-[180px]"
        />
        <input ref={ref} type="file" accept={lim.accept.join(",")} multiple className="hidden" onChange={(e) => void onPick(e)} />
        <button
          type="button"
          onClick={() => ref.current?.click()}
          disabled={busy || saving}
          className="btn-primary h-8 text-[12px] shrink-0 disabled:opacity-60"
        >
          {busy ? "上传中…" : `+ 上传${MEDIA_LABELS[kind]}`}
        </button>
      </div>

      {/* 固定一行提示：保存状态 / 报错，避免信息出现时撑高整张卡片 */}
      <div className="h-5 mt-1 flex items-center min-w-0 text-[11px] leading-none">
        {err ? (
          <span className="text-rise truncate" title={err}>{err}</span>
        ) : saving ? (
          <span className="text-brand">保存中…</span>
        ) : (
          <span className="text-[#94A3B8]">分类在上传时写入，之后可在卡片底部修改；当前仅展示「{MEDIA_LABELS[kind]}」</span>
        )}
      </div>

      {/* 固定高度展示区：只展示当前类型的资料，数量超出时在框内滚动 */}
      <div className="h-[304px] overflow-y-auto scroll-thin rounded-xl border border-line bg-[#F8FAFC] p-2">
        {items.length ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
            {items.map((a) => {
              const ext = extOf(a.name).replace(".", "").toUpperCase() || MEDIA_LABELS[a.kind];
              return (
                <div key={a.id} className="rounded-lg border border-line bg-white p-1.5 flex flex-col min-w-0">
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noreferrer"
                    title={`打开 ${a.name}`}
                    className="relative block h-[76px] overflow-hidden rounded-md border border-line bg-white"
                  >
                    {a.kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={a.url} alt={a.name} className="w-full h-full object-contain" />
                    ) : a.kind === "video" ? (
                      <video src={a.url} muted preload="metadata" className="w-full h-full object-contain bg-black" />
                    ) : (
                      <span className="w-full h-full flex flex-col items-center justify-center gap-1 text-sub bg-[#F8FAFC]">
                        <span className="text-[18px] leading-none">📄</span>
                        <span className="text-[10px] font-num tracking-wide">{ext}</span>
                      </span>
                    )}
                    <span className="absolute top-1 left-1 rounded bg-[#0F172A]/65 px-1 py-0.5 text-[9px] leading-none text-white">{ext}</span>
                    <span className="absolute bottom-1 right-1 rounded bg-[#0F172A]/55 px-1 py-0.5 text-[9px] leading-none text-white font-num">{fmtBytes(a.size)}</span>
                  </a>
                  <div className="mt-1 text-[11px] text-ink truncate" title={a.name}>{a.name}</div>
                  <div className="flex items-center gap-1 mt-1">
                    <input
                      key={`${a.id}-${a.category ?? ""}`}
                      defaultValue={a.category ?? ""}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v !== (a.category ?? "")) void updateAsset(a.id, { category: v });
                      }}
                      placeholder="分类"
                      className="inp h-6 px-1.5 text-[10px] flex-1 min-w-0"
                    />
                    <button type="button" onClick={() => void removeAsset(a.id)} title="删除这个资料" className="text-[10px] text-rise hover:underline shrink-0">
                      删除
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center gap-1 text-center px-4">
            <div className="text-[12px] text-[#94A3B8]">还没有{MEDIA_LABELS[kind]}</div>
            <div className="text-[11px] text-[#B0B8C4]">填写分类后点「+ 上传{MEDIA_LABELS[kind]}」，只在「{MEDIA_LABELS[kind]}」页展示</div>
          </div>
        )}
      </div>
    </div>
  );
}

/** 弹窗容器：限定最大高度，内容区滚动，底部操作栏固定 */
function ModalShell({
  title,
  sub,
  onClose,
  children,
  footer,
  width = "max-w-[940px]",
}: {
  title: string;
  sub?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#0F172A]/35 px-3 sm:px-6 py-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`w-full ${width} rounded-2xl border border-line bg-white shadow-2xl flex flex-col max-h-[calc(100vh-40px)] my-auto`}>
        <div className="px-5 py-3.5 border-b border-line flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="text-[14px] font-medium text-ink truncate">{title}</div>
            {sub ? <div className="text-[11px] text-sub mt-0.5 leading-relaxed">{sub}</div> : null}
          </div>
          <button type="button" onClick={onClose} className="btn-ghost h-7 text-[12px] shrink-0">
            关闭
          </button>
        </div>
        <div className="flex-1 overflow-y-auto scroll-thin px-5 py-4">{children}</div>
        {footer ? (
          <div className="px-5 py-3 border-t border-line bg-[#FAFBFD] flex items-center justify-between gap-2 flex-wrap shrink-0 rounded-b-2xl">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** 读取品牌 logo 图片并压缩为 ≤256px 的 data URL（SVG 原样保留） */
function readLogoDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取文件失败"));
    reader.onload = () => {
      const raw = String(reader.result ?? "");
      if (file.type === "image/svg+xml") {
        resolve(raw);
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error("图片解析失败，请更换图片"));
      img.onload = () => {
        const max = 256;
        const scale = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || 1) * scale));
        const h = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(raw);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/png"));
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

// ───────────────────────── 页面 ─────────────────────────

export default function BrandPage() {
  const { state, refresh } = useData();
  const [tab, setTab] = useState<Tab>("profile");
  const [modal, setModal] = useState<ModalState | null>(null);
  const [dirty, setDirty] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [saving, setSaving] = useState<null | "base" | "extended" | "product" | "remove">(null);
  const [delConfirm, setDelConfirm] = useState(false);
  const [importing, setImporting] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [logoErr, setLogoErr] = useState<string | null>(null);
  const [targetAnchor, setTargetAnchor] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bootRef = useRef(false);
  const closeRef = useRef<() => void>(() => {});

  // 弹窗打开时锁定页面滚动，Esc 关闭（有未保存修改时先确认）
  useEffect(() => {
    if (!modal) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [modal]);

  // 事实校验跳转后：在弹窗内滚动到对应字段并高亮
  useEffect(() => {
    if (!targetAnchor || !modal) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetAnchor);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("fact-flash");
        window.setTimeout(() => el.classList.remove("fact-flash"), 2000);
      }
      setTargetAnchor(null);
    }, 160);
    return () => window.clearTimeout(timer);
  }, [targetAnchor, modal]);

  // URL 参数：?tab=products / ?edit=basic|biz|contacts|extended|products
  useEffect(() => {
    if (bootRef.current || !state) return;
    bootRef.current = true;
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tab");
    if (t === "profile" || t === "products" || t === "facts") setTab(t);
    const ed = sp.get("edit");
    if (!ed) return;
    if (ed === "products") {
      setTab("products");
      openEditProduct(blankProduct("product"), true);
    } else if (ed === "extended") {
      setTab("profile");
      openEditExtended();
    } else {
      setTab("profile");
      openEditBase();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  if (!state) return <div className="py-24 text-center text-[13px] text-sub">加载中…</div>;

  const b = state.brand;
  const products = state.products;
  const productById = new Map(products.map((p) => [p.id, p]));
  const linkableProducts = products.filter((p) => p.name.trim());

  // ── 弹窗开关 ──
  function openViewBase() {
    setNotice(null);
    setDirty(false);
    setModal({ mode: "view", view: "base" });
  }
  function openViewExtended() {
    setNotice(null);
    setDirty(false);
    setModal({ mode: "view", view: "extended" });
  }
  function openViewProduct(id: string) {
    setNotice(null);
    setDirty(false);
    setModal({ mode: "view", view: "product", productId: id });
  }
  function openEditBase(anchor?: string | null) {
    setNotice(null);
    setDirty(false);
    setDelConfirm(false);
    setLogoErr(null);
    setModal({
      mode: "edit",
      edit: { kind: "base", brand: structuredClone(state!.brand), contacts: structuredClone(state!.contacts) },
    });
    if (anchor) setTargetAnchor(anchor);
  }
  function openEditExtended(anchor?: string | null) {
    setNotice(null);
    setDirty(false);
    setModal({ mode: "edit", edit: { kind: "extended", brand: structuredClone(state!.brand) } });
    if (anchor) setTargetAnchor(anchor);
  }
  function openEditProduct(p: Product, isNew = false, anchor?: string | null) {
    setNotice(null);
    setDirty(false);
    setDelConfirm(false);
    setModal({ mode: "edit", edit: { kind: "product", draft: structuredClone(p), isNew } });
    if (anchor) setTargetAnchor(anchor);
  }
  function closeModal() {
    setModal(null);
    setDirty(false);
    setConfirmClose(false);
    setDelConfirm(false);
    setLogoErr(null);
    setAiBusy(false);
    setNotice(null);
  }
  function attemptCloseModal() {
    if (modal?.mode === "edit" && dirty) {
      setConfirmClose(true);
      return;
    }
    closeModal();
  }
  closeRef.current = attemptCloseModal;

  /** 事实校验表点击「修改」：打开对应编辑弹窗并定位到字段；不切换页签，保存 / 取消后继续查看当前事实校验页 */
  function jumpToFact(f: FactRow) {
    if (f.group === "产品与服务") {
      const m = /^fact-product-(.+)$/.exec(f.anchor ?? "");
      const prod = m ? productById.get(m[1]) : null;
      if (prod) {
        openEditProduct(prod, false, f.anchor ?? null);
      } else if (f.anchor === "fact-products") {
        // 汇总行（核心产品 / 服务）无单个产品可编辑：停留在当前页并提示
        setNotice({ tone: "warn", text: "该行为全部产品 / 服务的汇总；请到「产品与服务」页签点击对应产品「编辑」，或点击右上角添加产品 / 服务" });
      } else {
        setNotice({ tone: "warn", text: "未找到该行对应的产品 / 服务，可能已被删除" });
      }
      return;
    }
    if (f.group === "扩展信息") openEditExtended(f.anchor ?? null);
    else openEditBase(f.anchor ?? null);
  }

  // ── 草稿更新 ──
  const updateEdit = (fn: (e: EditState) => EditState) => {
    setDirty(true);
    setModal((m) => (m && m.mode === "edit" ? { ...m, edit: fn(m.edit) } : m));
  };
  const updBrand = (patch: Partial<Brand>) => {
    updateEdit((e) => (e.kind === "product" ? e : { ...e, brand: { ...e.brand, ...patch } }));
  };
  const updContacts = (fn: (list: ContactItem[]) => ContactItem[]) => {
    updateEdit((e) => (e.kind === "base" ? { ...e, contacts: fn(e.contacts) } : e));
  };
  const updProduct = (patch: Partial<Product>) => {
    updateEdit((e) => (e.kind === "product" ? { ...e, draft: { ...e.draft, ...patch } } : e));
  };
  const updSpec = (idx: number, patch: Partial<SpecRow>) => {
    updateEdit((e) =>
      e.kind === "product"
        ? {
            ...e,
            draft: { ...e.draft, specs: e.draft.specs.map((s, i) => (i === idx ? { ...s, ...patch } : s)) },
          }
        : e
    );
  };

  function updatePatent(id: string, patch: Partial<PatentItem>) {
    updateEdit((e) =>
      e.kind === "extended"
        ? { ...e, brand: { ...e.brand, patents: (e.brand.patents ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)) } }
        : e
    );
  }
  function updateHonor(id: string, patch: Partial<HonorItem>) {
    updateEdit((e) =>
      e.kind === "extended"
        ? { ...e, brand: { ...e.brand, honors: (e.brand.honors ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)) } }
        : e
    );
  }
  function togglePatentProduct(pt: PatentItem, pid: string) {
    const cur = patentProductIds(pt, products);
    const next = cur.includes(pid) ? cur.filter((x) => x !== pid) : [...cur, pid];
    updatePatent(pt.id, { productIds: next });
  }
  function toggleHonorProduct(h: HonorItem, pid: string) {
    const cur = honorProductIds(h, products);
    const next = cur.includes(pid) ? cur.filter((x) => x !== pid) : [...cur, pid];
    updateHonor(h.id, { productIds: next });
  }

  // ── 保存 / 删除 ──
  async function saveBaseEdit() {
    if (!modal || modal.mode !== "edit" || modal.edit.kind !== "base" || saving) return;
    const ed = modal.edit;
    const normalized = normalizeBrand(ed.brand);
    const errs = [...brandSectionErrors("basic", normalized), ...brandSectionErrors("biz", normalized)];
    if (errs.length) {
      setNotice({ tone: "err", text: "「基础信息」保存失败，请检查：", lines: errs.map((x) => `· ${x}`) });
      return;
    }
    setSaving("base");
    setNotice(null);
    try {
      const res = await fetch("/api/kb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brand: normalized, contacts: ed.contacts.map((c) => ({ ...c })) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setNotice({ tone: "err", text: "「基础信息」保存失败", lines: [data?.error ?? "请稍后重试"] });
        return;
      }
      await refresh();
      setModal(null);
      setDirty(false);
      setNotice({ tone: "ok", text: "「基础信息」已保存（含工商与地址、联系方式），知识完整度与 AI 事实校验表已同步更新" });
    } catch (e) {
      setNotice({ tone: "err", text: "「基础信息」保存失败", lines: [e instanceof Error ? e.message : String(e)] });
    } finally {
      setSaving(null);
    }
  }

  async function saveExtendedEdit() {
    if (!modal || modal.mode !== "edit" || modal.edit.kind !== "extended" || saving) return;
    const normalized = normalizeBrand(modal.edit.brand);
    const errs = brandSectionErrors("extended", normalized);
    if (errs.length) {
      setNotice({ tone: "err", text: "「扩展信息」保存失败，请检查：", lines: errs.map((x) => `· ${x}`) });
      return;
    }
    setSaving("extended");
    setNotice(null);
    try {
      const res = await fetch("/api/kb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brand: normalized }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setNotice({ tone: "err", text: "「扩展信息」保存失败", lines: [data?.error ?? "请稍后重试"] });
        return;
      }
      await refresh();
      setModal(null);
      setDirty(false);
      setNotice({ tone: "ok", text: "「扩展信息」已保存，知识产权与荣誉资质已同步关联到对应产品 / 服务" });
    } catch (e) {
      setNotice({ tone: "err", text: "「扩展信息」保存失败", lines: [e instanceof Error ? e.message : String(e)] });
    } finally {
      setSaving(null);
    }
  }

  async function saveProductEdit() {
    if (!modal || modal.mode !== "edit" || modal.edit.kind !== "product" || saving) return;
    const ed = modal.edit;
    const name = ed.draft.name.trim();
    if (!name) {
      setNotice({ tone: "err", text: "「产品与服务」保存失败", lines: ["· 名称为空，请填写产品或服务名称"] });
      return;
    }
    setSaving("product");
    setNotice(null);
    try {
      const res = await fetch("/api/kb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product: ed.draft }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setNotice({ tone: "err", text: "「产品与服务」保存失败", lines: [data?.error ?? "请稍后重试"] });
        return;
      }
      await refresh();
      setModal(null);
      setDirty(false);
      setNotice({
        tone: "ok",
        text: `「${name}」${ed.isNew ? "已添加" : "已保存"}，知识完整度与 AI 事实校验表已同步更新`,
      });
    } catch (e) {
      setNotice({ tone: "err", text: "「产品与服务」保存失败", lines: [e instanceof Error ? e.message : String(e)] });
    } finally {
      setSaving(null);
    }
  }

  async function removeCurrentProduct() {
    if (!modal || modal.mode !== "edit" || modal.edit.kind !== "product" || modal.edit.isNew || saving) return;
    const name = modal.edit.draft.name.trim() || "产品/服务";
    setSaving("remove");
    setNotice(null);
    try {
      const res = await fetch("/api/kb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ removeProductId: modal.edit.draft.id }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setNotice({ tone: "err", text: "删除失败", lines: [data?.error ?? "请稍后重试"] });
        return;
      }
      await refresh();
      setModal(null);
      setDirty(false);
      setDelConfirm(false);
      setNotice({ tone: "ok", text: `已删除「${name}」，知识完整度与 AI 事实校验表已同步更新` });
    } catch (e) {
      setNotice({ tone: "err", text: "删除失败", lines: [e instanceof Error ? e.message : String(e)] });
    } finally {
      setSaving(null);
    }
  }

  // ── Logo / 关键词 AI / 模板导入 ──
  const onPickLogo = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setLogoErr(null);
    const okTypes = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
    if (!okTypes.includes(f.type)) {
      setLogoErr("仅支持 PNG / JPG / WebP / SVG 图片");
      return;
    }
    if (f.size > 2 * 1024 * 1024) {
      setLogoErr("图片不能超过 2MB");
      return;
    }
    try {
      const dataUrl = await readLogoDataUrl(f);
      if (dataUrl.length > 600_000) {
        setLogoErr("图片处理后仍然过大，请换一张更简洁的 logo 图片");
        return;
      }
      updBrand({ logo: dataUrl });
    } catch (err) {
      setLogoErr(err instanceof Error ? err.message : "读取图片失败");
    }
  };

  async function expandKeywords() {
    if (!modal || modal.mode !== "edit" || modal.edit.kind !== "extended" || aiBusy) return;
    setAiBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/kb/keywords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ existing: modal.edit.brand.keywords ?? [] }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setNotice({ tone: "err", text: "AI 拓展关键词失败", lines: [data?.error ?? "请稍后重试"] });
        return;
      }
      const merged = [...(modal.edit.brand.keywords ?? [])];
      const added: string[] = [];
      for (const k of data.keywords as string[]) {
        if (!merged.some((x) => x.toLowerCase() === k.toLowerCase())) {
          merged.push(k);
          added.push(k);
        }
      }
      updBrand({ keywords: merged });
      setNotice({
        tone: "ok",
        text: `AI 已拓展 ${added.length} 个关键词，已加入列表（尚未保存，点击「保存」生效）`,
        lines: added.length ? [`新增：${added.join("、")}`] : undefined,
      });
    } catch (e) {
      setNotice({ tone: "err", text: "AI 拓展关键词失败", lines: [e instanceof Error ? e.message : String(e)] });
    } finally {
      setAiBusy(false);
    }
  }

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/kb/import", { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setNotice({ tone: "err", text: "导入失败", lines: [data?.error ?? "请确认使用的是导出模板"] });
        return;
      }
      const s = data.summary;
      await refresh();
      const lines = [
        `已覆盖工作表：${s.sheets.join("、")}`,
        `品牌字段 ${s.brandFields} 项 · 联系方式 ${s.contacts} 条 · 产品/服务 ${s.products} 个 · 参数 ${s.specs} 项`,
        `客户案例 ${s.customers ?? 0} 条 · 知识产权 ${s.patents ?? 0} 项 · 荣誉资质 ${s.honors ?? 0} 项 · 官方社媒 ${s.social ?? 0} 条`,
      ];
      if (s.warnings?.length) {
        setNotice({
          tone: "warn",
          text: `导入完成：「${file.name}」有 ${s.warnings.length} 条提示，请核对`,
          lines: [...lines, ...s.warnings.map((w: string) => `· ${w}`)],
        });
      } else {
        setNotice({ tone: "ok", text: `导入完成：「${file.name}」`, lines });
      }
    } catch (err) {
      setNotice({ tone: "err", text: "导入失败", lines: [err instanceof Error ? err.message : String(err)] });
    } finally {
      setImporting(false);
    }
  };

  // ── 派生数据 ──
  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: "profile", label: "品牌档案" },
    { key: "products", label: "产品与服务", count: products.length },
    { key: "facts", label: "事实校验", count: state.brandFacts.length },
  ];
  const pendingRequired = state.brandFacts.filter((f) => f.required && f.status === "pending").length;
  const factsTotal = state.brandFacts.length;
  const factsFilled = state.brandFacts.filter((f) => isFilled(f.value)).length;
  const cases: CustomerCase[] = b.customers ?? [];
  const patents: PatentItem[] = b.patents ?? [];
  const honors: HonorItem[] = b.honors ?? [];
  const socials: SocialAccount[] = b.social ?? [];
  const caseProductOptions: string[] = Array.from(
    new Set(
      products
        .flatMap((p) => [p.name, ...(p.models ?? []), ...(p.aliases ?? [])])
        .map((s) => (s ?? "").trim())
        .filter(Boolean)
    )
  );

  // ── 弹窗标题 / 宽度 ──
  const viewProduct = modal?.mode === "view" && modal.view === "product" ? productById.get(modal.productId) ?? null : null;
  const modalTitle = () => {
    if (!modal) return "";
    if (modal.mode === "view") {
      if (modal.view === "base") return "查看 · 基础信息（公司档案 · 工商与地址 · 联系方式）";
      if (modal.view === "extended") return "查看 · 扩展信息";
      return `查看 · ${viewProduct?.name ?? "产品 / 服务"}`;
    }
    const e = modal.edit;
    if (e.kind === "base") return "编辑 · 基础信息（公司档案 · 工商与地址 · 联系方式）";
    if (e.kind === "extended") return "编辑 · 扩展信息";
    return e.isNew ? `新增${e.draft.kind === "service" ? "服务" : "产品"}` : `编辑 · ${e.draft.name.trim() || "产品 / 服务"}`;
  };
  const modalSub = () => {
    if (modal?.mode === "edit") {
      const e = modal.edit;
      if (e.kind === "base") return "基础信息、工商与地址、联系方式在同一弹窗内一起填写；带 * 为必填项；保存后同时生效";
      if (e.kind === "extended") return "客户案例、知识产权、荣誉资质、官方社媒与核心关键词；知识产权 / 荣誉可指定关联产品，未指定时按名称、别名、型号自动匹配";
      return "名称必填；一次只编辑一个产品 / 服务，保存只影响这一个产品；参数按「参数名 + 参数值」逐行录入";
    }
    return undefined;
  };
  const modalWidth = modal?.mode === "view" && modal.view === "product" ? "max-w-[880px]" : "max-w-[980px]";

  // ── 产品表单（新增 / 编辑弹窗内复用） ──
  const productForm = (p: Product) => (
    <div>
      <div className="grid grid-cols-12 gap-3 resp-stack-sm">
        <Field label="类型" className="col-span-2">
          <select className="inp" value={p.kind} onChange={(e) => updProduct({ kind: e.target.value as Product["kind"] })}>
            <option value="product">产品</option>
            <option value="service">服务</option>
          </select>
        </Field>
        <Field label="名称" required className="col-span-8">
          <input className="inp" value={p.name} placeholder="产品或服务名称" onChange={(e) => updProduct({ name: e.target.value })} />
        </Field>
        <Field label="状态" className="col-span-2">
          <select className="inp" value={p.status} onChange={(e) => updProduct({ status: e.target.value as Product["status"] })}>
            <option value="active">启用</option>
            <option value="draft">草稿</option>
          </select>
        </Field>
        <Field
          label="别名"
          className="col-span-12"
          hint="AI 或用户可能使用的其他叫法，多个用逗号分隔；用于 AI 回答中的产品识别、提及统计与关键词拓展"
        >
          <ListInput
            value={p.aliases ?? []}
            placeholder="如 产品简称, 系列名, 常见别称"
            onChange={(v) => updProduct({ aliases: v })}
          />
        </Field>
        <Field
          label="规格型号"
          className="col-span-12"
          hint="同一个产品可以有多种规格型号：输入后回车或点「添加」，可连续添加多个；点击标签上的 × 可删除，保存后生效"
        >
          <KeywordEditor
            value={p.models ?? []}
            onChange={(v) => updProduct({ models: v })}
            placeholder="如 型号A-001，多个型号逐个添加"
            emptyText="暂无规格型号，可手动添加多个"
            hint=""
          />
        </Field>
        <Field label="许可编号" className="col-span-6" hint="填写后自动标记为「编号已录」">
          <input
            className="inp"
            value={p.certNo ?? ""}
            placeholder="如 证书编号 / 许可编号"
            onChange={(e) => updProduct({ certNo: e.target.value })}
          />
        </Field>
        <Field label="一句话简介" className="col-span-12">
          <input
            className="inp"
            value={p.summary ?? ""}
            placeholder="一句话说清这个产品/服务是什么、解决什么问题"
            onChange={(e) => updProduct({ summary: e.target.value })}
          />
        </Field>
        <Field label="产品或服务详情" className="col-span-12" hint="适用场景、使用方法、服务内容、注意事项等，可多行">
          <textarea
            className="inp-area"
            rows={3}
            value={p.details ?? ""}
            placeholder="详细介绍"
            onChange={(e) => updProduct({ details: e.target.value })}
          />
        </Field>
        <Field label="核心卖点" className="col-span-12" hint="多个卖点用逗号或分号分隔">
          <ListInput
            value={p.highlights}
            placeholder="如 上手快, 稳定性高, 服务响应及时"
            onChange={(v) => updProduct({ highlights: v })}
          />
        </Field>
      </div>

      <div className="mt-4 pt-4 border-t border-line grid grid-cols-2 gap-4 resp-stack-sm">
        <div>
          <div className="text-[11px] text-sub mb-1.5">产品图片</div>
          <AssetUpload kind="image" assets={p.images ?? []} onChange={(list) => updProduct({ images: list })} />
        </div>
        <div>
          <div className="text-[11px] text-sub mb-1.5">产品彩页 / 资料</div>
          <AssetUpload kind="brochure" assets={p.brochures ?? []} onChange={(list) => updProduct({ brochures: list })} />
        </div>
      </div>

      <div className="mt-4 pt-4 border-t border-line">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] text-sub">参数明细（参数名 + 参数值）</span>
          <button
            type="button"
            onClick={() => updProduct({ specs: [...p.specs, { key: "", value: "" }] })}
            className="text-[12px] text-brand hover:underline"
          >
            + 添加参数
          </button>
        </div>
        {p.specs.length ? (
          <div className="space-y-2">
            {p.specs.map((sp, idx) => (
              <div key={idx} className="grid grid-cols-[1fr_1.6fr_auto] gap-2 items-center resp-stack-sm">
                <input
                  className="inp h-8 text-[12px]"
                  value={sp.key}
                  placeholder="参数名，如 响应时间"
                  onChange={(e) => updSpec(idx, { key: e.target.value })}
                />
                <input
                  className="inp h-8 text-[12px]"
                  value={sp.value}
                  placeholder="参数值，如 200 ms"
                  onChange={(e) => updSpec(idx, { value: e.target.value })}
                />
                <button
                  type="button"
                  onClick={() => updProduct({ specs: p.specs.filter((_, i) => i !== idx) })}
                  className="h-8 px-2 rounded-lg text-[12px] text-rise hover:bg-[#FDECEA]"
                >
                  删除
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-[12px] text-[#B0B8C4] border border-dashed border-line rounded-lg px-3 py-3 text-center">
            暂无参数，点击右上角「+ 添加参数」录入
          </div>
        )}
      </div>
    </div>
  );

  // ── 产品卡片上的关联知识产权 / 荣誉 ──
  const linkedBadges = (p: Product) => {
    const { patents: lp, honors: lh } = linkedForProduct(p, b, products);
    if (!lp.length && !lh.length) return null;
    return (
      <div className="flex items-center gap-1.5 flex-wrap mt-2 pt-2 border-t border-line">
        <span className="text-[10.5px] text-sub shrink-0">关联知识产权 / 荣誉</span>
        {lp.map((pt) => (
          <span
            key={pt.id}
            title={`${pt.name}${pt.no ? `（${pt.no}）` : ""}`}
            className="chip bg-[#F1ECFE] text-[#6D3FD6] max-w-[220px] truncate"
          >
            知产 · {pt.name}
          </span>
        ))}
        {lh.map((h) => (
          <span
            key={h.id}
            title={`${h.name}${h.no ? `（${h.no}）` : ""}`}
            className="chip bg-[#E7F7F0] text-[#0B7A55] max-w-[220px] truncate"
          >
            荣誉 · {h.name}
          </span>
        ))}
      </div>
    );
  };

  // ── 关联产品选择器（扩展信息编辑用） ──
  const linkPicker = (
    effective: string[],
    explicit: boolean,
    onToggle: (pid: string) => void,
    onReset: () => void
  ) => (
    <div className="flex items-center gap-1.5 flex-wrap mt-2">
      <span className="text-[10.5px] text-sub shrink-0">关联产品 / 服务{explicit ? "" : "（自动匹配）"}</span>
      {linkableProducts.length ? (
        linkableProducts.map((prod) => {
          const on = effective.includes(prod.id);
          return (
            <button
              key={prod.id}
              type="button"
              onClick={() => onToggle(prod.id)}
              title={on ? "点击取消关联" : "点击关联到该产品 / 服务"}
              className={`chip border transition-colors ${
                on ? "bg-brand-soft text-brand border-[#B9CBF5]" : "bg-white text-sub border-line hover:border-[#B9CBF5]"
              }`}
            >
              {on ? "✓ " : "+ "}
              {prod.name}
            </button>
          );
        })
      ) : (
        <span className="text-[10.5px] text-[#94A3B8]">暂无产品 / 服务，可先去「产品与服务」添加</span>
      )}
      {explicit ? (
        <button type="button" onClick={onReset} className="text-[10.5px] text-brand hover:underline ml-1">
          恢复自动匹配
        </button>
      ) : null}
      {linkableProducts.length && effective.length === 0 ? (
        <span className="text-[10.5px] text-[#94A3B8]">未匹配到产品，可手动点选</span>
      ) : null}
    </div>
  );

  // ── 弹窗身体 ──
  const renderModalBody = () => {
    if (!modal) return null;

    // ══ 查看：基础信息（合并） ══
    if (modal.mode === "view" && modal.view === "base") {
      return (
        <div className="space-y-5">
          <div>
            <div className="text-[12px] font-medium text-ink mb-2.5">基础信息</div>
            <div className="grid grid-cols-2 gap-x-8 gap-y-4 resp-stack-sm">
              <Info label="品牌 Logo" wide>
                {b.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={b.logo}
                    alt={`${b.shortName || "品牌"} Logo`}
                    className="w-14 h-14 rounded-lg border border-line bg-white object-contain p-1"
                  />
                ) : (
                  <span className="text-[13px] text-[#B0B8C4]">未上传</span>
                )}
              </Info>
              <Info label="公司全称" value={b.name} />
              <Info label="品牌简称" value={b.shortName} />
              <Info label="英文名称" value={b.enName} />
              <Info label="官网">
                {isFilled(b.site) ? (
                  <a
                    href={`https://${b.site.replace(/^https?:\/\//i, "")}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[13px] text-brand hover:underline break-all"
                  >
                    {b.site} ↗
                  </a>
                ) : (
                  <span className="text-[13px] text-[#B0B8C4]">待填写</span>
                )}
              </Info>
              <Info label="成立时间" value={b.founded} />
              <Info label="所属行业" value={b.industry} />
              <Info label="所在地区" value={b.region} />
              <Info label="品牌别名" wide>
                <div className="flex flex-wrap gap-1.5">
                  {(b.aliases ?? []).length ? (
                    b.aliases.map((a) => (
                      <span key={a} className="chip bg-canvas text-[#475569] border border-line">
                        {a}
                      </span>
                    ))
                  ) : (
                    <span className="text-[13px] text-[#B0B8C4]">待填写</span>
                  )}
                </div>
              </Info>
              <Info label="一句话介绍" value={b.intro} wide multiline />
              <Info label="品牌详细介绍" value={b.description} wide multiline />
            </div>
          </div>

          <div className="pt-4 border-t border-line">
            <div className="text-[12px] font-medium text-ink mb-2.5">工商与地址</div>
            <div className="grid grid-cols-2 gap-x-8 gap-y-4 resp-stack-sm">
              <Info label="统一社会信用代码" value={b.creditCode} />
              <Info label="法定代表人" value={b.legalRep} />
              <Info label="注册资本" value={b.regCapital} />
              <Info label="企业类型" value={b.companyType} />
              <Info label="注册地址" value={b.regAddress} wide multiline />
              <Info label="通讯地址" value={b.mailAddress} wide multiline />
              <Info label="邮政编码" value={b.postalCode} />
              <Info label="经营范围" value={b.bizScope} wide multiline />
            </div>
          </div>

          <div className="pt-4 border-t border-line">
            <div className="text-[12px] font-medium text-ink mb-2.5">联系方式</div>
            {state.contacts.length ? (
              <div className="grid grid-cols-2 gap-3 resp-stack-sm">
                {state.contacts.map((c) => (
                  <div key={c.id} className="flex items-start justify-between gap-3 rounded-lg border border-line bg-[#FCFDFE] px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[11px] text-sub">{c.label || "未命名"}</div>
                      <div className={`text-[14px] font-medium mt-0.5 break-all ${isFilled(c.value) ? "text-ink" : "text-[#B0B8C4]"}`}>
                        {isFilled(c.value) ? c.value : "待填写"}
                      </div>
                      {c.note ? <div className="text-[11px] text-sub mt-0.5">{c.note}</div> : null}
                    </div>
                    {isPhone(c.value) ? (
                      <a href={`tel:${c.value.replace(/[^0-9+]/g, "")}`} className="chip bg-brand-soft text-brand shrink-0">
                        拨号
                      </a>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyHint>还没有联系方式</EmptyHint>
            )}
          </div>
        </div>
      );
    }

    // ══ 查看：扩展信息 ══
    if (modal.mode === "view" && modal.view === "extended") {
      const linkedNames = (ids: string[]) => ids.map((id) => productById.get(id)?.name).filter(Boolean) as string[];
      return (
        <div className="space-y-5">
          <div>
            <div className="text-[12px] font-medium text-ink mb-2">主要客户 / 案例</div>
            {cases.length ? (
              <div className="space-y-1.5">
                {cases.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 flex-wrap">
                    <span className="text-[13px] text-ink">{isFilled(c.customer) ? c.customer : "待填写客户"}</span>
                    {isFilled(c.product) ? (
                      <span className="chip bg-brand-soft text-brand">{c.product}</span>
                    ) : (
                      <span className="chip bg-[#FEF4E6] text-[#B76E00]">产品类型待填写</span>
                    )}
                    {c.note ? <span className="text-[11px] text-sub">{c.note}</span> : null}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[13px] text-[#B0B8C4]">待填写</div>
            )}
          </div>

          <div className="pt-4 border-t border-line">
            <div className="text-[12px] font-medium text-ink mb-2">专利 / 知识产权</div>
            {patents.length ? (
              <div className="space-y-2">
                {patents.map((p) => {
                  const names = linkedNames(patentProductIds(p, products));
                  return (
                    <div key={p.id} className="flex items-center gap-2 flex-wrap">
                      <span className="text-[13px] text-ink">{isFilled(p.name) ? p.name : "待填写名称"}</span>
                      {p.type ? <span className="chip bg-[#F1ECFE] text-[#6D3FD6]">{p.type}</span> : null}
                      {isFilled(p.no) ? (
                        <span className="font-num text-[12px] text-sub">{p.no}</span>
                      ) : (
                        <span className="chip bg-[#FEF4E6] text-[#B76E00]">证号待填写</span>
                      )}
                      {p.note ? <span className="text-[11px] text-sub">{p.note}</span> : null}
                      {names.length ? <span className="text-[11px] text-sub">关联：{names.join("、")}</span> : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-[13px] text-[#B0B8C4]">待填写</div>
            )}
          </div>

          <div className="pt-4 border-t border-line">
            <div className="text-[12px] font-medium text-ink mb-2">荣誉资质</div>
            {honors.length ? (
              <div className="space-y-2">
                {honors.map((h) => {
                  const st = certState({ validUntil: h.validUntil });
                  const names = linkedNames(honorProductIds(h, products));
                  return (
                    <div key={h.id} className="flex items-center gap-2 flex-wrap">
                      <span className="text-[13px] text-ink">{h.name}</span>
                      {isFilled(h.no) ? (
                        <span className="font-num text-[12px] text-sub">证书号 {h.no}</span>
                      ) : (
                        <span className="text-[11px] text-[#B0B8C4]">证书号待填写</span>
                      )}
                      {h.issuer ? <span className="text-[11px] text-sub">{h.issuer}</span> : null}
                      {h.name ? <Chip tone={st.tone}>{st.label}</Chip> : null}
                      {h.note ? <span className="text-[11px] text-sub">{h.note}</span> : null}
                      {names.length ? <span className="text-[11px] text-sub">关联：{names.join("、")}</span> : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-[13px] text-[#B0B8C4]">待填写</div>
            )}
          </div>

          <div className="pt-4 border-t border-line grid grid-cols-2 gap-x-8 gap-y-4 resp-stack-sm">
            <Info label="员工规模" value={b.employees} />
            <Info label="上市/融资" value={b.stockCode} />
            <div className="col-span-2 min-w-0">
              <div className="text-[11px] text-sub">官方社媒</div>
              {socials.length ? (
                <div className="mt-1.5 space-y-1.5">
                  {socials.map((sc) => (
                    <div key={sc.id} className="flex items-center gap-2 flex-wrap">
                      {isFilled(sc.platform) ? (
                        <span className="chip bg-brand-soft text-brand">{sc.platform}</span>
                      ) : (
                        <span className="chip bg-[#FEF4E6] text-[#B76E00]">平台待选择</span>
                      )}
                      <span className={`text-[13px] ${isFilled(sc.account) ? "text-ink" : "text-[#B0B8C4]"}`}>
                        {isFilled(sc.account) ? sc.account : "账号名待填写"}
                      </span>
                      {isFilled(sc.url) ? (
                        <a
                          href={/^https?:\/\//i.test(sc.url) ? sc.url : `https://${sc.url}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[12px] text-brand hover:underline break-all"
                        >
                          {sc.url} ↗
                        </a>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[13px] mt-1 text-[#B0B8C4]">待填写</div>
              )}
            </div>
            <div className="col-span-2 min-w-0">
              <div className="text-[11px] text-sub">核心关键词</div>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {(b.keywords ?? []).length ? (
                  b.keywords!.map((k) => (
                    <span key={k} className="chip bg-brand-soft text-brand">
                      {k}
                    </span>
                  ))
                ) : (
                  <span className="text-[13px] text-[#B0B8C4]">待填写</span>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // ══ 查看：产品 / 服务 ══
    if (modal.mode === "view" && modal.view === "product") {
      if (!viewProduct) return <EmptyHint>未找到该产品 / 服务</EmptyHint>;
      const p = viewProduct;
      const { patents: lp, honors: lh } = linkedForProduct(p, b, products);
      return (
        <div className="space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            <Chip tone={p.kind === "service" ? "purple" : "blue"}>{p.kind === "service" ? "服务" : "产品"}</Chip>
            <span className="text-[15px] font-medium text-ink">{p.name}</span>
            <Chip tone={p.status === "active" ? "green" : "gray"}>{p.status === "active" ? "启用" : "草稿"}</Chip>
            {p.certStatus === "confirmed" ? <Chip tone="green">编号已录</Chip> : <Chip tone="amber">编号待补</Chip>}
            {isFilled(p.certNo) ? (
              <span className="text-[11px] text-sub">
                许可编号：<span className="font-num text-ink">{p.certNo}</span>
              </span>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-3 resp-stack-sm">
            <Info label="规格型号" wide>
              <div className="flex flex-wrap gap-1.5">
                {(p.models ?? []).length ? (
                  (p.models ?? []).map((m) => (
                    <span key={m} className="chip bg-canvas text-[#475569] border border-line font-num">
                      {m}
                    </span>
                  ))
                ) : (
                  <span className="text-[13px] text-[#B0B8C4]">待填写</span>
                )}
              </div>
            </Info>
            <Info label="别名" wide>
              <div className="flex flex-wrap gap-1.5">
                {(p.aliases ?? []).length ? (
                  (p.aliases ?? []).map((a) => (
                    <span key={a} className="chip bg-brand-soft text-brand">
                      {a}
                    </span>
                  ))
                ) : (
                  <span className="text-[13px] text-[#B0B8C4]">待填写</span>
                )}
              </div>
            </Info>
            <Info label="一句话简介" value={p.summary} wide />
            <Info label="产品 / 服务详情" value={p.details} wide multiline />
            <Info label="核心卖点" wide>
              <div className="flex flex-wrap gap-1.5">
                {p.highlights.length ? (
                  p.highlights.map((h) => (
                    <span key={h} className="chip bg-canvas text-[#5A6675]">
                      {h}
                    </span>
                  ))
                ) : (
                  <span className="text-[13px] text-[#B0B8C4]">待填写</span>
                )}
              </div>
            </Info>
          </div>

          <div className="pt-3.5 border-t border-line">
            <div className="text-[12px] font-medium text-ink mb-2">关联知识产权与荣誉</div>
            {lp.length || lh.length ? (
              <div className="space-y-2">
                {lp.map((pt) => (
                  <div key={pt.id} className="flex items-center gap-2 flex-wrap text-[12.5px]">
                    <span className="chip bg-[#F1ECFE] text-[#6D3FD6]">知识产权</span>
                    <span className="text-ink">{pt.name}</span>
                    {pt.type ? <span className="text-[11px] text-sub">{pt.type}</span> : null}
                    {isFilled(pt.no) ? <span className="font-num text-[11px] text-sub">{pt.no}</span> : null}
                  </div>
                ))}
                {lh.map((h) => {
                  const st = certState({ validUntil: h.validUntil });
                  return (
                    <div key={h.id} className="flex items-center gap-2 flex-wrap text-[12.5px]">
                      <span className="chip bg-[#E7F7F0] text-[#0B7A55]">荣誉资质</span>
                      <span className="text-ink">{h.name}</span>
                      {isFilled(h.no) ? <span className="font-num text-[11px] text-sub">证书号 {h.no}</span> : null}
                      {h.issuer ? <span className="text-[11px] text-sub">{h.issuer}</span> : null}
                      {h.name ? <Chip tone={st.tone}>{st.label}</Chip> : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-[12px] text-sub leading-relaxed">
                暂无关联的知识产权或荣誉。到「品牌档案 → 扩展信息」填写知识产权 / 荣誉资质后，名称、备注中出现该产品名称、别名或规格型号时会自动关联，也可以手动指定关联产品。
              </div>
            )}
          </div>

          {(p.images ?? []).length || (p.brochures ?? []).length ? (
            <div className="pt-3.5 border-t border-line space-y-3">
              {(p.images ?? []).length ? (
                <div>
                  <div className="text-[11px] text-sub mb-1.5">产品图片（{(p.images ?? []).length}）</div>
                  <div className="grid grid-cols-4 gap-2 max-[640px]:grid-cols-2">
                    {(p.images ?? []).map((img) => (
                      <a
                        key={img.id}
                        href={img.url}
                        target="_blank"
                        rel="noreferrer"
                        title={`${img.name}（${fmtBytes(img.size)}）`}
                        className="rounded-lg border border-line overflow-hidden bg-canvas block"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={img.url} alt={img.name} className="w-full h-24 object-cover" />
                        <div className="px-2 py-1 text-[10px] text-sub truncate">{img.name}</div>
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}
              {(p.brochures ?? []).length ? (
                <div>
                  <div className="text-[11px] text-sub mb-1.5">产品彩页 / 资料</div>
                  <div className="flex flex-wrap gap-2">
                    {(p.brochures ?? []).map((f) => (
                      <a
                        key={f.id}
                        href={f.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-[#FCFDFE] px-2.5 py-1.5 text-[12px] text-ink hover:border-[#C9D4E8] hover:text-brand"
                      >
                        <span className="chip bg-brand-soft text-brand">彩页</span>
                        <span className="max-w-[220px] truncate">{f.name}</span>
                        <span className="text-[10px] text-[#94A3B8]">{fmtBytes(f.size)}</span>
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="pt-3.5 border-t border-line">
            <div className="text-[12px] font-medium text-ink mb-2">
              技术参数 <span className="text-[11px] font-normal text-sub">· 共 {p.specs.length} 项</span>
            </div>
            {p.specs.length ? (
              <div className="rounded-lg border border-line overflow-hidden">
                <table className="w-full">
                  <tbody>
                    {p.specs.map((sp, i) => (
                      <tr key={`${sp.key}-${i}`} className={`border-b border-line last:border-0 ${i % 2 ? "bg-[#FCFDFE]" : ""}`}>
                        <Td className="text-sub w-[180px] py-2 text-[12px]">{sp.key}</Td>
                        <Td className="py-2 text-[12px]">{isFilled(sp.value) ? sp.value : <span className="text-[#B0B8C4]">待填写</span>}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-[12px] text-sub">暂无参数</div>
            )}
          </div>
        </div>
      );
    }

    if (modal.mode !== "edit") return null;
    const e = modal.edit;

    // ══ 编辑：基础信息（基础 + 工商 + 联系方式） ══
    if (e.kind === "base") {
      const eb = e.brand;
      return (
        <div>
          <div className="text-[12px] font-medium text-ink mb-2.5">基础信息</div>
          <div className="grid grid-cols-2 gap-x-5 gap-y-3.5 resp-stack-sm">
            <Field
              id="fact-logo"
              label="品牌 Logo"
              className="col-span-2"
              hint="PNG / JPG / WebP / SVG，≤2MB；自动压缩到 256px，保存后显示在顶部品牌标识与品牌档案中"
            >
              <div className="flex items-center gap-3">
                {eb.logo ? (
                  <div className="relative shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={eb.logo} alt="品牌 Logo" className="w-14 h-14 rounded-lg border border-line bg-white object-contain p-1" />
                    <button
                      type="button"
                      onClick={() => updBrand({ logo: "" })}
                      title="移除 Logo"
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white border border-line text-[11px] text-sub hover:text-rise leading-none"
                    >
                      ×
                    </button>
                  </div>
                ) : (
                  <div className="w-14 h-14 rounded-lg border border-dashed border-line bg-canvas flex items-center justify-center text-[10px] text-[#94A3B8] shrink-0">
                    暂无
                  </div>
                )}
                <label className="btn h-8 px-3 text-[12px] border border-line bg-white hover:bg-canvas cursor-pointer inline-flex items-center">
                  {eb.logo ? "更换 Logo" : "上传 Logo"}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={onPickLogo} />
                </label>
                {logoErr ? <span className="text-[11px] text-rise">{logoErr}</span> : null}
              </div>
            </Field>
            <Field id="fact-name" label="公司全称" required className="col-span-2">
              <input
                className="inp"
                value={eb.name}
                placeholder="工商登记全称"
                onChange={(ev) => updBrand({ name: ev.target.value })}
              />
            </Field>
            <Field id="fact-shortName" label="品牌简称" required>
              <input className="inp" value={eb.shortName} placeholder="如 某品牌" onChange={(ev) => updBrand({ shortName: ev.target.value })} />
            </Field>
            <Field id="fact-enName" label="英文名称">
              <input
                className="inp"
                value={eb.enName ?? ""}
                placeholder="英文公司名 / 英文品牌名"
                onChange={(ev) => updBrand({ enName: ev.target.value })}
              />
            </Field>
            <Field id="fact-site" label="官网" required hint="填域名或完整 URL 均可，保存时自动去掉 https:// 与路径">
              <input className="inp" value={eb.site} placeholder="www.example.com" onChange={(ev) => updBrand({ site: ev.target.value })} />
            </Field>
            <Field id="fact-founded" label="成立时间" required hint="YYYY 或 YYYY-MM">
              <input
                className="inp"
                value={eb.founded}
                placeholder="如 2015 或 2015-09"
                onChange={(ev) => updBrand({ founded: ev.target.value })}
              />
            </Field>
            <Field id="fact-industry" label="所属行业" required>
              <input
                className="inp"
                value={eb.industry}
                placeholder="如 企业服务 · 项目管理"
                onChange={(ev) => updBrand({ industry: ev.target.value })}
              />
            </Field>
            <Field id="fact-region" label="所在地区" required>
              <input
                className="inp"
                value={eb.region}
                placeholder="省 · 市，如 浙江 · 杭州"
                onChange={(ev) => updBrand({ region: ev.target.value })}
              />
            </Field>
            <Field id="fact-aliases" label="品牌别名" className="col-span-2" hint="AI 或用户可能使用的其他叫法，多个用逗号分隔；品牌简称会自动加入">
              <ListInput
                value={eb.aliases}
                placeholder="如 品牌简称, 英文名, 全称"
                onChange={(v) => updBrand({ aliases: v })}
              />
            </Field>
            <Field id="fact-intro" label="一句话介绍" required className="col-span-2" hint="60 字以内，说清「做什么、给谁用」">
              <textarea
                className="inp-area"
                rows={2}
                value={eb.intro}
                placeholder="如：专注某某领域研发与生产，产品覆盖某某与某某。"
                onChange={(ev) => updBrand({ intro: ev.target.value })}
              />
            </Field>
            <Field id="fact-description" label="品牌详细介绍" className="col-span-2" hint="品牌故事、主营业务、发展历程等，可留空">
              <textarea
                className="inp-area"
                rows={3}
                value={eb.description ?? ""}
                placeholder="选填：更完整的品牌介绍"
                onChange={(ev) => updBrand({ description: ev.target.value })}
              />
            </Field>
          </div>

          <div className="mt-5 pt-4 border-t border-line">
            <div className="text-[12px] font-medium text-ink mb-2.5">工商与地址</div>
            <div className="grid grid-cols-2 gap-x-5 gap-y-3.5 resp-stack-sm">
              <Field id="fact-creditCode" label="统一社会信用代码" hint="18 位字母数字，可留空">
                <input
                  className="inp"
                  value={eb.creditCode ?? ""}
                  placeholder="如 91340100XXXXXXXXXX"
                  onChange={(ev) => updBrand({ creditCode: ev.target.value.toUpperCase() })}
                />
              </Field>
              <Field id="fact-legalRep" label="法定代表人">
                <input className="inp" value={eb.legalRep ?? ""} placeholder="姓名" onChange={(ev) => updBrand({ legalRep: ev.target.value })} />
              </Field>
              <Field id="fact-regCapital" label="注册资本">
                <input
                  className="inp"
                  value={eb.regCapital ?? ""}
                  placeholder="如 1000 万元人民币"
                  onChange={(ev) => updBrand({ regCapital: ev.target.value })}
                />
              </Field>
              <Field id="fact-companyType" label="企业类型">
                <input
                  className="inp"
                  value={eb.companyType ?? ""}
                  placeholder="如 有限责任公司"
                  onChange={(ev) => updBrand({ companyType: ev.target.value })}
                />
              </Field>
              <Field id="fact-regAddress" label="注册地址" required className="col-span-2">
                <textarea
                  className="inp-area"
                  rows={2}
                  value={eb.regAddress ?? ""}
                  placeholder="营业执照上的住所，写到门牌号"
                  onChange={(ev) => updBrand({ regAddress: ev.target.value })}
                />
              </Field>
              <Field id="fact-mailAddress" label="通讯地址" required className="col-span-2">
                <textarea
                  className="inp-area"
                  rows={2}
                  value={eb.mailAddress ?? ""}
                  placeholder="实际办公 / 收件地址"
                  onChange={(ev) => updBrand({ mailAddress: ev.target.value })}
                />
              </Field>
              <Field id="fact-postalCode" label="邮政编码" hint="6 位数字，可留空">
                <input
                  className="inp"
                  value={eb.postalCode ?? ""}
                  placeholder="如 230000"
                  onChange={(ev) => updBrand({ postalCode: ev.target.value })}
                />
              </Field>
              <Field id="fact-bizScope" label="经营范围" hint="可留空">
                <input
                  className="inp"
                  value={eb.bizScope ?? ""}
                  placeholder="营业执照经营范围原文或摘要"
                  onChange={(ev) => updBrand({ bizScope: ev.target.value })}
                />
              </Field>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-line">
            <div className="flex items-center justify-between mb-2.5">
              <div className="text-[12px] font-medium text-ink">联系方式</div>
              <button
                type="button"
                onClick={() => updContacts((list) => [...list, newContact()])}
                className="btn-ghost h-7 text-[12px]"
              >
                + 添加联系方式
              </button>
            </div>
            <datalist id="contact-labels">
              {CONTACT_SUGGESTIONS.map((sg) => (
                <option key={sg} value={sg} />
              ))}
            </datalist>
            {e.contacts.length ? (
              <div className="space-y-2">
                {e.contacts.map((c) => (
                  <div id={`fact-contact-${c.id}`} key={c.id} className="grid grid-cols-[1fr_1.4fr_1.4fr_auto] gap-2 items-center resp-stack-sm">
                    <input
                      className="inp h-8 text-[12px]"
                      list="contact-labels"
                      value={c.label}
                      placeholder="名称，如 销售电话"
                      onChange={(ev) =>
                        updContacts((list) => list.map((x) => (x.id === c.id ? { ...x, label: ev.target.value } : x)))
                      }
                    />
                    <input
                      className="inp h-8 text-[12px]"
                      value={c.value}
                      placeholder="号码或内容"
                      onChange={(ev) =>
                        updContacts((list) => list.map((x) => (x.id === c.id ? { ...x, value: ev.target.value } : x)))
                      }
                    />
                    <input
                      className="inp h-8 text-[12px]"
                      value={c.note ?? ""}
                      placeholder="备注（选填），如 工作时间"
                      onChange={(ev) =>
                        updContacts((list) => list.map((x) => (x.id === c.id ? { ...x, note: ev.target.value } : x)))
                      }
                    />
                    <button
                      type="button"
                      onClick={() => updContacts((list) => list.filter((x) => x.id !== c.id))}
                      className="h-8 px-2 rounded-lg text-[12px] text-rise hover:bg-[#FDECEA]"
                    >
                      删除
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div id="fact-contacts" className="text-[12px] text-[#B0B8C4] border border-dashed border-line rounded-lg px-3 py-3 text-center">
                暂无联系方式，点击右上角「+ 添加联系方式」添加
              </div>
            )}
            <div className="text-[10px] text-[#94A3B8] mt-2 leading-snug">
              名称可自由填写（如 销售电话、售后电话、客服热线、电子邮箱、微信公众号）；电话类号码会作为品牌层「联系方式」校验口径。
            </div>
          </div>
        </div>
      );
    }

    // ══ 编辑：扩展信息 ══
    if (e.kind === "extended") {
      const eb = e.brand;
      return (
        <div>
          <datalist id="case-product-options">
            {caseProductOptions.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
          <datalist id="patent-type-options">
            {PATENT_TYPES.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>

          <div className="space-y-5">
            <div id="fact-customers">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <div className="text-[12px] font-medium text-ink">主要客户 / 案例</div>
                  <div className="text-[10px] text-[#94A3B8] mt-0.5">客户名称 + 使用的产品类型（可留空备注）</div>
                </div>
                <button
                  type="button"
                  onClick={() => updBrand({ customers: [...(eb.customers ?? []), newCustomerCase()] })}
                  className="btn-ghost h-7 text-[12px]"
                >
                  + 添加客户案例
                </button>
              </div>
              {(eb.customers ?? []).length ? (
                <div className="space-y-2">
                  {(eb.customers ?? []).map((c) => (
                    <div key={c.id} className="grid grid-cols-[1.3fr_1.1fr_1.2fr_auto] gap-2 items-center resp-stack-sm">
                      <input
                        className="inp h-8 text-[12px]"
                        value={c.customer}
                        placeholder="客户名称，如 某某科技有限公司"
                        onChange={(ev) =>
                          updBrand({
                            customers: (eb.customers ?? []).map((x) => (x.id === c.id ? { ...x, customer: ev.target.value } : x)),
                          })
                        }
                      />
                      <input
                        className="inp h-8 text-[12px]"
                        list="case-product-options"
                        value={c.product}
                        placeholder={caseProductOptions[0] ? `从产品与服务选择，如 ${caseProductOptions[0]}` : "请先在「产品与服务」中录入产品"}
                        onChange={(ev) =>
                          updBrand({
                            customers: (eb.customers ?? []).map((x) => (x.id === c.id ? { ...x, product: ev.target.value } : x)),
                          })
                        }
                      />
                      <input
                        className="inp h-8 text-[12px]"
                        value={c.note ?? ""}
                        placeholder="备注（选填），如 合作 3 年"
                        onChange={(ev) =>
                          updBrand({
                            customers: (eb.customers ?? []).map((x) => (x.id === c.id ? { ...x, note: ev.target.value } : x)),
                          })
                        }
                      />
                      <button
                        type="button"
                        onClick={() => updBrand({ customers: (eb.customers ?? []).filter((x) => x.id !== c.id) })}
                        className="h-8 px-2 rounded-lg text-[12px] text-rise hover:bg-[#FDECEA]"
                      >
                        删除
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[12px] text-[#B0B8C4] border border-dashed border-line rounded-lg px-3 py-2.5 text-center">
                  暂无客户案例，点击右上角「+ 添加客户案例」
                </div>
              )}
            </div>

            <div id="fact-patents" className="pt-4 border-t border-line">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <div className="text-[12px] font-medium text-ink">专利 / 知识产权</div>
                  <div className="text-[10px] text-[#94A3B8] mt-0.5">
                    名称 + 专利号或证书号（类型选填）；关联产品可点选指定，不指定时按名称、类型、备注自动匹配产品名称 / 别名 / 型号
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => updBrand({ patents: [...(eb.patents ?? []), newPatent()] })}
                  className="btn-ghost h-7 text-[12px]"
                >
                  + 添加知识产权
                </button>
              </div>
              {(eb.patents ?? []).length ? (
                <div className="space-y-2">
                  {(eb.patents ?? []).map((pt) => {
                    const effective = patentProductIds(pt, products);
                    const explicit = Array.isArray(pt.productIds);
                    return (
                      <div key={pt.id} className="rounded-lg border border-line bg-[#FCFDFE] p-2.5">
                        <div className="grid grid-cols-[1.4fr_1.2fr_1fr_auto] gap-2 items-center resp-stack-sm">
                          <input
                            className="inp h-8 text-[12px]"
                            value={pt.name}
                            placeholder="名称，如 一种数据处理方法及装置"
                            onChange={(ev) => updatePatent(pt.id, { name: ev.target.value })}
                          />
                          <input
                            className="inp h-8 text-[12px]"
                            value={pt.no}
                            placeholder="专利号 / 证书号"
                            onChange={(ev) => updatePatent(pt.id, { no: ev.target.value })}
                          />
                          <input
                            className="inp h-8 text-[12px]"
                            list="patent-type-options"
                            value={pt.type ?? ""}
                            placeholder="类型，如 实用新型"
                            onChange={(ev) => updatePatent(pt.id, { type: ev.target.value })}
                          />
                          <button
                            type="button"
                            onClick={() => updBrand({ patents: (eb.patents ?? []).filter((x) => x.id !== pt.id) })}
                            className="h-8 px-2 rounded-lg text-[12px] text-rise hover:bg-[#FDECEA]"
                          >
                            删除
                          </button>
                        </div>
                        {linkPicker(
                          effective,
                          explicit,
                          (pid) => togglePatentProduct(pt, pid),
                          () => updatePatent(pt.id, { productIds: undefined })
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[12px] text-[#B0B8C4] border border-dashed border-line rounded-lg px-3 py-2.5 text-center">
                  暂无知识产权，点击右上角「+ 添加知识产权」
                </div>
              )}
            </div>

            <div id="fact-honors" className="pt-4 border-t border-line">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <div className="text-[12px] font-medium text-ink">荣誉资质</div>
                  <div className="text-[10px] text-[#94A3B8] mt-0.5">
                    名称 + 证书号 + 发证机关 + 有效期（可勾选长期有效）；可指定关联产品 / 服务
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => updBrand({ honors: [...(eb.honors ?? []), newHonor()] })}
                  className="btn-ghost h-7 text-[12px]"
                >
                  + 添加荣誉资质
                </button>
              </div>
              {(eb.honors ?? []).length ? (
                <div className="space-y-2">
                  {(eb.honors ?? []).map((h) => {
                    const isLong = h.validUntil === "长期";
                    const st = certState({ validUntil: h.validUntil });
                    const effective = honorProductIds(h, products);
                    const explicit = Array.isArray(h.productIds);
                    return (
                      <div key={h.id} className="rounded-lg border border-line bg-[#FCFDFE] p-2.5">
                        <div className="grid grid-cols-[1.5fr_1.2fr_1.1fr_auto] gap-2 items-center resp-stack-sm">
                          <input
                            className="inp h-8 text-[12px]"
                            value={h.name}
                            placeholder="荣誉名称，如 高新技术企业证书"
                            onChange={(ev) => updateHonor(h.id, { name: ev.target.value })}
                          />
                          <input
                            className="inp h-8 text-[12px]"
                            value={h.no}
                            placeholder="证书号"
                            onChange={(ev) => updateHonor(h.id, { no: ev.target.value })}
                          />
                          <input
                            className="inp h-8 text-[12px]"
                            value={h.issuer ?? ""}
                            placeholder="发证机关（选填）"
                            onChange={(ev) => updateHonor(h.id, { issuer: ev.target.value })}
                          />
                          <button
                            type="button"
                            onClick={() => updBrand({ honors: (eb.honors ?? []).filter((x) => x.id !== h.id) })}
                            className="h-8 px-2 rounded-lg text-[12px] text-rise hover:bg-[#FDECEA]"
                          >
                            删除
                          </button>
                        </div>
                        <div className="grid grid-cols-[1fr_1.4fr] gap-2 items-end mt-2 resp-stack-sm">
                          <div>
                            <label className="inp-lbl">有效期至</label>
                            <div className="flex items-center gap-2.5">
                              <input
                                type="date"
                                className="inp h-8 text-[12px] flex-1"
                                disabled={isLong}
                                value={isLong ? "" : h.validUntil || ""}
                                onChange={(ev) => updateHonor(h.id, { validUntil: ev.target.value })}
                              />
                              <label className="flex items-center gap-1.5 text-[12px] text-ink shrink-0 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  className="w-3.5 h-3.5 accent-[#1F4FD8]"
                                  checked={isLong}
                                  onChange={(ev) => updateHonor(h.id, { validUntil: ev.target.checked ? "长期" : "" })}
                                />
                                长期有效
                              </label>
                              {h.name ? <Chip tone={st.tone}>{st.label}</Chip> : null}
                            </div>
                          </div>
                          <div>
                            <label className="inp-lbl">备注（选填）</label>
                            <input
                              className="inp h-8 text-[12px]"
                              value={h.note ?? ""}
                              placeholder="如 三年一复审"
                              onChange={(ev) => updateHonor(h.id, { note: ev.target.value })}
                            />
                          </div>
                        </div>
                        {linkPicker(
                          effective,
                          explicit,
                          (pid) => toggleHonorProduct(h, pid),
                          () => updateHonor(h.id, { productIds: undefined })
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[12px] text-[#B0B8C4] border border-dashed border-line rounded-lg px-3 py-2.5 text-center">
                  暂无荣誉资质，点击右上角「+ 添加荣誉资质」
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-x-5 gap-y-3.5 pt-4 border-t border-line resp-stack-sm">
              <Field id="fact-employees" label="员工规模">
                <input
                  className="inp"
                  value={eb.employees ?? ""}
                  placeholder="如 50-100 人"
                  onChange={(ev) => updBrand({ employees: ev.target.value })}
                />
              </Field>
              <Field id="fact-stockCode" label="上市/融资">
                <input
                  className="inp"
                  value={eb.stockCode ?? ""}
                  placeholder="股票代码或融资阶段，未上市可留空"
                  onChange={(ev) => updBrand({ stockCode: ev.target.value })}
                />
              </Field>
              <Field
                id="fact-social"
                label="官方社媒"
                className="col-span-2"
                hint="平台名称从下拉中选择，填写社媒账号名；主页地址选填，填了会作为可点击链接展示"
              >
                <div className="space-y-2">
                  {(eb.social ?? []).map((sc) => (
                    <div key={sc.id} className="grid grid-cols-[1fr_1.3fr_1.8fr_auto] gap-2 items-center resp-stack-sm">
                      <select
                        className="inp h-8 text-[12px]"
                        value={sc.platform}
                        onChange={(ev) =>
                          updBrand({
                            social: (eb.social ?? []).map((x) => (x.id === sc.id ? { ...x, platform: ev.target.value } : x)),
                          })
                        }
                      >
                        <option value="">选择平台</option>
                        {!SOCIAL_PLATFORMS.includes(sc.platform) && sc.platform ? (
                          <option value={sc.platform}>{sc.platform}</option>
                        ) : null}
                        {SOCIAL_PLATFORMS.map((pf) => (
                          <option key={pf} value={pf}>
                            {pf}
                          </option>
                        ))}
                      </select>
                      <input
                        className="inp h-8 text-[12px]"
                        value={sc.account}
                        placeholder="社媒账号名"
                        onChange={(ev) =>
                          updBrand({
                            social: (eb.social ?? []).map((x) => (x.id === sc.id ? { ...x, account: ev.target.value } : x)),
                          })
                        }
                      />
                      <input
                        className="inp h-8 text-[12px]"
                        value={sc.url ?? ""}
                        placeholder="主页地址（选填），https://..."
                        onChange={(ev) =>
                          updBrand({
                            social: (eb.social ?? []).map((x) => (x.id === sc.id ? { ...x, url: ev.target.value } : x)),
                          })
                        }
                      />
                      <button
                        type="button"
                        onClick={() => updBrand({ social: (eb.social ?? []).filter((x) => x.id !== sc.id) })}
                        className="h-8 px-2 rounded-lg text-[12px] text-rise hover:bg-[#FDECEA]"
                      >
                        删除
                      </button>
                    </div>
                  ))}
                  {!(eb.social ?? []).length ? (
                    <div className="text-[12px] text-[#B0B8C4] border border-dashed border-line rounded-lg px-3 py-2.5 text-center">
                      暂无官方社媒，点击下方按钮添加
                    </div>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => updBrand({ social: [...(eb.social ?? []), newSocialAccount()] })}
                    className="btn-ghost h-8 text-[12px]"
                  >
                    + 添加官方社媒
                  </button>
                </div>
              </Field>
              <Field id="fact-keywords" label="核心关键词" className="col-span-2">
                <KeywordEditor
                  value={eb.keywords ?? []}
                  onChange={(v) => updBrand({ keywords: v })}
                  onAi={expandKeywords}
                  aiBusy={aiBusy}
                />
              </Field>
            </div>
          </div>
        </div>
      );
    }

    // ══ 编辑：产品 / 服务 ══
    return <div id={`fact-product-${e.draft.id}`}>{productForm(e.draft)}</div>;
  };

  const renderModalFooter = () => {
    if (!modal) return null;
    if (modal.mode === "view") {
      return (
        <>
          <span className="text-[11px] text-sub">只读查看，如需修改请点击右侧「编辑」</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={closeModal} className="btn-ghost h-8 text-[12px]">
              关闭
            </button>
            <button
              type="button"
              onClick={() => {
                if (modal.view === "base") openEditBase();
                else if (modal.view === "extended") openEditExtended();
                else if (viewProduct) openEditProduct(viewProduct);
              }}
              className="btn-primary h-8 text-[12px]"
            >
              编辑
            </button>
          </div>
        </>
      );
    }
    const e = modal.edit;
    const busy = !!saving;
    return (
      <>
        <div className="flex items-center gap-2 min-h-7">
          {e.kind === "product" && !e.isNew ? (
            delConfirm ? (
              <>
                <span className="text-[11.5px] text-rise">确认删除该{e.draft.kind === "service" ? "服务" : "产品"}？</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void removeCurrentProduct()}
                  className="text-[12px] text-rise font-medium hover:underline disabled:opacity-50"
                >
                  {saving === "remove" ? "删除中…" : "确认删除"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDelConfirm(false)}
                  className="text-[12px] text-sub hover:underline disabled:opacity-50"
                >
                  取消删除
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setDelConfirm(true)}
                className="btn-ghost h-8 text-[12px] text-rise disabled:opacity-50"
              >
                删除该{e.draft.kind === "service" ? "服务" : "产品"}
              </button>
            )
          ) : (
            <span className="text-[11px] text-sub">{dirty ? "有未保存的修改" : ""}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" disabled={busy} onClick={attemptCloseModal} className="btn-ghost h-8 text-[12px] disabled:opacity-50">
            取消
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (e.kind === "base") void saveBaseEdit();
              else if (e.kind === "extended") void saveExtendedEdit();
              else void saveProductEdit();
            }}
            className="btn-primary h-8 text-[12px] disabled:opacity-50"
          >
            {saving === "product" || saving === "base" || saving === "extended"
              ? "保存中…"
              : e.kind === "product" && e.isNew
                ? "保存新增"
                : "保存"}
          </button>
        </div>
      </>
    );
  };

  // ═════════════════════════ 渲染 ═════════════════════════
  return (
    <div>
      <PageHeader
        title="品牌知识库"
        desc="AI 对品牌的事实性回答，取决于它能否检索到结构化的权威信息。卡片仅展示摘要，点击「查看」看完整资料、「编辑」在弹窗中填写保存；知道知识库内容可导出模板离线填写后再导入，也可导出完整内容用于查看与归档。"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <a href="/api/kb/template" className="btn-ghost h-8" download title="空白模板：只含表头、示例行与填写要求，不含线上数据">
              导出模板
            </a>
            <a href="/api/kb/export" className="btn-ghost h-8" download title="完整内容：导出当前全部知识库数据，含排版与表格美化，仅供查看 / 归档">
              导出内容
            </a>
            <button
              type="button"
              disabled={importing}
              onClick={() => fileRef.current?.click()}
              className="btn-primary h-8 disabled:opacity-60"
              title="上传填好的模板文件，覆盖文件中出现的工作表对应内容"
            >
              {importing ? "导入中…" : "导入模板"}
            </button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={onFile} />
          </div>
        }
      />

      {notice && !modal ? <NoticeBanner notice={notice} onClose={() => setNotice(null)} /> : null}

      <div className="grid grid-cols-12 gap-4 resp-12">
        <div className="col-span-8 min-w-0">
          {/* Tab 栏 */}
          <div className="flex items-center gap-1 border-b border-line mb-4 flex-wrap">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`relative px-3.5 h-10 text-[13px] transition-colors ${
                  tab === t.key ? "text-brand font-medium" : "text-sub hover:text-ink"
                }`}
              >
                {t.label}
                {typeof t.count === "number" ? (
                  <span className={`ml-1 text-[11px] ${tab === t.key ? "text-brand" : "text-[#94A3B8]"}`}>{t.count}</span>
                ) : null}
                {tab === t.key ? <span className="absolute left-2 right-2 -bottom-px h-0.5 rounded bg-brand" /> : null}
              </button>
            ))}
            <span className="ml-auto text-[11px] text-[#94A3B8]">点击「查看 / 编辑」在弹窗中查看完整资料或填写</span>
          </div>

          {/* ───────────── 品牌档案：基础信息（含工商与地址、联系方式） ───────────── */}
          {tab === "profile" ? (
            <div className="space-y-4">
              <SectionCard
                title="基础信息"
                sub="公司档案、工商与地址、联系方式合并在一张卡片内；点击「查看」看完整资料，点击「编辑」弹窗填写"
                right={
                  <>
                    <button type="button" onClick={openViewBase} className="btn-ghost h-7 text-[12px]">
                      查看
                    </button>
                    <button type="button" onClick={() => openEditBase()} className="btn-primary h-7 text-[12px]">
                      编辑
                    </button>
                  </>
                }
              >
                <div className="flex items-start gap-3">
                  {b.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={b.logo}
                      alt={`${b.shortName || "品牌"} Logo`}
                      className="w-11 h-11 rounded-lg border border-line bg-white object-contain p-1 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg border border-dashed border-line bg-canvas flex items-center justify-center text-[10px] text-[#94A3B8] shrink-0">
                      Logo
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[14px] font-medium text-ink">{isFilled(b.name) ? b.name : "公司全称待填写"}</span>
                      {isFilled(b.shortName) ? <Chip tone="blue">{b.shortName}</Chip> : null}
                      {isFilled(b.industry) ? <span className="chip bg-canvas text-sub border border-line">{b.industry}</span> : null}
                      {isFilled(b.region) ? <span className="chip bg-canvas text-sub border border-line">{b.region}</span> : null}
                      {isFilled(b.founded) ? <span className="text-[11px] text-sub">成立 {b.founded}</span> : null}
                    </div>
                    <div className={`text-[12px] text-sub mt-1 ${CLAMP2}`}>{isFilled(b.intro) ? b.intro : "一句话介绍待填写"}</div>
                    <div className="flex items-center gap-3 flex-wrap mt-1.5 text-[11px] text-sub">
                      {isFilled(b.site) ? (
                        <a
                          href={`https://${b.site.replace(/^https?:\/\//i, "")}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-brand hover:underline"
                        >
                          官网 {b.site} ↗
                        </a>
                      ) : (
                        <span className="text-[#B0B8C4]">官网待填写</span>
                      )}
                      {isFilled(b.creditCode) ? (
                        <span>统一社会信用代码 {b.creditCode}</span>
                      ) : (
                        <span className="text-[#B0B8C4]">统一社会信用代码待填写</span>
                      )}
                      {isFilled(b.legalRep) ? <span>法定代表人 {b.legalRep}</span> : null}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 mt-3.5 pt-3.5 border-t border-line resp-stack-sm">
                  <div className="rounded-lg border border-line bg-[#FCFDFE] px-3 py-2.5 min-w-0">
                    <div className="text-[11px] text-sub mb-1">工商与地址</div>
                    <div className="text-[12px] text-ink space-y-1">
                      <div className="truncate" title={b.regAddress || ""}>
                        <span className="text-sub">注册地址：</span>
                        {isFilled(b.regAddress) ? b.regAddress : <span className="text-[#B0B8C4]">待填写</span>}
                      </div>
                      <div className="truncate" title={b.mailAddress || ""}>
                        <span className="text-sub">通讯地址：</span>
                        {isFilled(b.mailAddress) ? b.mailAddress : <span className="text-[#B0B8C4]">待填写</span>}
                      </div>
                      <div className="flex items-center gap-3 flex-wrap text-[11px] text-sub">
                        {isFilled(b.regCapital) ? <span>注册资本 {b.regCapital}</span> : null}
                        {isFilled(b.companyType) ? <span>{b.companyType}</span> : null}
                        {isFilled(b.postalCode) ? <span>邮编 {b.postalCode}</span> : null}
                      </div>
                    </div>
                  </div>
                  <div className="rounded-lg border border-line bg-[#FCFDFE] px-3 py-2.5 min-w-0">
                    <div className="text-[11px] text-sub mb-1">联系方式（{state.contacts.length}）</div>
                    {state.contacts.length ? (
                      <div className="flex flex-wrap gap-1.5">
                        {state.contacts.slice(0, 4).map((c) => (
                          <span key={c.id} className="chip bg-white border border-line text-ink max-w-full truncate">
                            <span className="text-sub">{c.label || "未命名"}：</span>
                            {isFilled(c.value) ? c.value : "待填写"}
                          </span>
                        ))}
                        {state.contacts.length > 4 ? (
                          <span className="text-[11px] text-sub self-center">+{state.contacts.length - 4} 条</span>
                        ) : null}
                      </div>
                    ) : (
                      <div className="text-[12px] text-[#B0B8C4]">暂无联系方式，点击「编辑」添加</div>
                    )}
                  </div>
                </div>
              </SectionCard>

              <SectionCard
                title="品牌宣传资料"
                sub="上传品牌级图片 / 画册 / 视频，可自定义分类；这些资料也会作为「文章生成」的配图来源"
              >
                <BrandMediaPanel assets={b.assets ?? []} onSaved={() => void refresh()} />
              </SectionCard>

              <SectionCard
                title="扩展信息"
                sub="客户案例、知识产权、荣誉资质、官方社媒与核心关键词；知识产权与荣誉会自动 / 手动关联到产品与服务"
                right={
                  <>
                    <button type="button" onClick={openViewExtended} className="btn-ghost h-7 text-[12px]">
                      查看
                    </button>
                    <button type="button" onClick={() => openEditExtended()} className="btn-primary h-7 text-[12px]">
                      编辑
                    </button>
                  </>
                }
              >
                <div className="grid grid-cols-4 gap-2.5 resp-kpi4">
                  {[
                    { label: "客户案例", n: cases.length },
                    { label: "知识产权", n: patents.length },
                    { label: "荣誉资质", n: honors.length },
                    { label: "官方社媒", n: socials.length },
                  ].map((it) => (
                    <div key={it.label} className="rounded-lg border border-line bg-[#FCFDFE] px-3 py-2">
                      <div className="text-[11px] text-sub">{it.label}</div>
                      <div className="text-[17px] font-medium text-ink font-num leading-tight mt-0.5">{it.n}</div>
                    </div>
                  ))}
                </div>

                {(b.keywords ?? []).length ? (
                  <div className="flex items-center gap-1.5 flex-wrap mt-3">
                    <span className="text-[11px] text-sub shrink-0">核心关键词</span>
                    {(b.keywords ?? []).slice(0, 8).map((k) => (
                      <span key={k} className="chip bg-brand-soft text-brand">
                        {k}
                      </span>
                    ))}
                    {(b.keywords ?? []).length > 8 ? (
                      <span className="text-[11px] text-sub">+{(b.keywords ?? []).length - 8}</span>
                    ) : null}
                  </div>
                ) : null}

                {patents.length || honors.length ? (
                  <div className="flex items-center gap-1.5 flex-wrap mt-2.5">
                    <span className="text-[11px] text-sub shrink-0">知识产权 / 荣誉</span>
                    {patents.slice(0, 3).map((pt) => (
                      <span key={pt.id} className="chip bg-[#F1ECFE] text-[#6D3FD6] max-w-[200px] truncate" title={pt.name}>
                        {pt.name}
                      </span>
                    ))}
                    {patents.length > 3 ? <span className="text-[11px] text-sub">+{patents.length - 3}</span> : null}
                    {honors.slice(0, 2).map((h) => (
                      <span key={h.id} className="chip bg-[#E7F7F0] text-[#0B7A55] max-w-[200px] truncate" title={h.name}>
                        {h.name}
                      </span>
                    ))}
                    {honors.length > 2 ? <span className="text-[11px] text-sub">+{honors.length - 2}</span> : null}
                  </div>
                ) : (
                  <div className="text-[12px] text-[#B0B8C4] mt-2.5">
                    暂无知识产权与荣誉资质，点击「编辑」补充；填写后会关联显示在对应产品与服务卡片中
                  </div>
                )}
              </SectionCard>
            </div>
          ) : null}

          {/* ───────────── 产品与服务（摘要卡片，弹窗查看 / 编辑） ───────────── */}
          {tab === "products" ? (
            <SectionCard
              title="产品与服务"
              sub="每个产品 / 服务单独查看与编辑；已关联的知识产权与荣誉会显示在卡片下方（在「扩展信息」填写后自动或手动关联）"
              right={
                <>
                  <Link href="/brand/products" className="btn-ghost h-7 text-[12px]">
                    完整参数视图 →
                  </Link>
                  <button
                    type="button"
                    onClick={() => openEditProduct(blankProduct("product"), true)}
                    className="btn-ghost h-7 text-[12px]"
                  >
                    + 添加产品
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditProduct(blankProduct("service"), true)}
                    className="btn-primary h-7 text-[12px]"
                  >
                    + 添加服务
                  </button>
                </>
              }
              bodyClass="p-4 space-y-2.5"
            >
              {products.length ? (
                products.map((p) => (
                  <div
                    key={p.id}
                    id={`fact-product-${p.id}`}
                    className="rounded-lg border border-line px-4 py-3 hover:border-[#C9D4E8] transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Chip tone={p.kind === "service" ? "purple" : "blue"}>{p.kind === "service" ? "服务" : "产品"}</Chip>
                          <span className="text-[14px] font-medium text-ink">{p.name}</span>
                          <Chip tone={p.status === "active" ? "green" : "gray"}>{p.status === "active" ? "启用" : "草稿"}</Chip>
                          {p.certStatus === "confirmed" ? <Chip tone="green">编号已录</Chip> : <Chip tone="amber">编号待补</Chip>}
                        </div>
                        {p.summary ? (
                          <div className={`text-[12px] text-sub mt-1.5 ${CLAMP2}`}>{p.summary}</div>
                        ) : (
                          <div className="text-[12px] text-[#B0B8C4] mt-1.5">暂无简介，点击「编辑」补充</div>
                        )}
                        <div className="flex items-center gap-1.5 flex-wrap mt-2">
                          {(p.models ?? []).slice(0, 4).map((m) => (
                            <span key={m} className="chip bg-canvas text-[#475569] border border-line font-num">
                              {m}
                            </span>
                          ))}
                          {(p.models ?? []).length > 4 ? (
                            <span className="text-[11px] text-sub">+{(p.models ?? []).length - 4} 型号</span>
                          ) : null}
                          {(p.aliases ?? []).slice(0, 2).map((a) => (
                            <span key={a} className="chip bg-brand-soft text-brand">
                              {a}
                            </span>
                          ))}
                          {(p.aliases ?? []).length > 2 ? (
                            <span className="text-[11px] text-sub">+{(p.aliases ?? []).length - 2} 别名</span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <div className="text-right text-[11px] text-sub leading-relaxed mr-1">
                          <div>
                            <span className="text-ink font-medium">{p.specCount}</span> 参数
                          </div>
                          <div>
                            <span className="text-ink font-medium">{p.questionCount}</span> 题关联
                          </div>
                        </div>
                        <button type="button" onClick={() => openViewProduct(p.id)} className="btn-ghost h-7 text-[12px]">
                          查看
                        </button>
                        <button type="button" onClick={() => openEditProduct(p)} className="btn-ghost h-7 text-[12px]">
                          编辑
                        </button>
                      </div>
                    </div>
                    {linkedBadges(p)}
                  </div>
                ))
              ) : (
                <EmptyHint>还没有产品 / 服务，点击右上角「+ 添加产品」或「+ 添加服务」新增</EmptyHint>
              )}
            </SectionCard>
          ) : null}

          {/* ───────────── 事实校验 ───────────── */}
          {tab === "facts" ? (
            <SectionCard
              title="事实校验表"
              sub="根据已填写的知识库内容实时派生与统计；点击某一行右侧「修改」会打开对应编辑弹窗并定位到该字段，保存或取消后仍停留在此页"
              right={
                <Chip tone={factsFilled === factsTotal ? "green" : "gray"}>
                  已填 {factsFilled}/{factsTotal} 项
                </Chip>
              }
              bodyClass="p-0"
            >
              <div className="divide-y divide-line">
                {FACT_GROUPS.map((g) => {
                  const list = state.brandFacts.filter((f) => f.group === g);
                  if (!list.length) return null;
                  const filled = list.filter((f) => isFilled(f.value)).length;
                  return (
                    <div key={g}>
                      <div className="px-5 py-2.5 bg-[#FAFBFD] flex items-center justify-between">
                        <span className="text-[12px] font-medium text-ink">{g}</span>
                        <span className="text-[11px] text-sub">
                          已填 {filled}/{list.length}
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[560px]">
                          <thead>
                            <tr className="bg-white border-t border-line">
                              <th className="text-left px-4 py-2 text-[11px] font-medium text-sub w-[190px]">字段</th>
                              <th className="text-left px-4 py-2 text-[11px] font-medium text-sub">已填内容</th>
                              <th className="text-right px-4 py-2 text-[11px] font-medium text-sub w-[92px]">操作</th>
                            </tr>
                          </thead>
                          <tbody>
                            {list.map((f, i) => {
                              const filledOne = isFilled(f.value);
                              return (
                                <tr key={`${f.key}-${i}`} className="border-t border-line row-hover">
                                  <Td className="text-sub align-top">
                                    {f.key}
                                    {f.required ? <span className="text-rise ml-0.5">*</span> : null}
                                  </Td>
                                  <Td className="align-top">
                                    <span className={filledOne ? "text-ink" : "text-[#B0B8C4]"}>
                                      {filledOne ? f.value : "待填写"}
                                    </span>
                                    {f.note ? <span className="block text-[11px] text-[#B76E00] mt-0.5">{f.note}</span> : null}
                                  </Td>
                                  <Td className="align-top text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => jumpToFact(f)}
                                      className="text-[12px] text-brand hover:underline"
                                    >
                                      修改 →
                                    </button>
                                  </Td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          ) : null}
        </div>

        {/* ───────────── 右侧栏 ───────────── */}
        <div className="col-span-4 space-y-4">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div className="sec-title">知识完整度</div>
              <span className="text-[11px] text-sub">
                必填 {state.kbGroups.reduce((s, g) => s + g.done, 0)}/{state.kbGroups.reduce((s, g) => s + g.total, 0)}
              </span>
            </div>
            <div className="flex items-center gap-4 mt-4">
              <Ring
                value={state.kbCompleteness}
                label="整体"
                tone={state.kbCompleteness >= 80 ? "#0E9F6E" : "#1F4FD8"}
              />
              <div className="flex-1 space-y-2.5">
                {state.kbGroups
                  .filter((g) => g.total > 0)
                  .map((g) => {
                    const ratio = g.total ? g.done / g.total : 0;
                    return (
                      <div key={g.name}>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="text-sub">{g.name}</span>
                          <span className="text-ink">
                            {g.done}/{g.total}
                          </span>
                        </div>
                        <Progress
                          value={ratio * 100}
                          tone={g.done === g.total ? "#0E9F6E" : ratio < 0.4 ? "#E8A33D" : "#1F4FD8"}
                        />
                      </div>
                    );
                  })}
              </div>
            </div>
            {pendingRequired > 0 ? (
              <div className="mt-4 p-3 rounded-lg bg-[#FEF4E6]">
                <p className="text-[11px] text-[#8A5600] leading-relaxed">
                  还有 {pendingRequired} 个必填事实待补充（如证照编号与有效期、产品参数、通讯地址等）。这些字段为空时，相关品牌层问题的 AI 准确度无法被校验。
                </p>
              </div>
            ) : (
              <div className="mt-4 p-3 rounded-lg bg-[#E7F7F0]">
                <p className="text-[11px] text-[#0B7A55] leading-relaxed">
                  必填事实已全部填写。建议定期检查证照有效期与联系方式，保持口径与官网一致。
                </p>
              </div>
            )}
            {b.updatedAt ? <div className="text-[10px] text-[#94A3B8] mt-3">最近保存：{fmtCST(b.updatedAt)}</div> : null}
          </Card>

          <Card className="p-5">
            <div className="sec-title">填写建议</div>
            <ul className="mt-2.5 space-y-2 text-[11px] text-sub leading-relaxed">
              <li>
                <span className="text-ink">口径与证照一致：</span>公司全称、注册地址、许可编号尽量与营业执照 / 资质证照原文一致，AI 才能与官方信息对上。
              </li>
              <li>
                <span className="text-ink">联系方式写全：</span>销售电话、售后电话、邮箱分开录入，AI 回答「售后电话是多少」时更容易命中。
              </li>
              <li>
                <span className="text-ink">知识产权关联产品：</span>在扩展信息填写知识产权与荣誉后，名称里带产品名 / 别名 / 型号会自动关联到对应产品卡片，也可手动指定。
              </li>
              <li>
                <span className="text-ink">证照及时续期：</span>有效期临近或过期会自动预警，避免 AI 引用了失效资质。
              </li>
            </ul>
          </Card>
        </div>
      </div>

      {/* ── 查看 / 编辑弹窗 ── */}
      {modal ? (
        <ModalShell title={modalTitle()} sub={modalSub()} onClose={attemptCloseModal} footer={renderModalFooter()} width={modalWidth}>
          {notice ? <NoticeBanner notice={notice} onClose={() => setNotice(null)} /> : null}
          {renderModalBody()}
        </ModalShell>
      ) : null}

      {/* ── 未保存修改：关闭弹窗前确认 ── */}
      {confirmClose ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0F172A]/40 px-4"
          role="dialog"
          aria-modal="true"
          aria-label="未保存修改提醒"
        >
          <div className="w-full max-w-[430px] rounded-2xl border border-line bg-white shadow-xl overflow-hidden">
            <div className="px-5 pt-4 pb-3 border-b border-line">
              <div className="text-[14px] font-medium text-ink">有未保存的修改</div>
              <div className="text-[11px] text-sub mt-0.5">关闭弹窗后当前填写内容将丢失</div>
            </div>
            <div className="px-5 py-4 text-[12.5px] leading-relaxed text-ink">
              {modal?.mode === "edit" && modal.edit.kind === "product"
                ? `产品 / 服务「${modal.edit.draft.name.trim() || "未命名"}」还有未保存的修改；`
                : modal?.mode === "edit" && modal.edit.kind === "extended"
                  ? "「扩展信息」还有未保存的修改；"
                  : "「基础信息」还有未保存的修改；"}
              确定放弃并关闭吗？
            </div>
            <div className="px-5 pb-4 flex items-center justify-end gap-2 flex-wrap">
              <button type="button" onClick={() => setConfirmClose(false)} className="btn-ghost h-8 text-[12px]">
                继续编辑
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClose(false);
                  closeModal();
                }}
                className="btn-primary h-8 text-[12px]"
              >
                放弃修改并关闭
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
