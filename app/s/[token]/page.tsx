import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import RichText from "@/components/RichText";
import { readDb } from "@/lib/db";
import { buildSharedSnapshot } from "@/lib/share";

export const dynamic = "force-dynamic";

async function load(params: { token: string }) {
  const db = await readDb();
  const link = (db.shareLinks ?? []).find((x) => x.token === params.token);
  if (!link) return null;
  const snap = buildSharedSnapshot(db, link.snapshotId);
  if (!snap) return null;
  return { db, snap };
}

export async function generateMetadata({ params }: { params: { token: string } }): Promise<Metadata> {
  const data = await load(params);
  if (!data) return { title: "快照不存在" };
  return {
    title: `${data.snap.question} - AI 问答快照`,
    description: `${data.snap.engineName} 对「${data.snap.question}」的原始回答快照（${data.snap.at}），引用 ${data.snap.citations.length} 篇资料。`,
  };
}

/**
 * 公开只读快照页：结构参考平台分享页（标题 / 日期 / 提问气泡 / 回答卡片 / 可展开参考资料 / 引用来源）。
 * 所有内容均来自本系统落库的该条回答原文与真实引用，不修改、不补造来源。
 */
export default async function SharedSnapshotPage({ params }: { params: { token: string } }) {
  const data = await load(params);
  if (!data) notFound();
  const { db, snap } = data;
  const brand = db.brand;
  const blogo = brand.logo && String(brand.logo).startsWith("data:image") ? brand.logo : "";
  const cites = snap.citations;
  // 去重后的来源域名（用于回答底部的来源徽标，点击跳到该域名第一条真实引用）
  const domainFirst = new Map<string, { url: string; title: string }>();
  for (const c of cites) {
    const d = c.domain || (() => {
      try {
        return new URL(c.url).hostname.replace(/^www\./, "");
      } catch {
        return "";
      }
    })();
    if (d && !domainFirst.has(d)) domainFirst.set(d, { url: c.url, title: c.title });
  }
  const domains = Array.from(domainFirst.entries());

  const TYPE_LABEL: Record<string, string> = { brand: "品牌认知", product: "产品认知", scene: "场景认知" };

  return (
    <main className="min-h-screen bg-white text-[#0F172A]">
      <div className="mx-auto w-full max-w-[680px] px-4 sm:px-6 py-7 sm:py-11">
        {/* 顶部：品牌 + 标题 + 日期 */}
        <header>
          <div className="flex items-center gap-2">
            {blogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={blogo} alt={brand.shortName || brand.name} className="w-5 h-5 rounded object-contain" />
            ) : (
              <span className="w-5 h-5 rounded bg-[#2F6BFF] text-white text-[10px] flex items-center justify-center font-medium">
                {(brand.shortName || brand.name || "B").slice(0, 1)}
              </span>
            )}
            <span className="text-[11.5px] text-[#64748B]">{brand.shortName || brand.name}</span>
            <span className="text-[10px] text-[#94A3B8]">· AI 可见度问答快照</span>
          </div>
          <h1 className="mt-3 text-[22px] sm:text-[24px] font-semibold leading-snug tracking-tight text-[#0F172A]">
            {snap.question}
          </h1>
          <div className="mt-1.5 text-[11px] text-[#94A3B8]">
            {snap.dateLabel} · AI 生成可能有误，请注意核实
          </div>
        </header>

        <div className="my-6 border-t border-[#EEF1F5]" />

        {/* 用户提问气泡 */}
        <div className="flex justify-end">
          <div className="max-w-[80%] rounded-2xl rounded-tr-md bg-[#2F6BFF] px-4 py-2.5 text-[13.5px] leading-relaxed text-white shadow-sm">
            {snap.question}
          </div>
        </div>

        {/* AI 回答卡片 */}
        <section className="mt-4 rounded-2xl bg-[#F6F7F9] px-4 sm:px-5 py-4 sm:py-5">
          {/* 可展开参考资料（真实引用列表） */}
          {cites.length ? (
            <details className="group mb-3">
              <summary className="flex items-center gap-1.5 cursor-pointer select-none list-none text-[11.5px] text-[#64748B] hover:text-[#334155]">
                <span>
                  引用 {cites.length} 篇资料{domains.length ? ` · ${domains.length} 个网站` : ""}
                </span>
                <span className="text-[10px] transition-transform group-open:rotate-180">▾</span>
              </summary>
              <div className="mt-2 rounded-xl bg-white/80 border border-[#EAEDF2] p-2">
                {domains.length ? (
                  <div className="px-1.5 pb-1.5 pt-0.5 text-[10.5px] text-[#94A3B8] flex flex-wrap gap-x-2 gap-y-0.5">
                    {domains.slice(0, 6).map(([d]) => (
                      <span key={d}>{d}</span>
                    ))}
                  </div>
                ) : null}
                <ol className="max-h-[260px] overflow-y-auto scroll-thin space-y-0.5">
                  {cites.map((c, i) => (
                    <li key={`${c.url}-${i}`}>
                      <a
                        href={c.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-[#F3F6FB] group/link"
                      >
                        <span className="text-[11px] font-num text-[#94A3B8] w-4 text-right shrink-0 mt-0.5">
                          {i + 1}
                        </span>
                        <span className="min-w-0 flex-1 text-[11.5px] leading-snug text-[#2F5BCC] group-hover/link:underline">
                          <span className="line-clamp-1">{c.title || c.url}</span>
                          <span className="block text-[10px] text-[#94A3B8] truncate mt-0.5 no-underline">
                            {c.domain || c.url}
                          </span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            </details>
          ) : (
            <div className="mb-3 text-[11.5px] text-[#94A3B8]">本次回答未返回引用信源</div>
          )}

          <RichText text={snap.answer} citations={cites} className="text-[#1E293B]" />

          {/* 来源域名徽标（真实引用域名，点击打开原网页） */}
          {domains.length ? (
            <div className="mt-4 pt-3 border-t border-[#E6E9EF] flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] text-[#94A3B8] mr-0.5">引用来源</span>
              {domains.slice(0, 10).map(([d, v]) => (
                <a
                  key={d}
                  href={v.url}
                  target="_blank"
                  rel="noreferrer"
                  title={v.title || d}
                  className="inline-flex items-center h-[21px] px-2 rounded-full bg-white border border-[#E3E8F0] text-[10.5px] text-[#475569] hover:border-[#B9C8F5] hover:text-[#2F5BCC]"
                >
                  {d}
                </a>
              ))}
              {domains.length > 10 ? <span className="text-[10px] text-[#B0B8C4]">+{domains.length - 10}</span> : null}
            </div>
          ) : null}

          <div className="mt-3 pt-2.5 border-t border-[#E6E9EF] flex items-center justify-between gap-2 flex-wrap text-[10.5px] text-[#94A3B8]">
            <span>
              回答平台 <span className="text-[#64748B]">{snap.engineName}</span>
              {snap.model ? (
                <>
                  {" "}
                  · <span className="font-num">{snap.model}</span>
                </>
              ) : null}
            </span>
            <span>
              {TYPE_LABEL[snap.type] ?? snap.type} · 原样留存，未做改写
              {snap.mentioned ? ` · 提及本品牌${snap.rank ? ` #${snap.rank}` : ""}` : " · 未提及本品牌"}
            </span>
          </div>
        </section>

        {/* 底部行动按钮 */}
        <div className="mt-5 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#2F6BFF] text-white text-[12.5px] font-medium hover:bg-[#255CE0] transition-colors"
          >
            查看完整诊断
            <span aria-hidden>→</span>
          </Link>
          <span className="text-[10.5px] text-[#94A3B8]">快照时间 {snap.at}（北京时间）</span>
        </div>

        <footer className="mt-8 text-[10.5px] leading-relaxed text-[#94A3B8]">
          本页由 AI 可见度分析系统按该平台回答原文生成，仅展示这一条问答快照与真实引用信源；AI 生成内容可能不准确，请以原始网页与官方信息为准。
        </footer>
      </div>
    </main>
  );
}
