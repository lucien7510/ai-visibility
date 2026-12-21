"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import EChart from "@/components/EChart";
import EmptyState from "@/components/EmptyState";
import { PlatformLogos } from "@/components/PlatformLogo";
import { useData } from "@/components/DataProvider";
import { Card, Chip, Kpi, PageHeader, Progress, SectionCard } from "@/components/ui";
import { buildActions } from "@/lib/actions";
import { fmtCST } from "@/lib/view";

const axisText = { color: "#94A3B8", fontSize: 11 };
const splitLine = { lineStyle: { color: "#F1F4F8", type: "dashed" as const } };

const gradeTone: Record<string, string> = {
  优秀: "green",
  良好: "blue",
  及格: "amber",
  较差: "red",
};
const dimTone: Record<string, string> = {
  V: "#1F4FD8",
  F: "#0E9F6E",
  C: "#7C6CE0",
  S: "#E8A33D",
};
const dimHint: Record<string, string> = {
  V: "AI 到底提没提我、排第几",
  F: "AI 能不能抓到、读懂、验证我",
  C: "和竞品比，AI 更愿意推荐谁",
  S: "AI 说的关于我的话，准不准、好不好",
};

export default function OverviewPage() {
  const { state, loading } = useData();
  const [openDim, setOpenDim] = useState<string | null>(null);
  /** 趋势图视角：评分（AIVO + 提及率） / 资产（信源 + 官网曝光 + 提及率） */
  const [trendMode, setTrendMode] = useState<"score" | "assets">("score");

  const trendOption = useMemo(() => {
    const t = state?.trend ?? [];
    const cstIso = (iso: string) => {
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? iso : new Date(d.getTime() + 8 * 3600 * 1000).toISOString();
    };
    const dates = t.map((x) => (x.at ? cstIso(x.at).slice(0, 10) : x.period));
    /** 跨自然年：坐标标签带年份；多年累计较多时按月标注（YYYY-MM）避免拥挤 */
    const crossYear = new Set(dates.map((d) => d.slice(0, 4))).size > 1;
    const many = t.length > 48;
    const hasSameDay = new Set(dates).size < dates.length;
    const labels = t.map((x, i) => {
      const s = x.at ? cstIso(x.at) : `${dates[i]}T00:00:00.000Z`;
      const main = crossYear
        ? many
          ? s.slice(0, 7)
          : `${s.slice(2, 4)}-${s.slice(5, 10)}`
        : s.slice(5, 10);
      // 同一天多轮诊断时补充时刻，避免横轴出现重复日期难以区分
      if (hasSameDay && !many && s.length > 10) return `${main}\n${s.slice(11, 16)}`;
      return main;
    });
    /** 超过 12 轮启用缩放：默认聚焦最近 24 轮，可滚轮缩放 / 拖动底部滑块回看任意历史时段 */
    const zoomable = t.length > 12;
    const windowSize = 24;
    const zoomStart = zoomable && t.length > windowSize ? Math.round(((t.length - windowSize) / t.length) * 100) : 0;
    const unitOf = (name: string) => (name === "提及率" ? "%" : name === "累计收录信源" ? " 条" : name === "官网曝光量" ? " 次" : "");
    const base = {
      tooltip: {
        trigger: "axis" as const,
        axisPointer: { type: "line" as const, lineStyle: { color: "#CBD5E1" } },
        formatter: (params: unknown) => {
          const arr = (Array.isArray(params) ? params : [params]) as {
            dataIndex?: number;
            seriesName?: string;
            value?: number;
            marker?: string;
          }[];
          const idx = arr[0]?.dataIndex;
          const p = typeof idx === "number" ? t[idx] : null;
          if (!p) return "";
          const when = p.at ? fmtCST(p.at) : p.period;
          const rows = arr
            .map(
              (it) =>
                `<div style="display:flex;justify-content:space-between;gap:18px"><span>${it.marker ?? ""}${it.seriesName ?? ""}</span><b>${it.value ?? 0}${unitOf(String(it.seriesName ?? ""))}</b></div>`
            )
            .join("");
          return `<div style="font-size:11px;color:#64748B;margin-bottom:3px">${when}（第 ${Number(idx) + 1} 轮）</div><div style="font-size:12px;line-height:1.75">${rows}</div>`;
        },
      },
      legend: { right: 6, top: 0, itemWidth: 10, itemHeight: 10, itemGap: 12, textStyle: { color: "#64748B", fontSize: 11 } },
      grid: { left: 44, right: 48, top: 34, bottom: zoomable ? 54 : 26 },
      xAxis: {
        type: "category" as const,
        data: labels,
        boundaryGap: trendMode === "assets",
        axisLine: { lineStyle: { color: "#E6EAF0" } },
        axisTick: { show: false },
        axisLabel: { ...axisText, interval: "auto" as const, hideOverlap: true, lineHeight: 13 },
      },
      dataZoom: zoomable
        ? [
            {
              type: "inside" as const,
              xAxisIndex: 0,
              start: zoomStart,
              end: 100,
              zoomOnMouseWheel: true,
              moveOnMouseMove: true,
              moveOnMouseWheel: false,
            },
            {
              type: "slider" as const,
              xAxisIndex: 0,
              start: zoomStart,
              end: 100,
              bottom: 6,
              height: 16,
              left: 52,
              right: 52,
              borderColor: "transparent",
              backgroundColor: "#F4F6FA",
              fillerColor: "rgba(31,79,216,0.12)",
              handleStyle: { color: "#1F4FD8", borderColor: "#1F4FD8" },
              moveHandleStyle: { color: "#C9D4E8" },
              dataBackground: { lineStyle: { color: "#DCE6FB" }, areaStyle: { color: "#EEF4FF" } },
              selectedDataBackground: { lineStyle: { color: "#1F4FD8" }, areaStyle: { color: "#DCE6FB" } },
              textStyle: { color: "#94A3B8", fontSize: 10 },
              brushSelect: false,
            },
          ]
        : undefined,
    };
    const showSymbol = t.length <= 30;
    if (trendMode === "assets") {
      return {
        ...base,
        yAxis: [
          { type: "value" as const, axisLabel: axisText, splitLine },
          { type: "value" as const, axisLabel: { ...axisText, formatter: "{value}%" }, splitLine: { show: false }, max: 100 },
        ],
        series: [
          {
            name: "累计收录信源",
            type: "bar" as const,
            barWidth: t.length > 30 ? 10 : 18,
            data: t.map((x) => x.sourceCount),
            itemStyle: { color: "#DCE6FB", borderRadius: [4, 4, 0, 0] },
          },
          {
            name: "官网曝光量",
            type: "bar" as const,
            barWidth: t.length > 30 ? 10 : 18,
            data: t.map((x) => x.officialExposure),
            itemStyle: { color: "#1F4FD8", borderRadius: [4, 4, 0, 0] },
          },
          {
            name: "提及率",
            type: "line" as const,
            yAxisIndex: 1,
            smooth: true,
            showSymbol,
            symbolSize: 5,
            data: t.map((x) => x.mentionRate),
            itemStyle: { color: "#D92D20" },
            lineStyle: { width: 2, color: "#D92D20" },
          },
        ],
      };
    }
    return {
      ...base,
      yAxis: [
        { type: "value" as const, axisLabel: axisText, splitLine, max: 100 },
        { type: "value" as const, axisLabel: { ...axisText, formatter: "{value}%" }, splitLine: { show: false }, max: 100 },
      ],
      series: [
        {
          name: "AIVO 总分",
          type: "line" as const,
          smooth: true,
          showSymbol,
          symbolSize: 6,
          data: t.map((x) => x.index),
          itemStyle: { color: "#1F4FD8" },
          lineStyle: { width: 2.2, color: "#1F4FD8" },
          areaStyle: {
            color: {
              type: "linear" as const,
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "rgba(31,79,216,0.16)" },
                { offset: 1, color: "rgba(31,79,216,0.01)" },
              ],
            },
          },
        },
        {
          name: "提及率",
          type: "line" as const,
          yAxisIndex: 1,
          smooth: true,
          showSymbol,
          symbolSize: 5,
          data: t.map((x) => x.mentionRate),
          itemStyle: { color: "#0E9F6E" },
          lineStyle: { width: 1.6, type: "dashed" as const, color: "#0E9F6E" },
        },
      ],
    };
  }, [state, trendMode]);

  const layerOption = useMemo(() => {
    const l = state?.layers;
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v: number) => `${v}%` },
      grid: { left: 58, right: 46, top: 8, bottom: 8 },
      xAxis: { type: "value", max: 100, show: false },
      yAxis: {
        type: "category",
        data: ["场景层", "产品层", "品牌层"],
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: "#475569", fontSize: 11 },
      },
      series: [
        {
          type: "bar",
          barWidth: 14,
          data: [
            { value: l?.scene.rate ?? 0, itemStyle: { color: "#7C6CE0" } },
            { value: l?.product.rate ?? 0, itemStyle: { color: "#13A8A8" } },
            { value: l?.brand.rate ?? 0, itemStyle: { color: "#1F4FD8" } },
          ],
          itemStyle: { borderRadius: [0, 4, 4, 0] },
          label: { show: true, position: "right", formatter: "{c}%", color: "#0F172A", fontSize: 11 },
          backgroundStyle: { color: "#F4F6FA" },
          showBackground: true,
        },
      ],
    };
  }, [state]);

  const pieOption = useMemo(() => {
    const m = new Map<string, number>();
    (state?.sources ?? []).forEach((s) => m.set(s.kind, (m.get(s.kind) ?? 0) + 1));
    const data = Array.from(m.entries());
    return {
      tooltip: { trigger: "item", formatter: "{b} {c} 条 ({d}%)" },
      legend: { bottom: 0, itemWidth: 8, itemHeight: 8, itemGap: 10, textStyle: { color: "#64748B", fontSize: 11 } },
      color: ["#1F4FD8", "#0E9F6E", "#7C6CE0", "#E8A33D", "#13A8A8", "#94A3B8", "#C9D4E8", "#B0B8C4"],
      series: [
        {
          type: "pie",
          radius: ["52%", "74%"],
          center: ["50%", "44%"],
          itemStyle: { borderColor: "#fff", borderWidth: 2 },
          label: { show: false },
          data: data.map(([k, v]) => ({ name: k, value: v })),
        },
      ],
      graphic: {
        type: "text",
        left: "center",
        top: "38%",
        style: { text: String(state?.sources.length ?? 0), fontSize: 20, fontWeight: 500, fill: "#0F172A", textAlign: "center" },
      },
    };
  }, [state]);

  if (!state) {
    return <div className="py-24 text-center text-[13px] text-sub">{loading ? "加载中…" : "连接服务失败"}</div>;
  }

  const answered = state.snapshots.length;
  const hasData = answered > 0;
  const plan = buildActions(state);
  const horizonCount = {
    短期: plan.actions.filter((a) => a.horizon === "短期").length,
    中期: plan.actions.filter((a) => a.horizon === "中期").length,
    长期: plan.actions.filter((a) => a.horizon === "长期").length,
  };
  const aivo = state.aivo;
  const audit = state.siteAudit;
  const t = state.trend;

  const delta = (sel: (x: (typeof t)[number]) => number): number | undefined => {
    if (t.length < 2) return undefined;
    const a = sel(t[t.length - 2]);
    const b = sel(t[t.length - 1]);
    if (!a) return undefined;
    return Math.round((b / a - 1) * 1000) / 10;
  };

  const trendHint =
    t.length > 12
      ? `已累计 ${t.length} 轮：跨年自动标注年份，同日多轮标注时刻；默认展示最近 24 轮，可滚轮缩放或拖动底部滑块回看历史`
      : `横轴按诊断轮次（共 ${t.length} 轮），跨年后自动标注年份`;

  const domainCount = new Set(state.sources.map((s) => s.domain)).size;
  const own = state.brand.site.replace(/^www\./, "");
  const officialAnswers = state.snapshots.filter((s) => s.citations.some((c) => c.domain === own || c.domain.endsWith(`.${own}`))).length;
  const auditChecks = audit?.checks ?? [];
  const auditPassed = auditChecks.filter((c) => c.pass).length;

  return (
    <div>
      <PageHeader
        title="总览"
        desc={`${state.brand.name} · 问题集基线 ${state.kpi.questions} 题 · 已接入 ${state.kpi.platforms} 个平台 · 按 AIVO 口径评分`}
      />

      <div className="flex items-center gap-2 mb-3">
        <span className="eyebrow">数据概览</span>
        <span className="h-px flex-1 bg-line" />
      </div>
      <div className="grid grid-cols-5 gap-3.5 resp-kpi5">
        <Kpi
          label="累计收录信源"
          value={state.kpi.sources.toLocaleString()}
          unit="条"
          delta={hasData ? delta((x) => x.sourceCount) : undefined}
          note={hasData ? `${domainCount} 个独立域名` : "尚未采集"}
          hint="每次采集自动留存的去重信源总数"
        />
        <Kpi
          label="问题集"
          value={state.kpi.questions}
          unit="题"
          note="基线 v2.0 · 已启用"
          hint="当前启用的诊断问题总数（品牌认知 / 产品认知 / 场景认知）"
        />
        <Kpi
          label="官网曝光量"
          value={state.kpi.officialExposure}
          unit="次"
          delta={hasData ? delta((x) => x.officialExposure) : undefined}
          note={hasData ? (state.kpi.officialExposure > 0 ? `被 ${officialAnswers} 条回答引用 · ${own}` : `本轮未被引用 · ${own}`) : "尚未采集"}
          hint="AI 答案引用中命中官网域名的次数"
        />
        <Kpi label="训练词" value={state.kpi.trainingWords} unit="个" note="来自品牌/产品/竞品词" hint="用于批量生成候选问题的品牌词与场景词" />
        <Kpi
          label="接入平台"
          value={state.kpi.platforms}
          unit="个"
          hint="当前启用且已配置 Key 的模型平台"
          note={<PlatformLogos platforms={state.platforms} size={16} />}
        />
      </div>

      {!hasData ? (
        <Card className="mt-5 overflow-hidden">
          <div className="relative px-6 py-12 sm:py-16 text-center bg-gradient-to-b from-brand-soft/40 to-white">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-brand/10 border border-brand/15 flex items-center justify-center mb-4">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1F4FD8" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 17l5-5 4 3 8-8" />
                <path d="M15 7h5v5" />
              </svg>
            </div>
            <h2 className="text-[17px] font-semibold text-ink tracking-tight">开始你的第一次诊断</h2>
            <p className="text-[12px] text-sub mt-2 max-w-md mx-auto leading-relaxed">
              配置模型平台密钥、完善品牌资料与问题集后，即可发起诊断，追踪你的品牌在主流 AI 中的可见度。
            </p>
            <div className="mt-5 flex items-center justify-center gap-2.5 flex-wrap">
              <Link href="/settings" className="btn-primary h-10 px-5">
                去配置密钥
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </Link>
              <Link href="/brand" className="btn-ghost h-10 px-5">完善品牌资料</Link>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 border-t border-line divide-y sm:divide-y-0 sm:divide-x divide-line">
            {[
              { n: "01", t: "配置平台", d: "在系统设置中填入至少一个模型平台的 API Key", href: "/settings" },
              { n: "02", t: "准备基线", d: "录入品牌资料与要追踪的问题集", href: "/questions" },
              { n: "03", t: "发起诊断", d: "逐题联网检索，生成 AIVO 评分与优化建议", href: "/analysis" },
            ].map((s) => (
              <Link key={s.n} href={s.href} className="group flex gap-3 p-4 hover:bg-muted/70 transition-colors duration-150">
                <span className="text-[11px] font-num font-semibold text-brand/50 group-hover:text-brand transition-colors pt-0.5">{s.n}</span>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-ink group-hover:text-brand transition-colors">{s.t}</div>
                  <div className="text-[11px] text-sub mt-1 leading-relaxed">{s.d}</div>
                </div>
              </Link>
            ))}
          </div>
        </Card>
      ) : (
        <>
          {/* 第一行：AIVO 评分 + 趋势（可切换视角） */}
          <div className="grid grid-cols-12 gap-4 mt-4 resp-12">
            <div className="col-span-4">
              <Card className="p-5 h-full">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="sec-title">AIVO 综合评分</div>
                    <div className="sec-sub mt-1">AI Visibility Optimization</div>
                  </div>
                  {aivo ? <Chip tone={gradeTone[aivo.grade] ?? "gray"}>{aivo.grade}</Chip> : null}
                </div>

                {aivo ? (
                  <>
                    <div className="mt-3 flex items-end justify-between">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-[42px] leading-none font-medium text-ink font-num tracking-tight">{aivo.total}</span>
                        <span className="text-xs text-sub">/ 100</span>
                      </div>
                      <div className="text-right text-[11px] text-sub leading-relaxed">
                        <div>
                          置信度 <span className="text-ink font-medium">{aivo.confidence}</span>（实测 {aivo.searchedRatio}%）
                        </div>
                        <div>{aivo.recheck.split("，")[0]}</div>
                      </div>
                    </div>

                    <div className="mt-4 space-y-3">
                      {aivo.dims.map((d) => {
                        const on = openDim === d.code;
                        return (
                          <div key={d.code}>
                            <button
                              onClick={() => setOpenDim(on ? null : d.code)}
                              className="w-full text-left group"
                            >
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[12px] font-medium text-ink">{d.code} {d.label}</span>
                                  <span className="text-[10px] text-sub">权重 {Math.round(d.weight * 100)}%</span>
                                  {d.fold !== undefined && d.fold < 1 ? <Chip tone="amber">受限 ×{d.fold}</Chip> : null}
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[13px] font-medium text-ink font-num">{d.score}</span>
                                  <span className={`text-[10px] text-sub transition-transform ${on ? "rotate-180" : ""}`}>▾</span>
                                </div>
                              </div>
                              <div className="mt-1.5">
                                <Progress value={d.score} tone={dimTone[d.code]} />
                              </div>
                            </button>
                            <div className="flex items-center justify-between mt-0.5">
                              <span className="text-[10px] text-[#94A3B8]">{dimHint[d.code]}</span>
                              <span className="text-[10px] text-[#94A3B8]">{d.subs.length} 项子指标</span>
                            </div>

                            {on ? (
                              <div className="mt-1.5 mb-1 rounded-lg bg-canvas p-2.5 space-y-2">
                                {d.note ? <div className="text-[10px] text-[#B76E00] leading-relaxed">{d.note}</div> : null}
                                {d.subs.map((sub) => (
                                  <div key={sub.code} className="text-[11px] leading-relaxed">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-ink font-medium">
                                        {sub.code} {sub.label}
                                        <span className="text-[10px] text-sub font-normal ml-1">×{Math.round(sub.weight * 100)}%</span>
                                      </span>
                                      <span className="font-num text-ink shrink-0">{sub.score}</span>
                                    </div>
                                    <div className="text-[10px] text-sub">{sub.detail}</div>
                                  </div>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-4 pt-3 border-t border-line text-[10px] text-sub leading-relaxed">
                      AIVO = 可见度 V 25% + 基础完善度 F 25% + 竞争优势 C 30% + 舆情健康 S 20%。每个维度由 4 项子指标加权，点击维度可查看逐项得分与依据。
                    </div>
                  </>
                ) : (
                  <EmptyState compact title="暂无评分" desc="完成一轮诊断后生成 AIVO 评分。" />
                )}
              </Card>
            </div>

            <div className="col-span-8 h-full">
              <SectionCard
                title="趋势"
                className="h-full flex flex-col"
                bodyClass="p-5 flex-1 min-h-0 flex flex-col"
                sub={`${trendMode === "score" ? "AIVO 总分与提及率同图展示（左轴总分，右轴提及率）" : "累计收录信源、官网曝光量与提及率同图展示（右轴为提及率）"} · ${trendHint}`}
                right={
                  <div className="flex items-center gap-2">
                    <div className="flex items-center rounded-lg border border-line p-0.5 bg-[#FAFBFD]">
                      <button
                        type="button"
                        onClick={() => setTrendMode("score")}
                        className={`px-2.5 h-6 rounded-md text-[11px] transition-colors ${trendMode === "score" ? "bg-white text-ink font-medium shadow-sm" : "text-sub hover:text-ink"}`}
                      >
                        评分与提及率
                      </button>
                      <button
                        type="button"
                        onClick={() => setTrendMode("assets")}
                        className={`px-2.5 h-6 rounded-md text-[11px] transition-colors ${trendMode === "assets" ? "bg-white text-ink font-medium shadow-sm" : "text-sub hover:text-ink"}`}
                      >
                        信源与曝光
                      </button>
                    </div>
                    <Chip tone="blue">{state.runs.length} 轮</Chip>
                  </div>
                }
              >
                <div className="flex-1 min-h-[292px]">
                  <EChart option={trendOption} height="100%" />
                </div>
              </SectionCard>
            </div>
          </div>

          {/* 第二行：优化建议 + 分层提及率 */}
          <div className="grid grid-cols-12 gap-4 mt-4 resp-12">
            <div className="col-span-7 h-full [&>.card]:h-full">
              <SectionCard
                title="优化建议"
                className="h-full flex flex-col"
                bodyClass="p-5 flex-1 min-h-0 flex flex-col"
                sub={`基于 AIVO 子指标缺口生成，覆盖短期 / 中期 / 长期（${horizonCount.短期} / ${horizonCount.中期} / ${horizonCount.长期} 条），按重要程度排序；预计效果按同一评分公式推算`}
                right={<Chip tone="red">{plan.actions.length} 条建议</Chip>}
              >
                <div className="space-y-2.5 max-h-[336px] overflow-y-auto scroll-thin pr-1.5 -mr-1.5">
                  {plan.actions.map((a) => (
                    <div key={`${a.horizon}-${a.sub ?? a.title}`} className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 p-3 rounded-lg border border-line hover:border-[#C9D4E8] transition-colors">
                      <div className={`h-1 w-full sm:h-auto sm:w-1 self-stretch rounded-full shrink-0 ${a.level === "高" ? "bg-rise" : a.level === "中" ? "bg-[#E8A33D]" : "bg-[#CBD5E1]"}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {a.sub ? <Chip tone="gray">{a.sub}</Chip> : null}
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10.5px] font-medium ${
                              a.horizon === "短期"
                                ? "bg-[#FEF4E6] text-[#B76E00]"
                                : a.horizon === "中期"
                                  ? "bg-brand-soft text-brand"
                                  : "bg-[#F1ECFE] text-[#6D3FD6]"
                            }`}
                          >
                            {a.horizon}
                          </span>
                          <span className="text-[13px] font-medium text-ink">{a.title}</span>
                          <Chip tone={a.level === "高" ? "red" : a.level === "中" ? "amber" : "gray"}>{a.level}优先</Chip>
                        </div>
                        <p className="text-[11px] text-sub mt-1 leading-relaxed">{a.desc}</p>
                      </div>
                      <div className="shrink-0 sm:self-center text-left sm:text-right w-full sm:w-[150px]">
                        <div className="text-[10px] text-sub">优化后预计效果</div>
                        <div className={`text-[15px] font-medium font-num leading-tight mt-0.5 ${a.expectedGain > 0 ? "text-rise" : "text-sub"}`}>
                          {a.expectedGain > 0 ? `AIVO +${a.expectedGain.toFixed(1)}` : "持续维护"}
                        </div>
                        <div className="text-[10px] text-sub mt-0.5 leading-snug">{a.impact}</div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 shrink-0 rounded-lg bg-brand-soft/60 border border-[#DCE6FB] px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap">
                  <div className="text-[12px] text-ink">
                    若可量化建议全部落地，预计 AIVO 由 <span className="font-num font-medium">{plan.total}</span> 提升至{" "}
                    <span className="font-num font-medium text-rise">{plan.projectedTotal}</span>
                    <span className="text-sub">（{plan.projectedGrade}）</span>
                  </div>
                  <span className="text-[10px] text-sub">规则估算，仅供参考</span>
                </div>
              </SectionCard>
            </div>

            <div className="col-span-5 h-full [&>.card]:h-full">
              <SectionCard title="分层提及率" sub={`整体 ${state.layers.overall.hit}/${state.layers.overall.total} 题被提及`} right={<Chip tone="gray">本轮</Chip>}>
                <div className="space-y-3 pt-1">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs text-sub">品牌层 · 事实准确度</span>
                      <span className="text-[13px] font-medium text-ink">{state.accuracyAvg === null ? "—" : `${state.accuracyAvg}%`}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#EDF0F5]">
                      <div className="h-full rounded-full bg-brand" style={{ width: `${state.accuracyAvg ?? 0}%` }} />
                    </div>
                  </div>
                  <EChart option={layerOption} height={150} />
                  <div className="rounded-lg bg-canvas p-3">
                    <p className="text-[11px] text-sub leading-relaxed">
                      品牌层 {state.layers.brand.hit}/{state.layers.brand.total} 题被提及，事实准确度 {state.accuracyAvg ?? 0}%；
                      产品层 {state.layers.product.hit}/{state.layers.product.total}，场景层 {state.layers.scene.hit}/{state.layers.scene.total}。
                    </p>
                  </div>
                </div>
              </SectionCard>
            </div>
          </div>

          {/* 第三行：官网诊断 + 信源类型分布 */}
          <div className="grid grid-cols-12 gap-4 mt-4 resp-12">
            <div className="col-span-8 h-full [&>.card]:h-full">
              <SectionCard
                title="官网诊断"
                sub={audit ? `${audit.url} · ${fmtCST(audit.checkedAt)}` : "随诊断自动执行"}
                right={
                  audit ? (
                    <Chip tone={audit.ok ? (auditPassed === auditChecks.length ? "green" : "amber") : "red"}>
                      {audit.ok ? `${auditPassed}/${auditChecks.length} 项通过` : "不可访问"}
                    </Chip>
                  ) : (
                    <Chip tone="gray">未执行</Chip>
                  )
                }
              >
                {!audit ? (
                  <EmptyState compact title="尚未执行官网诊断" desc="发起诊断时会自动检查官网可达性、机器可读性与内容完备度，并计入 AIVO 基础完善度。" />
                ) : !audit.ok ? (
                  <div className="rounded-lg bg-[#FDECEA] text-rise text-[12px] p-3 leading-relaxed">
                    官网诊断失败：{audit.error ?? "无法访问"}。AIVO 基础完善度的 F1/F2 按 0 分保守计。
                  </div>
                ) : (
                  <div>
                    <div className="grid grid-cols-3 gap-4 resp-3">
                      {(["F1", "F2", "F4"] as const).map((g) => {
                        const grp = auditChecks.filter((c) => c.group === g);
                        const passed = grp.filter((c) => c.pass).length;
                        const title = g === "F1" ? "F1 官网可达与可用" : g === "F2" ? "F2 机器可读性" : "F4 内容完备度";
                        return (
                          <div key={g}>
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="text-[11px] font-medium text-ink">{title}</span>
                              <span className="text-[10px] text-sub font-num">{passed}/{grp.length}</span>
                            </div>
                            <div className="rounded-lg border border-line divide-y divide-line">
                              {grp.map((c) => (
                                <div key={c.key} className="flex items-start gap-2 px-2.5 py-1.5">
                                  <span
                                    className={`mt-[1px] w-3.5 h-3.5 rounded-full text-[9px] flex items-center justify-center shrink-0 ${
                                      c.pass ? "bg-[#E7F7F0] text-fall" : "bg-[#FDECEA] text-rise"
                                    }`}
                                  >
                                    {c.pass ? "✓" : "✕"}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className={`text-[11px] leading-snug ${c.pass ? "text-ink" : "text-rise"}`}>{c.label}</div>
                                    {c.detail ? <div className="text-[10px] text-sub leading-snug truncate" title={c.detail}>{c.detail}</div> : null}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-3 text-[10px] text-sub leading-relaxed">
                      以上 F1/F2/F4 检查结果直接计入 AIVO 基础完善度；F3 权威信源存在度由本轮引用信源的类型推导。
                    </div>
                  </div>
                )}
              </SectionCard>
            </div>

            <div className="col-span-4 h-full [&>.card]:h-full">
              <SectionCard
                title="信源类型分布"
                sub={`累计归档 ${state.sources.length} 条`}
                right={<Chip tone="gray">{new Set(state.sources.map((s) => s.kind)).size} 类</Chip>}
              >
                <EChart option={pieOption} height={300} />
              </SectionCard>
            </div>
          </div>

        </>
      )}

    </div>
  );
}
