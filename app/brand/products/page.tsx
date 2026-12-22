"use client";

import Link from "next/link";
import { useState } from "react";
import { useData } from "@/components/DataProvider";
import { Chip, PageHeader, SectionCard, Td } from "@/components/ui";
import { isFilled } from "@/lib/kb";

export default function ProductsPage() {
  const { state } = useData();
  const [selId, setSelId] = useState<string | null>(null);

  if (!state) return <div className="py-24 text-center text-[13px] text-sub">加载中…</div>;

  const sel = selId ?? state.products[0]?.id ?? "";
  const cur = state.products.find((p) => p.id === sel) ?? state.products[0];

  return (
    <div>
      <PageHeader
        title="产品与参数"
        desc="产品页的结构化参数，是 AI 回答「核心参数是多少」「有哪些型号」这类问题的唯一可靠来源。参数缺失会直接体现为品牌层错答；需要修改请回到品牌知识库编辑。"
        actions={
          <>
            <Link href="/brand?tab=products" className="btn-ghost h-8">
              ← 返回品牌知识库
            </Link>
            <Link href="/brand?tab=products" className="btn-primary h-8">
              编辑产品与服务
            </Link>
          </>
        }
      />

      {!cur ? (
        <div className="card p-10 text-center">
          <div className="text-[13px] text-ink">还没有产品或服务</div>
          <p className="text-[12px] text-sub mt-1.5">到品牌知识库的「产品与服务」中添加第一个产品，或导入 Excel 模板。</p>
          <Link href="/brand?tab=products" className="btn-primary h-8 mt-4">
            去添加
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-4 resp-3">
            {state.products.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelId(p.id)}
                className={`card text-left p-4 transition-all ${sel === p.id ? "ring-2 ring-brand/40 border-brand" : "hover:border-[#C9D4E8]"}`}
              >
                <div className="flex items-start justify-between">
                  <div className="w-11 h-11 rounded-lg bg-brand-soft flex items-center justify-center shrink-0">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1F4FD8" strokeWidth="1.6" strokeLinecap="round">
                      <rect x="3" y="5" width="18" height="14" rx="2" />
                      <path d="M8 12h3M15 10v4M13 12h4" />
                    </svg>
                  </div>
                  <div className="flex items-center gap-1">
                    {p.kind === "service" ? <Chip tone="purple">服务</Chip> : null}
                    <Chip tone={p.certStatus === "pending" ? "amber" : "green"}>{p.certStatus === "pending" ? "编号待补" : "编号已录"}</Chip>
                  </div>
                </div>
                <div className="mt-3 text-[14px] font-medium text-ink">{p.name}</div>
                {(p.aliases ?? []).length ? (
                  <div className="text-[11px] text-sub mt-0.5 truncate" title={(p.aliases ?? []).join("、")}>
                    别名：{(p.aliases ?? []).join("、")}
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {(p.models ?? []).length ? (
                    (p.models ?? []).map((m) => (
                      <span key={m} className="chip bg-canvas text-[#475569] border border-line font-num">
                        {m}
                      </span>
                    ))
                  ) : (
                    <span className="text-[11px] text-[#B0B8C4]">规格型号待填写</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1 mt-2.5">
                  {p.highlights.slice(0, 2).map((h) => (
                    <span key={h} className="chip bg-canvas text-[#5A6675]">
                      {h}
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-4 mt-3 pt-3 border-t border-line text-[11px] text-sub">
                  <span>{p.specCount} 项参数</span>
                  <span>{p.questionCount} 题关联</span>
                  <span className="ml-auto text-brand">查看 →</span>
                </div>
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-4">
            {cur.summary || cur.details ? (
              <SectionCard
                title={`${cur.name} · 产品说明`}
                sub={[
                  (cur.aliases ?? []).length ? `别名：${(cur.aliases ?? []).join("、")}` : "",
                  (cur.models ?? []).join("、"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              >
                {cur.summary ? <p className="text-[13px] text-ink leading-relaxed">{cur.summary}</p> : null}
                {cur.details ? (
                  <p className="text-[12px] text-sub mt-2 leading-relaxed whitespace-pre-line">{cur.details}</p>
                ) : null}
                {cur.highlights.length ? (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {cur.highlights.map((h) => (
                      <span key={h} className="chip bg-canvas text-[#5A6675]">
                        {h}
                      </span>
                    ))}
                  </div>
                ) : null}
              </SectionCard>
            ) : null}

            <SectionCard
              title={`${cur.name} · 技术参数`}
              sub={`${(cur.models ?? []).length ? (cur.models ?? []).join("、") : "未填型号"} · 共 ${cur.specs.length} 项`}
              right={
                <>
                  <Chip tone="gray">结构化</Chip>
                  {isFilled(cur.certNo) ? (
                    <span className="text-[11px] text-sub">
                      许可编号：<span className="font-num text-ink">{cur.certNo}</span>
                    </span>
                  ) : null}
                  <Link href="/brand?tab=products" className="btn-ghost h-7 text-[12px]">
                    编辑参数
                  </Link>
                </>
              }
              bodyClass="p-0 overflow-x-auto"
            >
              {cur.specs.length ? (
                <table className="w-full min-w-[440px]">
                  <tbody>
                    {cur.specs.map((s, i) => (
                      <tr key={`${s.key}-${i}`} className={`border-b border-line last:border-0 ${i % 2 ? "bg-[#FCFDFE]" : ""}`}>
                        <Td className="text-sub w-[180px]">{s.key}</Td>
                        <Td>{isFilled(s.value) ? s.value : <span className="text-[#B0B8C4]">待填写</span>}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="px-5 py-8 text-center text-[12px] text-sub">
                  暂无参数，<Link href="/brand?tab=products" className="text-brand hover:underline">去品牌知识库补充</Link>
                </div>
              )}
            </SectionCard>
          </div>
        </>
      )}
    </div>
  );
}
