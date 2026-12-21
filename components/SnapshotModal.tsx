"use client";

import { useEffect, useState } from "react";
import type { Snapshot } from "@/lib/view";
import RichText from "./RichText";
import { Chip } from "./ui";

const TYPE_LABEL: Record<string, string> = {
  brand: "品牌认知",
  product: "产品认知",
  scene: "场景认知",
};

export default function SnapshotModal({
  snap,
  engineName,
  onClose,
}: {
  snap: Snapshot | null;
  engineName?: string;
  onClose: () => void;
}) {
  const [sharing, setSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [shareErr, setShareErr] = useState("");
  useEffect(() => {
    setShareUrl("");
    setShareErr("");
    setSharing(false);
  }, [snap?.id]);
  useEffect(() => {
    if (!snap) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [snap, onClose]);

  if (!snap) return null;

  const cites = snap.citations?.length
    ? snap.citations
    : snap.cited.map((d) => ({ url: `https://${d}`, title: d, domain: d }));

  const share = async () => {
    if (sharing) return;
    setSharing(true);
    setShareErr("");
    try {
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshotId: snap.id }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error || "生成分享链接失败");
      const url = `${window.location.origin}${j.path}`;
      setShareUrl(url);
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        /* 剪贴板不可用时可在输入框里手动复制 */
      }
    } catch (e) {
      setShareErr((e as Error).message || "生成分享链接失败");
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-[#0F172A]/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative bg-white rounded-2xl w-full max-w-[880px] max-h-[88vh] flex flex-col shadow-2xl border border-line overflow-hidden">
        {/* 头部 */}
        <div className="px-6 pt-5 pb-4 border-b border-line shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2 flex-wrap">
              <Chip tone="blue">序号 {snap.seq ?? snap.qid}</Chip>
              <Chip tone="gray">{TYPE_LABEL[snap.type] ?? snap.type}</Chip>
              <Chip tone="purple">{engineName || snap.engine}</Chip>
              <span className="text-[11px] text-sub">{snap.at}</span>
            </div>
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-lg text-sub hover:bg-canvas hover:text-ink flex items-center justify-center shrink-0"
              aria-label="关闭"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <h3 className="text-[16px] font-medium text-ink mt-3 leading-snug">{snap.question}</h3>
          <div className="flex items-center gap-2 mt-2.5 flex-wrap">
            {snap.mentioned ? <Chip tone="green">提及本品牌{snap.rank ? ` · 位次 #${snap.rank}` : ""}</Chip> : <Chip tone="red">未提及本品牌</Chip>}
            <Chip tone="gray">引用 {cites.length} 个信源</Chip>
          </div>
          {snap.mentioned && snap.brandOrder?.length ? (
            <div className="mt-2.5 rounded-lg border border-line bg-[#FAFBFD] px-3 py-2">
              <div className="text-[10px] text-sub mb-1.5">
                位次判定依据：按回答中所有品牌（本品牌 / 已收录竞品 / 未收录但可识别的品牌）首次出现顺序排序，当前第 {(snap.brandOrder.findIndex((x) => x.isSelf) + 1) || (snap.rank ?? "—")} 位
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {snap.brandOrder.slice(0, Math.max(1, snap.brandOrder.findIndex((x) => x.isSelf) + 1)).map((b, i) => (
                  <span
                    key={`${b.name}-${i}`}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] leading-tight ${
                      b.isSelf
                        ? "bg-brand text-white font-medium"
                        : b.known
                          ? "bg-white border border-line text-[#475569]"
                          : "bg-[#FFF7E8] border border-[#F3D9B1] text-[#8A5A00]"
                    }`}
                    title={b.isSelf ? "本品牌" : b.known ? "已收录竞品" : "未收录品牌（仍计入位次）"}
                  >
                    <span className="font-num opacity-70">{i + 1}</span>
                    {b.name}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {/* 正文 */}
        <div className="px-6 py-5 overflow-y-auto flex-1">
          <div className="text-[11px] text-sub mb-2 tracking-wide">平台回复原文</div>
          <div className="rounded-xl bg-[#FAFBFD] border border-line p-4 text-[13px] leading-[1.85] text-[#1E293B]">
            <RichText text={snap.answer || "（无正文）"} citations={cites} />
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between mb-2">
              <div className="text-[11px] text-sub tracking-wide">引用信源（点击直达原站）</div>
              <span className="text-[10px] text-[#B0B8C4]">按模型引用顺序</span>
            </div>
            {cites.length ? (
              <div className="space-y-1.5">
                {cites.map((c, i) => (
                  <a
                    key={`${c.url}-${i}`}
                    href={c.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-3 px-3 py-2 rounded-lg border border-line hover:border-[#C9D4E8] hover:bg-[#FCFDFE] transition-colors group"
                  >
                    <span className="w-5 h-5 rounded-md bg-canvas text-[10px] text-sub flex items-center justify-center shrink-0">{i + 1}</span>
                    <span className="text-[12px] font-medium text-ink shrink-0">{c.domain}</span>
                    <span className="text-[11px] text-sub truncate flex-1">{c.title || c.url}</span>
                    <span className="text-[11px] text-brand opacity-0 group-hover:opacity-100 shrink-0">打开 ↗</span>
                  </a>
                ))}
              </div>
            ) : (
              <div className="text-[12px] text-sub rounded-lg bg-canvas px-3 py-2.5">本次回答没有给出引用来源。</div>
            )}
          </div>
        </div>

        {/* 底部 */}
        <div className="px-6 py-3 border-t border-line bg-[#FAFBFD] flex items-center justify-between gap-2 flex-wrap shrink-0">
          <span className="text-[11px] text-sub">
            模型 <span className="font-num text-[#475569]">{snap.engine}</span> · 原样留存，未做任何改写
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            {shareUrl ? (
              <span className="flex items-center gap-1.5">
                <input
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-8 w-[240px] max-w-[40vw] px-2 rounded-lg border border-line bg-white text-[11px] text-sub"
                  title="公开快照链接（可复制）"
                />
                <span className="text-[10px] text-[#0E9F6E]">已生成</span>
              </span>
            ) : null}
            {shareErr ? <span className="text-[10.5px] text-rise">{shareErr}</span> : null}
            <button onClick={() => void share()} disabled={sharing} className="btn-ghost h-8 px-3 text-[12px] disabled:opacity-50">
              {sharing ? "生成中…" : shareUrl ? "复制链接" : "分享快照"}
            </button>
            <button onClick={onClose} className="btn-ghost h-8 px-4 text-[12px]">
              关闭
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
