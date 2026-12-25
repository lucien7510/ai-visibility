"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { useData } from "@/components/DataProvider";
import { Card, Chip, PageHeader, SectionCard } from "@/components/ui";
import PlatformLogo from "@/components/PlatformLogo";
import { extOf } from "@/lib/upload-limits";
import { ARTICLE_LIMITS } from "@/lib/article-limits";

const DEFAULT_PROMPT = "请严格根据品牌知识库生成，禁止幻觉。生成文字中的配图只能从知识库中获取，或使用知识库图片按要求生成。";
/** 本地记住上次选择的模型，下次打开默认沿用 */
const ENGINE_STORAGE_KEY = "geo.article.engineId";

/** 判断素材地址是否为视频（用于决定渲染成 <video> 还是 <img>） */
function isVideoSrc(src: string): boolean {
  return /\.(mp4|webm|mov|ogg|m4v)([?#]|$)/i.test(src);
}

/**
 * 把文章里的配图 / 视频标记转成真正可显示的地址：
 * 1) ![说明](文件名) —— 文件名换成知识库里记录的可访问 URL
 * 2) 「配图建议：文件名」/「视频建议：文件名」文本行 —— 转成 Markdown 标记
 * 找不到对应文件的标记保持原样，避免出现破图。
 */
function enrichArticleMedia(text: string, imageUrl: Map<string, string>): string {
  if (!text || !imageUrl.size) return text;

  const lookup = (raw: string): string | undefined => {
    const cleaned = raw.trim().replace(/^["'`]|["'`]$/g, "");
    const direct = imageUrl.get(cleaned);
    if (direct) return direct;
    const base = cleaned.split("/").pop() || cleaned;
    if (imageUrl.has(base)) return imageUrl.get(base);
    const noExt = base.replace(/\.[a-zA-Z0-9]+$/, "");
    for (const [name, url] of imageUrl) {
      if (name.replace(/\.[a-zA-Z0-9]+$/, "") === noExt) return url;
    }
    return undefined;
  };

  let out = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (full, alt: string, src: string) => {
    const url = lookup(src);
    return url ? `![${alt}](${url})` : full;
  });

  out = out
    .split("\n")
    .map((line) => {
      const m = line.match(/^\s*(?:\*\*)?(配图建议|视频建议|配图|视频)(?:\*\*)?[：:]\s*(.+)$/);
      if (!m) return line;
      const desc = m[2].trim();
      const parts = [desc, ...desc.split(/[：:，,；;|]/).map((s) => s.trim())];
      for (const part of parts) {
        const url = lookup(part);
        if (url) return `![${desc}](${url})`;
      }
      return line;
    })
    .join("\n");

  return out;
}

const markdownComponents: Components = {
  img: ({ alt, src }) => {
    const url = typeof src === "string" ? src : "";
    if (url && isVideoSrc(url)) {
      return (
        <figure className="my-5">
          <video
            src={url}
            controls
            playsInline
            preload="metadata"
            data-media-name={alt || ""}
            className="w-full max-h-[420px] rounded-lg border border-line bg-black block mx-auto"
          />
          {alt ? <figcaption className="mt-2 text-center text-[12px] text-sub">{alt}</figcaption> : null}
        </figure>
      );
    }
    return (
      <figure className="my-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={alt || "配图"} className="max-w-full rounded-lg border border-line mx-auto block" />
        {alt ? <figcaption className="mt-2 text-center text-[12px] text-sub">{alt}</figcaption> : null}
      </figure>
    );
  },
};

type MediaKindChoice = "image" | "video";
type MediaRef = { name: string; url: string; note: string; from: string; kind: MediaKindChoice };

export default function ArticlesPage() {
  const { state } = useData();
  const [systemPrompt, setSystemPrompt] = useState(DEFAULT_PROMPT);
  /** 系统提示词默认只读展示，点「修改」进入编辑态，点「保存」才生效 */
  const [editingPrompt, setEditingPrompt] = useState(false);
  const [promptDraft, setPromptDraft] = useState(DEFAULT_PROMPT);
  const [productIds, setProductIds] = useState<string[]>([]);
  const [questionIds, setQuestionIds] = useState<string[]>([]);
  const [engineId, setEngineId] = useState<string>("");
  const [topic, setTopic] = useState("");
  const [mediaRefs, setMediaRefs] = useState<MediaRef[]>([]);
  const [mediaTab, setMediaTab] = useState<MediaKindChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; engine?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const paperRef = useRef<HTMLDivElement>(null);

  const products = state?.products ?? [];
  const questions = state?.questions ?? [];
  const platforms = useMemo(
    () => (state?.platforms ?? []).filter((p) => p.configured && p.enabled),
    [state]
  );

  // 知识库中所有图片 / 视频的「文件名 → 可访问 URL」，用于把文章里的素材标记渲染成真图 / 播放器
  // 来源：产品图片 + 品牌宣传资料里的图片 / 视频
  const brandImages = useMemo(
    () => state?.brand?.assets?.filter((a) => a.kind === "image") ?? [],
    [state]
  );
  const brandVideos = useMemo(
    () => state?.brand?.assets?.filter((a) => a.kind === "video") ?? [],
    [state]
  );
  const mediaUrlByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      for (const img of p.images ?? []) {
        if (img?.name && img?.url) map.set(img.name, img.url);
      }
    }
    for (const img of brandImages) {
      if (img?.name && img?.url) map.set(img.name, img.url);
    }
    for (const v of brandVideos) {
      if (v?.name && v?.url) map.set(v.name, v.url);
    }
    return map;
  }, [products, brandImages, brandVideos]);

  // 可引用的素材列表（去重）：选中产品自带的图片 + 品牌宣传资料图片 / 视频（无需选产品，始终可选）
  const availableMedia = useMemo(() => {
    const map = new Map<string, MediaRef>();
    for (const p of products.filter((x) => productIds.includes(x.id))) {
      for (const img of p.images ?? []) {
        if (img?.name && img?.url && !map.has(img.name)) {
          map.set(img.name, { name: img.name, url: img.url, note: "", from: p.name, kind: "image" });
        }
      }
    }
    for (const img of brandImages) {
      if (img?.name && img?.url && !map.has(img.name)) {
        map.set(img.name, {
          name: img.name,
          url: img.url,
          note: "",
          from: img.category ? `品牌 · ${img.category}` : "品牌资料",
          kind: "image",
        });
      }
    }
    for (const v of brandVideos) {
      if (v?.name && v?.url && !map.has(v.name)) {
        map.set(v.name, {
          name: v.name,
          url: v.url,
          note: "",
          from: v.category ? `品牌 · ${v.category}` : "品牌视频",
          kind: "video",
        });
      }
    }
    return Array.from(map.values());
  }, [products, productIds, brandImages, brandVideos]);

  const imageItems = useMemo(() => availableMedia.filter((m) => m.kind === "image"), [availableMedia]);
  const videoItems = useMemo(() => availableMedia.filter((m) => m.kind === "video"), [availableMedia]);
  const activeTab: MediaKindChoice = mediaTab ?? (imageItems.length ? "image" : "video");
  const tabItems = activeTab === "image" ? imageItems : videoItems;
  const selectedMedia = mediaRefs;

  // 产品变化时，清掉不再可选的素材引用
  useEffect(() => {
    const names = new Set(availableMedia.map((i) => i.name));
    setMediaRefs((prev) => prev.filter((i) => names.has(i.name)));
  }, [availableMedia]);

  // 默认沿用上次选择的模型；没有记录或记录已失效时回退到第一个可用引擎
  useEffect(() => {
    if (!platforms.length) return;
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(ENGINE_STORAGE_KEY);
    } catch {
      saved = null;
    }
    const next =
      (saved && platforms.some((p) => p.id === saved) ? saved : null) ??
      (engineId && platforms.some((p) => p.id === engineId) ? engineId : null) ??
      platforms[0].id;
    if (next !== engineId) setEngineId(next);
  }, [platforms, engineId]);

  const chooseEngine = (id: string) => {
    setEngineId(id);
    try {
      window.localStorage.setItem(ENGINE_STORAGE_KEY, id);
    } catch {
      /* 存不了就只在本次会话生效 */
    }
  };

  // 系统提示词修改弹窗：Esc 关闭
  useEffect(() => {
    if (!editingPrompt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditingPrompt(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editingPrompt]);

  const toggle = (id: string, list: string[], set: (v: string[]) => void) => {
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const toggleMedia = (item: MediaRef) => {
    setMediaRefs((prev) =>
      prev.some((i) => i.name === item.name)
        ? prev.filter((i) => i.name !== item.name)
        : [...prev, { ...item, note: "" }]
    );
  };

  const generate = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    setCopied(false);
    try {
      const res = await fetch("/api/articles/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemPrompt,
          productIds,
          questionIds,
          engineId: engineId || undefined,
          topic: topic.trim() || undefined,
          images: mediaRefs.filter((i) => i.kind === "image").map((i) => ({ name: i.name, note: i.note.trim() || undefined })),
          videos: mediaRefs.filter((i) => i.kind === "video").map((i) => ({ name: i.name, note: i.note.trim() || undefined })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data?.error ?? "生成失败");
        return;
      }
      setResult({ text: data.text, engine: data.engine?.name });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("复制失败，请手动选中文本复制");
    }
  };

  const articleTitle = useMemo(
    () => result?.text.split("\n").find((l) => /^#+\s*\S/.test(l))?.replace(/^#+\s*/, "").trim().slice(0, 40) || "文章",
    [result]
  );

  const downloadMd = () => {
    if (!result) return;
    const blob = new Blob([result.text], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${articleTitle}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = async () => {
    if (!result || !paperRef.current || exportingPdf) return;
    setExportingPdf(true);
    setError(null);
    try {
      // 仅在点击时加载，避免 SSR 与首屏体积问题
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);
      // 等待文章内所有配图加载完成，否则 PDF 里会出现空白
      const images = Array.from(paperRef.current.querySelectorAll("img"));
      await Promise.all(
        images.map(
          (img) =>
            img.complete && img.naturalWidth > 0
              ? Promise.resolve()
              : new Promise<void>((resolve) => {
                  img.onload = () => resolve();
                  img.onerror = () => resolve();
                  setTimeout(resolve, 8000); // 超时兜底，避免卡死
                })
        )
      );
      // html2canvas 截不到 <video> 画面，导出时临时替换为占位块，导完立即还原
      const videoEls = Array.from(paperRef.current.querySelectorAll("video"));
      const restores: (() => void)[] = [];
      for (const v of videoEls) {
        const ph = document.createElement("div");
        ph.className = "my-5 rounded-lg border border-line bg-[#F1F5F9] px-4 py-8 text-center text-[12px] text-sub";
        ph.textContent = `▶ 视频：${v.getAttribute("data-media-name") || v.getAttribute("src") || ""}`;
        v.parentElement?.insertBefore(ph, v);
        const prevDisplay = v.style.display;
        v.style.display = "none";
        restores.push(() => {
          ph.remove();
          v.style.display = prevDisplay;
        });
      }
      let canvas: HTMLCanvasElement;
      try {
        canvas = await html2canvas(paperRef.current, {
          scale: 2,
          backgroundColor: "#ffffff",
          useCORS: true,
          logging: false,
        });
      } finally {
        restores.forEach((fn) => fn());
      }
      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 10;
      const usableW = pageW - margin * 2;
      const imgH = (canvas.height * usableW) / canvas.width;
      const imgData = canvas.toDataURL("image/png");

      // 按 A4 可用高度分页，逐页裁切同一张长图
      let offset = 0;
      let page = 0;
      while (offset < imgH) {
        if (page > 0) pdf.addPage();
        pdf.addImage(imgData, "PNG", margin, margin - offset, usableW, imgH);
        offset += pageH - margin * 2;
        page += 1;
      }
      pdf.save(`${articleTitle}.pdf`);
    } catch (e) {
      setError(e instanceof Error ? `PDF 导出失败：${e.message}` : "PDF 导出失败");
    } finally {
      setExportingPdf(false);
    }
  };

  if (!state) return <div className="py-24 text-center text-[13px] text-sub">加载中…</div>;

  const canGenerate = !busy && !!systemPrompt.trim() && platforms.length > 0;

  return (
    <div>
      <PageHeader
        title="文章生成"
        desc="基于品牌知识库（含已确认事实、产品/服务、问题场景与配图）调用模型生成文章。所有内容严格来自知识库，不编造事实。"
        actions={
          <button type="button" className="btn-primary" onClick={() => void generate()} disabled={!canGenerate}>
            {busy ? "生成中…" : "生成文章"}
          </button>
        }
      />

      {!platforms.length ? (
        <Card className="mb-4">
          <div className="p-4 text-[13px] text-sub">
            未检测到已配置且启用的模型平台。请先到「系统设置」配置 API Key 并启用至少一个平台。
          </div>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        {/* 左：配置区 */}
        <div className="xl:col-span-2 space-y-4">
          <SectionCard title="生成模型" bodyClass="px-5 py-3">
            <select className="inp" value={engineId} onChange={(e) => chooseEngine(e.target.value)}>
              {platforms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.model}
                </option>
              ))}
            </select>
          </SectionCard>

          <SectionCard title="生成要求" sub="系统提示词约束 AI 输出边界；补充要求说明本次写作主题与侧重">
            <div className="p-5 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="inp-lbl !mb-0">主题 / 补充要求（可选）</label>
                  <span className={`text-[11px] ${topic.length > ARTICLE_LIMITS.topicChars ? "text-red-600" : "text-sub"}`}>
                    {topic.length}/{ARTICLE_LIMITS.topicChars}
                  </span>
                </div>
                <textarea
                  className="inp-area h-[150px] resize-none overflow-y-auto"
                  value={topic}
                  maxLength={ARTICLE_LIMITS.topicChars}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="如：面向企业采购负责人，突出性价比与售后响应"
                />
              </div>
              <div>
                <label className="inp-lbl !mb-0 block">系统提示词</label>
                <div className="relative rounded-lg border border-line bg-canvas px-3 py-2 pr-14 text-[12px] text-ink leading-relaxed whitespace-pre-wrap break-words min-h-[44px]">
                  {systemPrompt}
                  <button
                    type="button"
                    className="absolute top-1.5 right-2 text-[11px] text-brand hover:underline bg-canvas pl-1"
                    onClick={() => {
                      setPromptDraft(systemPrompt);
                      setEditingPrompt(true);
                    }}
                  >
                    修改
                  </button>
                </div>
                <p className="text-[11px] text-sub mt-2 leading-relaxed">
                  默认：{DEFAULT_PROMPT} 生成时还会附加「仅使用已确认事实、不得编造、避免绝对化用语」等硬性要求。
                </p>
              </div>
            </div>
          </SectionCard>

          <SectionCard title="生成范围" sub="选择要纳入文章的产品/服务与问题场景；不选则默认全部知识库">
            <div className="p-5 space-y-5">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[12px] font-medium text-ink">产品 / 服务</label>
                  <span className="text-[11px] text-sub">已选 {productIds.length} / {products.length}</span>
                </div>
                {products.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {products.map((p) => {
                      const on = productIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => toggle(p.id, productIds, setProductIds)}
                          className={`chip border transition-colors ${
                            on ? "border-[#B9C8F5] bg-brand-soft text-brand" : "border-line bg-white text-ink hover:bg-canvas"
                          }`}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-sub">知识库暂无产品/服务，文章将仅基于品牌基础信息生成。</p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[12px] font-medium text-ink">目标问题</label>
                  <span className="text-[11px] text-sub">已选 {questionIds.length} / {questions.length}</span>
                </div>
                {questions.length ? (
                  <div className="max-h-[220px] overflow-auto space-y-1 pr-1">
                    {questions.map((q) => {
                      const on = questionIds.includes(q.id);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => toggle(q.id, questionIds, setQuestionIds)}
                          className={`w-full text-left flex items-start gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                            on ? "border-[#B9C8F5] bg-brand-soft/50" : "border-line bg-white hover:bg-canvas"
                          }`}
                        >
                          <span
                            className={`mt-0.5 w-3.5 h-3.5 rounded-[4px] border flex items-center justify-center shrink-0 ${
                              on ? "bg-brand border-brand text-white" : "border-[#CBD5E1]"
                            }`}
                          >
                            {on ? "✓" : ""}
                          </span>
                          <span className="text-[12px] text-ink leading-snug">{q.text}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-sub">暂无问题集，可跳过。</p>
                )}
              </div>

              {availableMedia.length ? (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-[12px] font-medium text-ink">配图 / 视频引用</label>
                    <span className="text-[11px] text-sub">
                      已选
                      {selectedMedia.filter((i) => i.kind === "image").length
                        ? ` ${selectedMedia.filter((i) => i.kind === "image").length} 张图片`
                        : ""}
                      {selectedMedia.filter((i) => i.kind === "image").length && selectedMedia.filter((i) => i.kind === "video").length ? " · " : ""}
                      {selectedMedia.filter((i) => i.kind === "video").length
                        ? `${selectedMedia.filter((i) => i.kind === "video").length} 个视频`
                        : ""}
                      {!selectedMedia.length ? " 0" : ""}
                    </span>
                  </div>

                  {/* 类型分页：选图片只看图片，选视频只看视频 */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="inline-flex rounded-lg border border-line bg-[#F8FAFC] p-0.5" role="tablist" aria-label="引用素材类型">
                      {(["image", "video"] as const).map((k) => {
                        const n = k === "image" ? imageItems.length : videoItems.length;
                        const active = activeTab === k;
                        return (
                          <button
                            key={k}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setMediaTab(k)}
                            className={`h-7 px-2.5 rounded-md text-[12px] transition-colors ${
                              active ? "bg-white text-ink font-medium shadow-sm" : "text-sub hover:text-ink"
                            }`}
                          >
                            {k === "image" ? "图片" : "视频"}
                            <span className="ml-1 text-[11px] text-[#94A3B8] font-num">{n}</span>
                          </button>
                        );
                      })}
                    </div>
                    <span className="text-[10px] text-[#94A3B8]">点击缩略图选取</span>
                  </div>

                  {/* 固定高度缩略图区：超出时框内滚动，不撑高整张卡片 */}
                  <div className="mt-2 h-[236px] overflow-y-auto scroll-thin rounded-xl border border-line bg-[#F8FAFC] p-2">
                    {tabItems.length ? (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                        {tabItems.map((item) => {
                          const on = selectedMedia.some((i) => i.name === item.name);
                          const ext = extOf(item.name).replace(".", "").toUpperCase() || (item.kind === "video" ? "VIDEO" : "IMG");
                          return (
                            <button
                              key={item.name}
                              type="button"
                              onClick={() => toggleMedia(item)}
                              title={`${item.name}${item.from ? ` · ${item.from}` : ""}`}
                              aria-pressed={on}
                              className={`relative rounded-lg border bg-white p-1 text-left transition-colors ${
                                on ? "border-brand ring-1 ring-brand/30" : "border-line hover:border-[#B9C8F5]"
                              }`}
                            >
                              <span className="relative block h-[68px] overflow-hidden rounded-md border border-line bg-white">
                                {item.kind === "image" ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={item.url} alt={item.name} className="w-full h-full object-contain" />
                                ) : (
                                  <>
                                    <video src={item.url} muted playsInline preload="metadata" className="w-full h-full object-contain bg-black" />
                                    <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white text-[16px] leading-none pointer-events-none">
                                      ▶
                                    </span>
                                  </>
                                )}
                                <span
                                  className={`absolute top-1 left-1 w-4 h-4 rounded-[4px] border flex items-center justify-center text-[10px] leading-none ${
                                    on ? "bg-brand border-brand text-white" : "bg-white/90 border-[#CBD5E1] text-transparent"
                                  }`}
                                >
                                  ✓
                                </span>
                                <span className="absolute bottom-1 right-1 rounded bg-[#0F172A]/60 px-1 py-0.5 text-[9px] leading-none text-white font-num">
                                  {ext}
                                </span>
                              </span>
                              <span className="mt-1 block text-[10.5px] text-ink truncate">{item.name}</span>
                              <span className="block text-[9.5px] text-[#94A3B8] truncate">{item.from}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center gap-1 text-center px-4">
                        <div className="text-[12px] text-[#94A3B8]">还没有{activeTab === "video" ? "视频" : "图片"}</div>
                        <div className="text-[11px] text-[#B0B8C4]">
                          可在「品牌知识库 → 品牌宣传资料」上传{activeTab === "video" ? "视频" : "图片"}后再引用
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 已选素材的说明（可选）：高度受限、框内滚动 */}
                  {selectedMedia.length ? (
                    <div className="mt-2 max-h-[128px] overflow-y-auto scroll-thin space-y-1.5 pr-1">
                      {selectedMedia.map((item) => (
                        <div key={item.name} className="flex items-center gap-2">
                          <span
                            className={`shrink-0 rounded px-1 py-0.5 text-[9px] leading-none ${
                              item.kind === "video" ? "bg-[#0F172A] text-white" : "bg-brand-soft text-brand"
                            }`}
                          >
                            {item.kind === "video" ? "视频" : "图片"}
                          </span>
                          <span className="text-[11px] text-ink truncate w-[34%] shrink-0" title={item.name}>
                            {item.name}
                          </span>
                          <input
                            className="inp h-7 text-[11px] flex-1 min-w-0"
                            value={item.note}
                            onChange={(e) => {
                              const v = e.target.value;
                              setMediaRefs((prev) => prev.map((i) => (i.name === item.name ? { ...i, note: v } : i)));
                            }}
                            placeholder={item.kind === "video" ? "视频说明（可选，如：产品操作演示）" : "图片说明（可选，如：产品外观图）"}
                          />
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <p className="text-[10.5px] text-sub mt-2">
                    图片以「配图建议：文件名」、视频以单独一行「视频建议：文件名」写入文章；模型不会直接读取素材内容。
                  </p>
                </div>
              ) : null}
            </div>
          </SectionCard>

        </div>

        {/* 右：结果区 */}
        <div className="xl:col-span-3">
          <SectionCard
            title="生成结果"
            sub={result?.engine ? `由 ${result.engine} 生成 · 排版预览` : "生成后在此预览，可复制或导出"}
            right={
              result ? (
                <div className="flex items-center gap-2">
                  <button type="button" className="btn-ghost h-8 text-[12px]" onClick={() => void copy()}>
                    {copied ? "已复制" : "复制"}
                  </button>
                  <button type="button" className="btn-ghost h-8 text-[12px]" onClick={downloadMd}>
                    导出 MD
                  </button>
                  <button
                    type="button"
                    className="btn-primary h-8 text-[12px]"
                    onClick={() => void exportPdf()}
                    disabled={exportingPdf}
                  >
                    {exportingPdf ? "导出中…" : "导出 PDF"}
                  </button>
                </div>
              ) : null
            }
          >
            {error ? (
              <div className="p-5">
                <div className="rounded-lg border border-[#F3C4C0] bg-[#FEF3F2] px-3 py-2.5 text-[12.5px] text-[#B42318]">
                  {error}
                </div>
              </div>
            ) : busy ? (
              <div className="p-10 text-center text-[13px] text-sub">正在生成文章，可能需要 30–120 秒…</div>
            ) : result ? (
              <div className="p-5">
                <div ref={paperRef} className="article-paper rounded-lg border border-line px-6 py-7 md:px-8">
                  <div className="article-body">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                      {enrichArticleMedia(result.text, mediaUrlByName)}
                    </ReactMarkdown>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-10 text-center">
                <div className="text-[13px] text-ink mb-1">尚未生成文章</div>
                <div className="text-[11.5px] text-sub leading-relaxed">
                  在左侧选择模型并设置生成要求与范围后点击「生成文章」。
                  <br />
                  内容严格来自知识库已确认事实，不会编造数据或资质。
                </div>
              </div>
            )}
          </SectionCard>
        </div>
      </div>

      {editingPrompt ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/35 px-4 py-6"
          role="dialog"
          aria-modal="true"
          aria-label="修改系统提示词"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditingPrompt(false);
          }}
        >
          <div className="w-full max-w-[560px] rounded-2xl border border-line bg-white shadow-2xl flex flex-col max-h-[calc(100vh-48px)] my-auto">
            <div className="px-5 py-3.5 border-b border-line flex items-start justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <div className="text-[14px] font-medium text-ink">修改系统提示词</div>
                <div className="text-[11px] text-sub mt-0.5 leading-relaxed">
                  系统提示词置于所有内容之前，用于约束 AI 输出边界
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingPrompt(false)}
                className="btn-ghost h-7 text-[12px] shrink-0"
              >
                关闭
              </button>
            </div>
            <div className="flex-1 overflow-y-auto scroll-thin px-5 py-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] text-sub">系统提示词</span>
                <span className={`text-[11px] ${promptDraft.length > ARTICLE_LIMITS.systemPromptChars ? "text-red-600" : "text-sub"}`}>
                  {promptDraft.length}/{ARTICLE_LIMITS.systemPromptChars}
                </span>
              </div>
              <textarea
                className="inp-area h-[220px] resize-none overflow-y-auto"
                value={promptDraft}
                maxLength={ARTICLE_LIMITS.systemPromptChars}
                onChange={(e) => setPromptDraft(e.target.value)}
                placeholder={DEFAULT_PROMPT}
                autoFocus
              />
              <p className="text-[11px] text-sub mt-2 leading-relaxed">
                默认：{DEFAULT_PROMPT}。点「保存」后生效，生成文章时将使用保存后的内容。
              </p>
            </div>
            <div className="px-5 py-3 border-t border-line bg-[#FAFBFD] flex items-center justify-between gap-2 flex-wrap rounded-b-2xl shrink-0">
              <button
                type="button"
                className="text-[11px] text-brand hover:underline"
                onClick={() => setPromptDraft(DEFAULT_PROMPT)}
              >
                恢复默认
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn-ghost h-7 px-3 text-[11.5px]"
                  onClick={() => setEditingPrompt(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn-primary h-7 px-3 text-[11.5px]"
                  onClick={() => {
                    setSystemPrompt(promptDraft.trim() || DEFAULT_PROMPT);
                    setEditingPrompt(false);
                  }}
                >
                  保存
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
