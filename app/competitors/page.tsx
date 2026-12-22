"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import EChart from "@/components/EChart";
import EmptyState from "@/components/EmptyState";
import { useData } from "@/components/DataProvider";
import { Card, Chip, PageHeader, SectionCard, Td, Th } from "@/components/ui";
import { fmtCST } from "@/lib/view";
import type { CompetitorMetric, CompetitorScope } from "@/lib/view";

const axisText = { color: "#94A3B8", fontSize: 11 };
const PALETTE = ["#1F4FD8", "#0E9F6E", "#7C6CE0", "#D97706", "#DB2777", "#0891B2"];
const SCOPE_LABEL: Record<CompetitorScope, string> = {
  latest: "本轮",
  all: "最近 30 轮累计",
};
const SCOPE_BTN_LABEL: Record<CompetitorScope, string> = {
  latest: "本轮",
  all: "最近 30 轮",
};
const SCOPE_OPTIONS: CompetitorScope[] = ["latest", "all"];
const MAX_ROUNDS = 30;

type Notice = { tone: "ok" | "err"; text: string };
interface CompForm {
  id?: string;
  name: string;
  note: string;
  productId: string;
}

const shortName = (name: string) => name.replace("（本品牌）", "");
const keyOf = (pid: string | null | undefined) => pid ?? "__none__";
/** 图表坐标轴用的紧凑名称：去掉括号说明与公司后缀 */
const chartName = (name: string) =>
  shortName(name)
    .replace(/（[^）]*）/g, "")
    .replace(/(股份有限公司|有限责任公司|有限公司)$/g, "")
    .slice(0, 12) || shortName(name).slice(0, 12);
/** 信源覆盖表头用的极简名称 */
const traceName = (name: string) =>
  shortName(name)
    .replace(/（[^）]*）/g, "")
    .replace(/(股份有限公司|有限责任公司|有限公司|医疗|科技|仪器|电子|器材|集团)/g, "")
    .slice(0, 5) || shortName(name).slice(0, 5);

/** 竞品备注：固定为最多两行高度，超出部分在本区域用滚动条上下滑动查看，并在标题右侧给出提示 */
function NoteBody({ text, hasRealNote }: { text: string; hasRealNote: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [over, setOver] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOver(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [text]);
  return (
    <div className="mt-2 h-[70px] shrink-0 flex flex-col rounded-md border border-line bg-[#FAFBFD] px-2.5 py-1.5">
      <div className="text-[10px] leading-[14px] text-sub mb-0.5 shrink-0 flex items-center justify-between gap-1.5">
        <span>备注</span>
        {over ? (
          <span className="inline-flex items-center gap-0.5 text-[9.5px] text-[#8A94A6]" title="备注内容超过两行，可在框内上下滑动滚动条查看全部">
            <span aria-hidden>↕</span>
            滑动查看全部
          </span>
        ) : null}
      </div>
      <div
        ref={ref}
        className={`flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1.5 text-[11.5px] leading-[20px] whitespace-pre-wrap break-words [scrollbar-width:thin] [scrollbar-color:#CBD5E1_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#CBD5E1] [&::-webkit-scrollbar-track]:bg-transparent ${
          hasRealNote ? "text-[#334155]" : "text-[#B0B8C4]"
        }`}
      >
        {text}
      </div>
    </div>
  );
}

export default function CompetitorsPage() {
  const { state, refresh } = useData();
  const comps = state?.competitors ?? [];

  const [notice, setNotice] = useState<Notice | null>(null);
  const [form, setForm] = useState<CompForm | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [candBusy, setCandBusy] = useState<string | null>(null);
  /** 核心指标雷达图缩放比例（0.7–1.6） */
  const [radarZoom, setRadarZoom] = useState(1);
  /** 当前选中的产品 / 服务（按 productId 切换，未指定分组用 __none__） */
  const [activeKey, setActiveKey] = useState<string>("");
  /** 竞品统计范围：默认最近 30 轮累计，可切回本轮 */
  const [scope, setScope] = useState<CompetitorScope>("all");

  const groups = state?.competitorGroupScopes?.[scope] ?? state?.competitorGroups ?? [];
  const group = groups.find((g) => keyOf(g.productId) === activeKey) ?? groups[0] ?? null;
  /** 全量竞品（含本品牌）：本品牌固定在前；其余竞品默认按当前统计周期内提及次数从大到小排列 */
  const sourceMetrics = group?.competitors ?? [];
  const allMetrics: CompetitorMetric[] = [
    ...sourceMetrics.filter((c) => c.isSelf),
    ...sourceMetrics
      .filter((c) => !c.isSelf)
      .sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name, "zh-Hans-CN")),
  ];
  const selfMetric = allMetrics.find((c) => c.isSelf);
  const compList = allMetrics.filter((c) => !c.isSelf);
  /** 竞品洞察：当前产品/服务下的疑似竞品（按当前统计范围出现次数降序；已添加为竞品的自动排除） */
  const candidates = (state?.competitorCandidates ?? [])
    .filter((c) => (c.productId ?? null) === (group?.productId ?? null))
    .map((c) => ({ ...c, n: c.counts?.[scope] ?? c.count ?? 0 }))
    .filter((c) => c.n > 0)
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const coverage = group?.coverage ?? [];
  const questionTotal = group?.questionTotal ?? 0;
  const answerCount = group?.answerCount ?? 0;
  const rounds = group?.rounds ?? [];
  /** 最近 30 轮累计不足 30 轮时备注实际累计轮数；满 30 轮不显示累计轮数 */
  const partialRounds = scope === "all" && rounds.length > 0 && rounds.length < MAX_ROUNDS;
  const scopeText = partialRounds ? `${SCOPE_LABEL[scope]}（已累计 ${rounds.length} 轮）` : SCOPE_LABEL[scope];
  const scopeBtnText = (sc: CompetitorScope) =>
    sc === "all" && partialRounds ? `${SCOPE_BTN_LABEL[sc]}（已累计 ${rounds.length} 轮）` : SCOPE_BTN_LABEL[sc];
  const hasData = !!state && answerCount > 0 && questionTotal > 0;
  const sampleLevel: "very-low" | "low" | "ok" = answerCount < 10 ? "very-low" : answerCount < 30 ? "low" : "ok";
  const sampleChip =
    sampleLevel === "very-low"
      ? "样本很少 · 仅供参考"
      : sampleLevel === "low"
        ? "样本偏少"
        : "样本量充足";
  const listKey = `${scope}:${keyOf(group?.productId)}:${questionTotal}:${answerCount}:${allMetrics.map((c) => `${c.id}:${c.mentions}`).join(",")}`;

  const sovOption = useMemo(() => {
    const arr = [...allMetrics].reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v: number) => `${v}%` },
      grid: { left: 140, right: 52, top: 6, bottom: 6 },
      xAxis: { type: "value", show: false },
      yAxis: {
        type: "category",
        data: arr.map((c) => chartName(c.name)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: "#475569", fontSize: 11 },
      },
      series: [
        {
          type: "bar",
          barWidth: 16,
          showBackground: true,
          backgroundStyle: { color: "#F4F6FA", borderRadius: 4 },
          data: arr.map((c, i) => ({
            value: Math.round(c.sov * 1000) / 10,
            itemStyle: {
              color: c.isSelf ? "#1F4FD8" : PALETTE[(arr.length - 1 - i) % (PALETTE.length - 1) + 1],
              borderRadius: [0, 4, 4, 0],
            },
          })),
          label: { show: true, position: "right", formatter: "{c}%", color: "#0F172A", fontSize: 11 },
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey]);

  const radarOption = useMemo(() => {
    // 本品牌 + 提及次数靠前的至多 4 个竞品
    const self = allMetrics.filter((c) => c.isSelf);
    const others = allMetrics.filter((c) => !c.isSelf).slice(0, 4);
    const arr = [...self, ...others];
    return {
      tooltip: { trigger: "item" },
      legend: { bottom: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: "#64748B", fontSize: 11 } },
      radar: {
        indicator: [
          { name: "提及率", max: 100 },
          { name: "首位率", max: 100 },
          { name: "声量份额", max: 100 },
        ],
        radius: "66%",
        center: ["50%", "46%"],
        axisName: { color: "#64748B", fontSize: 11 },
        splitLine: { lineStyle: { color: "#EFF2F7" } },
        splitArea: { areaStyle: { color: ["#FFFFFF", "#FCFDFE"] } },
        axisLine: { lineStyle: { color: "#EFF2F7" } },
      },
      series: [
        {
          type: "radar",
          symbolSize: Math.max(3, Math.round(4 * radarZoom)),
          data: arr.map((c, i) => ({
            name: chartName(c.name),
            value: [
              Math.round(c.mentionRate * 100),
              Math.round(c.topRate * 100),
              Math.round(c.sov * 100),
            ],
            itemStyle: { color: PALETTE[i % PALETTE.length] },
            lineStyle: { width: 1.8, color: PALETTE[i % PALETTE.length] },
            areaStyle: { color: i === 0 ? "rgba(31,79,216,0.14)" : "rgba(14,159,110,0.05)" },
          })),
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey, radarZoom]);

  const countOption = useMemo(() => {
    const arr = [...allMetrics].reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 140, right: 46, top: 6, bottom: 6 },
      xAxis: { type: "value", show: false },
      yAxis: {
        type: "category",
        data: arr.map((c) => chartName(c.name)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: "#475569", fontSize: 11 },
      },
      series: [
        {
          type: "bar",
          barWidth: 16,
          showBackground: true,
          backgroundStyle: { color: "#F4F6FA", borderRadius: 4 },
          data: arr.map((c) => ({
            value: c.mentions,
            itemStyle: { color: c.isSelf ? "#1F4FD8" : "#CBD5E1", borderRadius: [0, 4, 4, 0] },
          })),
          label: { show: true, position: "right", color: "#0F172A", fontSize: 11 },
        },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey]);

  if (!state) return <div className="py-24 text-center text-[13px] text-sub">加载中…</div>;

  const brandShort = state.brand.shortName || "本品牌";
  const allMentions = allMetrics.reduce((s, c) => s + c.mentions, 0);
  const compMentions = allMentions - (selfMetric?.mentions ?? 0);

  // ───────── 竞品新增 / 编辑 ─────────
  const openAdd = (g: { productId: string | null } | null) => {
    setFormErr(null);
    setForm({ name: "", note: "", productId: g?.productId ?? state.products[0]?.id ?? "" });
  };
  const openEdit = (c: CompetitorMetric) => {
    setFormErr(null);
    setForm({ id: c.id, name: shortName(c.name), note: c.note ?? "", productId: c.productId ?? "" });
  };
  const submitForm = async () => {
    if (!form) return;
    const name = form.name.trim();
    if (!name) {
      setFormErr("竞品名称不能为空");
      return;
    }
    setSaving(true);
    setFormErr(null);
    try {
      const res = await fetch("/api/competitors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: form.id,
          name,
          note: form.note,
          productId: form.productId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFormErr(data?.error ?? `保存失败（${res.status}）`);
        return;
      }
      const isEdit = !!form.id;
      if (form.productId) setActiveKey(form.productId);
      setForm(null);
      await refresh();
      setNotice({
        tone: "ok",
        text: isEdit ? `已保存竞品「${name}」的修改` : `已添加竞品「${name}」，纳入该产品/服务的全量竞品分析`,
      });
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const removeComp = async (c: CompetitorMetric) => {
    const label = shortName(c.name);
    const yes = window.confirm(
      `确定移除竞品「${label}」？\n移除后不再参与「${group?.productName ?? "当前产品/服务"}」的竞品对比，之后诊断/重新识别也不会自动把它加回来；如需恢复可重新手动添加。`
    );
    if (!yes) return;
    try {
      const res = await fetch(`/api/competitors?id=${encodeURIComponent(c.id)}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setNotice({ tone: "err", text: data?.error ?? `移除失败（${res.status}）` });
        return;
      }
      await refresh();
      setNotice({ tone: "ok", text: `已移除竞品「${label}」` });
    } catch (e) {
      setNotice({ tone: "err", text: e instanceof Error ? e.message : String(e) });
    }
  };

  /** 「自动识别」：按当前统计范围识别疑似竞品 → 进入竞品洞察候选池，由客户查看筛选后一键添加 */
  const runDiscover = async () => {
    setDiscovering(true);
    try {
      const res = await fetch("/api/competitors/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setNotice({ tone: "err", text: data?.error ?? `自动识别失败（${res.status}）` });
        await refresh();
        return;
      }
      await refresh();
      const perProduct = Array.isArray(data.products)
        ? (data.products as { productName: string; found: number; error?: string }[])
            .map((p) => (p.error ? `${p.productName}：识别失败（${p.error}）` : `${p.productName} ${p.found} 个`))
            .join("；")
        : "";
      setNotice({
        tone: "ok",
        text:
          `已按「${SCOPE_LABEL[scope]}」自动识别疑似竞品：${data.found ?? 0} 个${perProduct ? `（${perProduct}）` : ""}，` +
          "已列入下方「竞品洞察」，请查看筛选后点「一键添加」纳入竞品对比（不会自动加入）",
      });
    } catch (e) {
      setNotice({ tone: "err", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setDiscovering(false);
    }
  };

  /** 竞品洞察：一键添加 / 忽略疑似竞品 */
  const actCandidate = async (id: string, action: "add" | "ignore") => {
    setCandBusy(`${action}:${id}`);
    try {
      const res = await fetch("/api/competitors/candidates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setNotice({ tone: "err", text: data?.error ?? `操作失败（${res.status}）` });
        return;
      }
      if (action === "add" && data.competitor?.productId) setActiveKey(data.competitor.productId);
      await refresh();
      setNotice({
        tone: "ok",
        text:
          action === "add"
            ? `已一键添加竞品「${data.competitor?.name ?? ""}」${data.existed ? "（已存在同名竞品，已移出候选）" : "，纳入该产品/服务的全量竞品分析"}`
            : `已忽略疑似竞品「${data.ignored ?? ""}」，后续诊断与自动识别不再提醒`,
      });
    } catch (e) {
      setNotice({ tone: "err", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setCandBusy(null);
    }
  };

  /** 本品牌在三项指标中的名次（1 为最高；并列按同名次计） */
  const selfRanks = (() => {
    if (!selfMetric) return null;
    const rankOf = (pick: (c: CompetitorMetric) => number | null) => {
      const mine = pick(selfMetric);
      if (mine == null) return null;
      const vals = allMetrics.map(pick).filter((v): v is number => v != null);
      return 1 + vals.filter((v) => v > mine).length;
    };
    const avgs = allMetrics.map((c) => c.avgRank).filter((v): v is number => v != null);
    return {
      total: allMetrics.length,
      mentionRate: rankOf((c) => c.mentionRate),
      avgRank:
        selfMetric.avgRank != null
          ? 1 + avgs.filter((v) => v < (selfMetric.avgRank as number)).length
          : null,
      sov: rankOf((c) => c.sov),
    };
  })();

  const metricCard = (label: string, value: string, title: string | undefined, isSelf: boolean) => (
    <div
      key={label}
      className={`h-[50px] flex flex-col justify-center rounded-md px-2 py-1.5 min-w-0 ${
        isSelf
          ? "bg-gradient-to-br from-brand to-[#3E70EA] text-white shadow-[0_4px_10px_rgba(31,79,216,0.22)]"
          : "bg-canvas"
      }`}
      title={title ?? label}
    >
      <div className={`text-[10px] truncate ${isSelf ? "text-white/80" : "text-sub"}`}>{label}</div>
      <div
        className={`mt-0.5 truncate whitespace-nowrap ${
          isSelf ? "text-[17px] font-semibold font-num leading-[20px]" : "text-[13px] font-medium text-ink"
        }`}
      >
        {value}
      </div>
    </div>
  );

  const kindLabel = (kind: "product" | "service" | "none") => (kind === "service" ? "服务" : kind === "product" ? "产品" : "未指定");

  return (
    <div>
      <PageHeader
        title="竞品分析"
        desc="竞品分析按产品 / 服务分组：每个产品/服务下集中对比本品牌与其全部竞品，统一计算提及率、平均位次（按回答内全部品牌首次出现顺序，含未收录品牌）、声量份额与信源覆盖。竞品来源：手动添加、初次体检自动识别、以及每次诊断后进入「竞品洞察」的疑似竞品（由你查看筛选后一键添加，不会自动加入）；右上角「自动识别」会按当前统计范围重新识别疑似竞品。统计范围只有「本轮」和「最近 30 轮」（默认最近 30 轮，最多累计 30 个有效轮次；不足 30 轮会标注当前已累计轮数，满 30 轮不再显示）；均按回答实例（题 × 平台 × 轮次）计算。"
      />

      {notice ? (
        <div
          className={`mb-4 rounded-lg border px-4 py-2.5 text-[12px] ${
            notice.tone === "err" ? "border-[#F3C9C4] bg-[#FEF6F5] text-rise" : "border-[#BFE5D2] bg-[#F0FAF5] text-fall"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      {groups.length === 0 ? (
        <Card>
          <EmptyState
            title="还没有产品 / 服务"
            desc="竞品分析按产品 / 服务分组进行，请先到「品牌知识库 → 产品与服务」添加你的产品或服务，再分别为它们维护竞品。"
            action={
              <Link href="/brand/products" className="btn-primary h-9 px-4 inline-flex items-center">
                去添加产品 / 服务
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          {/* 产品 / 服务切换 + 统计范围切换 */}
          <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
            <div className="flex items-center gap-2 flex-wrap">
              {groups.map((g) => {
                const active = group && keyOf(group.productId) === keyOf(g.productId);
                const compCount = g.competitors.filter((c) => !c.isSelf).length;
                return (
                  <button
                    key={keyOf(g.productId)}
                    type="button"
                    onClick={() => setActiveKey(keyOf(g.productId))}
                    className={`inline-flex items-center gap-2 h-9 px-3 rounded-lg border text-[12px] transition-colors ${
                      active
                        ? "border-[#B9C8F5] bg-brand-soft text-brand font-medium"
                        : "border-line bg-white text-[#475569] hover:border-[#C9D4E8]"
                    }`}
                  >
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded ${
                        g.kind === "service" ? "bg-[#F3E8FF] text-[#7C3AED]" : g.kind === "product" ? "bg-[#E8F1FF] text-brand" : "bg-canvas text-sub"
                      }`}
                    >
                      {kindLabel(g.kind)}
                    </span>
                    <span>{g.productName}</span>
                    <span className="text-[10px] font-num opacity-70">竞品 {compCount}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-sub">统计范围</span>
              <div className="inline-flex rounded-lg border border-line bg-white p-0.5">
                {SCOPE_OPTIONS.map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setScope(sc)}
                    className={`h-8 px-3 rounded-md text-[12px] transition-colors ${
                      scope === sc ? "bg-brand text-white font-medium" : "text-[#475569] hover:bg-canvas"
                    }`}
                  >
                    {scopeBtnText(sc)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {group ? (
            <>
            <div
              className={`mb-4 rounded-lg border px-3.5 py-2.5 text-[11px] leading-relaxed ${
                sampleLevel === "very-low"
                  ? "border-[#F3D9B1] bg-[#FFF9EF] text-[#8A5A00]"
                  : sampleLevel === "low"
                    ? "border-[#F3E6CC] bg-[#FFFCF7] text-[#8A5A00]"
                    : "border-line bg-[#FAFBFD] text-sub"
              }`}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium">统计范围：{scopeText}</span>
                <span className="text-[#D5DBE5]">|</span>
                <span>
                  有效回答 <span className="font-num font-medium">{answerCount}</span> 条（{questionTotal} 道无品牌题，按平台分别计）
                </span>
                <Chip tone={sampleLevel === "ok" ? "green" : "amber"}>{sampleChip}</Chip>
              </div>
              {rounds.length ? (
                <div className="mt-1 opacity-85">
                  纳入轮次：
                  {rounds
                    .map((r) => `${fmtCST(r.startedAt, false)}（${r.engineCount} 平台 · ${r.answerCount} 条）`)
                    .join("、")}
                </div>
              ) : (
                <div className="mt-1 opacity-85">当前范围暂无有效回答，可切换到其他范围或先完成一轮诊断。</div>
              )}
              {sampleLevel === "very-low" ? (
                <div className="mt-1">
                  当前口径回答数较少，百分比波动较大；可切换到其他范围，或扩充该产品 / 服务的题目与平台、等待更多轮诊断累计后再解读。
                </div>
              ) : sampleLevel === "low" ? (
                <div className="mt-1">当前口径样本偏少，建议结合多轮累计与后续轮次一起解读。</div>
              ) : null}
            </div>

              {/* ───── 一、全部竞品列表（当前产品/服务） ───── */}
              <SectionCard
                title={`全部竞品 · ${group.productName}`}
                sub={`「${group.productName}」下的全部竞品统一在这里维护与对比（手动添加 + 初次体检自动识别 + 竞品洞察一键添加）；卡片区最多显示 2 行，更多竞品在框内上下滑动滚动条查看；每张卡片的备注区显示 2 行，更多内容同样可在框内滑动查看；除本品牌固定在前外，其余竞品默认按当前统计周期内提及次数从大到小排列；每次诊断后发现的疑似竞品先进入下方「竞品洞察」提醒，出现次数较多的会加粗标红，由你确认后一键添加`}
                right={
                  <div className="flex items-center gap-2">
                    <Chip tone="blue">
                      {compList.length} 个竞品 · 含本品牌共 {allMetrics.length} 个
                    </Chip>
                    <button
                      type="button"
                      onClick={() => void runDiscover()}
                      disabled={discovering}
                      className="btn-ghost h-8 text-[12px] disabled:opacity-60"
                      title="按当前统计范围自动识别疑似竞品（进入竞品洞察，由你查看筛选后一键添加；不会自动加入竞品列表）"
                    >
                      {discovering ? "识别中…" : "自动识别"}
                    </button>
                  </div>
                }
              >
                {/* 卡片区固定最多显示 2 行（2 × 256px 卡片 + 12px 行距 = 524px），超出部分在本框内上下滚动查看 */}
                <div className="comp-cards-scroll max-h-[524px] overflow-y-auto overscroll-contain scroll-thin pr-1">
                <div className="grid grid-cols-1 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {allMetrics.map((c) => {
                    // 卡片结构与各区块高度统一：头部固定、备注区固定为两行高度可滑动、三项指标一行、底部操作区固定高度
                    const extraInfo = c.isSelf
                      ? []
                      : [
                          c.models?.length ? `代表型号：${c.models.join("、")}` : "",
                          c.website ? `官网：${c.website}` : "",
                        ].filter(Boolean);
                    const noteText = c.isSelf ? "" : [c.note?.trim() ?? "", ...extraInfo].filter(Boolean).join("\n");
                    const hasRealNote = !!noteText;
                    const displayNote = noteText || "未填写备注";
                    const mentionText = hasData
                      ? `${answerCount} 条回答 · 提及 ${c.mentions} 次`
                      : "当前统计范围暂无可计算回答";
                    const mentionTitle = hasData
                      ? `共 ${answerCount} 条无品牌题回答，${c.isSelf ? "本品牌" : "该品牌"}被提及 ${c.mentions} 次`
                      : "当前统计范围暂无可计算回答";
                    return (
                      <Card key={c.id} className={`p-3.5 flex flex-col ${c.isSelf ? "ring-2 ring-brand/30 border-brand" : ""}`}>
                        <div className="flex items-start justify-between gap-1.5 h-[48px] shrink-0">
                          <div className="min-w-0 flex-1 flex items-start gap-1.5">
                            {c.isSelf ? (
                              state.brand.logo ? (
                                <img
                                  src={state.brand.logo}
                                  alt="品牌 Logo"
                                  className="w-8 h-8 rounded-lg object-contain border border-line bg-white shrink-0"
                                />
                              ) : (
                                <span className="w-8 h-8 rounded-lg bg-brand-soft text-brand text-[13px] font-semibold flex items-center justify-center shrink-0">
                                  {shortName(c.name).slice(0, 1)}
                                </span>
                              )
                            ) : null}
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-ink ${
                                  c.isSelf
                                    ? "text-[15px] font-semibold leading-[18px] truncate"
                                    : "text-[12.5px] font-medium leading-[16px] line-clamp-2 break-words"
                                }`}
                                title={shortName(c.name)}
                              >
                                {shortName(c.name)}
                              </div>
                              <div className="text-[10.5px] text-sub leading-[14px] mt-0.5 truncate" title={mentionTitle}>
                                {mentionText}
                              </div>
                            </div>
                          </div>
                          <div className="shrink-0">
                            {c.isSelf ? (
                              <Chip tone="blue">本品牌</Chip>
                            ) : c.origin === "research" ? (
                              <span title={c.profileStatus === "provisional" ? "初次体检 / 自动识别发现的竞品，建议补充备注与型号" : "已完善的竞品"}>
                                <Chip tone={c.profileStatus === "provisional" ? "amber" : "purple"}>
                                  {c.profileStatus === "provisional" ? "待完善" : "已完善"}
                                </Chip>
                              </span>
                            ) : c.origin === "diagnosis" ? (
                              <Chip tone="purple">诊断发现</Chip>
                            ) : (
                              <Chip tone="gray">手动添加</Chip>
                            )}
                          </div>
                        </div>

                        {/* 固定高度信息区：本品牌不展示备注，改为显示本品牌在各指标上的组内名次；竞品展示两行高可滚动备注，二者高度一致 */}
                        {c.isSelf ? (
                          <div className="mt-2 h-[70px] shrink-0 flex flex-col justify-center rounded-md border border-[#C9D8FB] bg-gradient-to-br from-[#EEF4FF] to-[#DCE8FF] px-2.5 py-1.5">
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center h-[16px] px-1.5 rounded bg-brand text-white text-[9.5px] font-medium shrink-0">
                                本品牌名次
                              </span>
                              <span className="text-[10px] text-[#334E8C] truncate">在 {allMetrics.length} 个品牌中</span>
                            </div>
                            <div className="grid grid-cols-3 gap-1 mt-1">
                              {[
                                ["提及率", selfRanks?.mentionRate, hasData ? `${(c.mentionRate * 100).toFixed(1)}%` : "—"],
                                ["平均位次", selfRanks?.avgRank, hasData && c.avgRank ? c.avgRank.toFixed(1) : "—"],
                                ["声量份额", selfRanks?.sov, hasData ? `${Math.round(c.sov * 100)}%` : "—"],
                              ].map(([k, r, v]) => {
                                const rank = r as number | null | undefined;
                                const leading = rank === 1;
                                const val = v as string;
                                return (
                                  <div
                                    key={k as string}
                                    className={`rounded px-1 py-0.5 text-center leading-none ${
                                      leading ? "bg-white/90 ring-1 ring-[#B9C8F5]" : "bg-white/55"
                                    }`}
                                    title={`${k as string} ${val}，在 ${allMetrics.length} 个品牌中排第 ${rank ?? "—"} 名`}
                                  >
                                    <div className="text-[9.5px] text-[#4B5F8F] truncate leading-[12px]">{k as string}</div>
                                    <div
                                      className={`text-[11px] font-semibold font-num mt-0.5 whitespace-nowrap leading-[14px] ${
                                        leading ? "text-brand" : "text-[#334E8C]"
                                      }`}
                                    >
                                      {hasData && rank ? `第 ${rank} 名` : "—"}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <NoteBody text={displayNote} hasRealNote={hasRealNote} />
                        )}

                        <div className="grid grid-cols-3 gap-1.5 mt-2.5 shrink-0">
                          {[
                            ["提及率", hasData ? `${(c.mentionRate * 100).toFixed(1)}%` : "—", "提及该品牌的回答数 ÷ 该组有效回答数"],
                            ["平均位次", hasData && c.avgRank ? c.avgRank.toFixed(1) : "—", "按回答内全部品牌（含未收录品牌）首次出现顺序计位次，仅统计提及了该品牌的回答，数值越小越靠前"],
                            ["声量份额", hasData ? `${Math.round(c.sov * 100)}%` : "—", "该品牌提及次数 ÷ 本品牌 + 全部竞品提及合计"],
                          ].map(([k, v, t]) => metricCard(k as string, v as string, t as string, c.isSelf))}
                        </div>

                        <div className="mt-2 pt-2 border-t border-line h-[32px] shrink-0 flex items-center justify-end gap-3">
                          {c.isSelf ? (
                            <span className="text-[11px] text-sub">本品牌 · 比较对象</span>
                          ) : (
                            <>
                              <button type="button" onClick={() => openEdit(c)} className="text-[12px] text-brand hover:underline">
                                编辑 / 备注
                              </button>
                              <button type="button" onClick={() => void removeComp(c)} className="text-[12px] text-rise hover:underline">
                                移除
                              </button>
                            </>
                          )}
                        </div>
                      </Card>
                    );
                  })}
                  {compList.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-line flex items-center justify-center p-6 text-center">
                      <div>
                        <div className="text-[12px] text-ink font-medium">还没有为「{group.productName}」添加竞品</div>
                        <div className="text-[11px] text-sub mt-1 leading-relaxed">点击下方「添加竞品」手动补充，诊断后也会自动识别并在下次刷新时列入这里</div>
                      </div>
                    </div>
                  ) : null}
                </div>
                </div>
                <div className="flex items-center justify-center gap-3 border-t border-line mt-4 pt-3.5 flex-wrap">
                  {allMetrics.length > 4 ? (
                    <span className="text-[10.5px] text-sub">卡片区最多显示 2 行 · 在框内上下滑动滚动条查看全部 {allMetrics.length} 张卡片</span>
                  ) : null}
                  <button type="button" onClick={() => openAdd(group)} className="btn-primary h-8">
                    + 添加竞品
                  </button>
                </div>

                {/* ───── 竞品洞察：已有竞品卡片下方紧凑展示（每次诊断后发现的疑似竞品，手动一键添加） ───── */}
                {candidates.length ? (
                  <div className="mt-3 rounded-lg border border-[#F3D9B1] bg-[#FFFCF7] px-3 py-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <span className="text-[11.5px] font-semibold text-ink">竞品洞察 · 疑似竞品</span>
                        <Chip tone="amber">{candidates.length} 个待确认</Chip>
                        <span className="text-[10px] text-sub">
                          按「{SCOPE_LABEL[scope]}」出现次数排序 · 出现 ≥3 次加粗标红提醒 · 确认后一键添加（不会自动加入）
                        </span>
                      </div>
                      {candidates.length > 5 ? (
                        <span className="text-[10px] text-sub shrink-0" title="框内固定显示 5 条，可上下滚动查看全部疑似竞品">
                          框内显示 5 条 · 上下滚动查看全部 {candidates.length} 个
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 space-y-1 max-h-[166px] overflow-y-auto overscroll-contain scroll-thin pr-1">
                      {candidates.map((c) => {
                        const hot = c.n >= 3;
                        const warm = c.n === 2;
                        const busy = candBusy !== null;
                        const extra = [
                          c.models?.length ? `代表型号：${c.models.join("、")}` : "",
                          c.website ? `官网：${c.website}` : "",
                        ].filter(Boolean);
                        const subText = [c.note?.trim() ?? "", ...extra].filter(Boolean).join("　");
                        return (
                          <div
                            key={c.id}
                            className={`flex items-center justify-between gap-2 rounded-md border px-2 h-[30px] ${
                              hot ? "border-[#F3C9C4] bg-[#FFFAF9]" : "border-line bg-white"
                            }`}
                            title={subText || c.name}
                          >
                            <div className="min-w-0 flex-1 flex items-center gap-1.5">
                              <span
                                className={`text-[12px] truncate ${
                                  hot ? "font-bold text-rise" : warm ? "font-semibold text-[#B76E00]" : "font-medium text-ink"
                                }`}
                              >
                                {c.name}
                              </span>
                              {hot ? (
                                <span className="shrink-0 inline-flex items-center h-[16px] px-1.5 rounded bg-[#FEE4E2] text-rise text-[9.5px] font-semibold">
                                  {c.n} 次 · 建议添加
                                </span>
                              ) : warm ? (
                                <span className="shrink-0 inline-flex items-center h-[16px] px-1.5 rounded bg-[#FFF4E0] text-[#B76E00] text-[9.5px] font-medium">
                                  {c.n} 次
                                </span>
                              ) : (
                                <span className="shrink-0 text-[9.5px] text-sub">{c.n} 次</span>
                              )}
                              {subText ? (
                                <span className="hidden sm:inline text-[10px] text-sub truncate">{subText}</span>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => void actCandidate(c.id, "add")}
                                disabled={busy}
                                className="btn-primary h-6 px-2 text-[10.5px] disabled:opacity-50"
                                title={`一键添加「${c.name}」为竞品`}
                              >
                                {candBusy === `add:${c.id}` ? "添加中…" : "一键添加"}
                              </button>
                              <button
                                type="button"
                                onClick={() => void actCandidate(c.id, "ignore")}
                                disabled={busy}
                                className="btn-ghost h-6 px-1.5 text-[10.5px] disabled:opacity-50"
                                title="忽略该疑似竞品，后续不再提醒"
                              >
                                忽略
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 rounded-lg border border-dashed border-line bg-[#FAFBFD] px-3 py-1.5 text-[10.5px] text-sub leading-relaxed">
                    竞品洞察：暂无待确认的疑似竞品。每次诊断后会自动汇总新出现的疑似品牌；也可点右上角「自动识别」按当前统计范围识别，筛选后一键添加。
                  </div>
                )}
              </SectionCard>

              {/* ───── 二、全量竞品对比（当前产品/服务） ───── */}
              {!hasData ? (
                <div className="mt-4">
                  <Card>
                    <EmptyState
                      title={`「${group.productName}」在「${SCOPE_LABEL[scope]}」范围暂无可对比的诊断数据`}
                      desc="竞品指标来自无品牌题回答，请切换到其他统计范围或完成一轮新的诊断；在此之前也可以先维护好该产品/服务的竞品与备注。"
                    />
                  </Card>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-12 gap-4 mt-4 paired-row xl:h-[560px]">
                    <div className="col-span-12 xl:col-span-5 min-h-0 xl:h-full">
                      <SectionCard
                        className="h-full flex flex-col overflow-hidden"
                        bodyClass="p-5 xl:flex-1 xl:min-h-0 overflow-y-auto scroll-thin"
                        title="声量份额 SOV（全量竞品）"
                        sub={`仅统计「${group.productName}」绑定的无品牌题（问题文本含本品牌词的一律按品牌题剔除，不计入竞品口径）；每条回答中本品牌或任一竞品出现即计 1 次；分母为该产品/服务下本品牌 + 全部竞品的提及合计；当前为「${SCOPE_LABEL[scope]}」口径`}
                        right={<Chip tone="gray">{answerCount} 条回答</Chip>}
                      >
                        <EChart option={sovOption} height={Math.max(200, 74 + allMetrics.length * 26)} />
                        <div className="mt-3 rounded-lg bg-canvas px-3 py-2.5 text-[11px] text-sub leading-relaxed space-y-1">
                          <div>
                            全量提及合计 <span className="text-ink font-num">{allMentions}</span> 次：本品牌{" "}
                            <span className="text-ink font-num">{selfMetric?.mentions ?? 0}</span> 次 / 竞品{" "}
                            <span className="text-ink font-num">{compMentions}</span> 次（来自 {questionTotal} 道无品牌题，{scopeText}，按平台汇总共 {answerCount} 条回答）。
                          </div>
                          {sampleLevel !== "ok" ? (
                            <div className="text-[#B76E00]">
                              当前口径仅 {answerCount} 条有效回答，样本{sampleLevel === "very-low" ? "很少" : "偏少"}，声量份额波动较大，仅供参考。
                            </div>
                          ) : null}
                        </div>
                      </SectionCard>
                    </div>
                    <div className="col-span-12 xl:col-span-7 min-h-0 xl:h-full">
                      <SectionCard
                        className="h-full flex flex-col overflow-hidden"
                        bodyClass="p-5 xl:flex-1 xl:min-h-0 overflow-y-auto scroll-thin"
                        title="核心指标对比"
                        sub={`提及率 / 首位率 / 声量份额 · 本品牌 vs 提及靠前的竞品（「${group.productName}」全量竞品口径）；可用右上角按钮放大 / 缩小雷达图`}
                        right={
                          <div className="flex items-center gap-2">
                            <Chip tone="blue">本品牌 vs 竞品</Chip>
                            <div
                              className="inline-flex items-center h-6 rounded-md border border-line bg-white text-[11px] overflow-hidden"
                              role="group"
                              aria-label="核心指标雷达图缩放"
                            >
                              <button
                                type="button"
                                onClick={() => setRadarZoom((z) => Math.max(0.7, Math.round((z - 0.15) * 100) / 100))}
                                disabled={radarZoom <= 0.7}
                                className="w-6 h-full text-ink hover:bg-canvas disabled:opacity-35 disabled:cursor-not-allowed leading-none"
                                title="缩小核心指标雷达图"
                                aria-label="缩小核心指标雷达图"
                              >
                                −
                              </button>
                              <span className="w-10 text-center text-[10.5px] text-sub font-num select-none">
                                {Math.round(radarZoom * 100)}%
                              </span>
                              <button
                                type="button"
                                onClick={() => setRadarZoom((z) => Math.min(1.6, Math.round((z + 0.15) * 100) / 100))}
                                disabled={radarZoom >= 1.6}
                                className="w-6 h-full text-ink hover:bg-canvas disabled:opacity-35 disabled:cursor-not-allowed leading-none"
                                title="放大核心指标雷达图"
                                aria-label="放大核心指标雷达图"
                              >
                                +
                              </button>
                              <button
                                type="button"
                                onClick={() => setRadarZoom(1)}
                                className="h-full px-1.5 border-l border-line text-[10.5px] text-sub hover:text-brand hover:bg-canvas"
                                title="还原为 100%"
                              >
                                还原
                              </button>
                            </div>
                          </div>
                        }
                      >
                        <div className="flex justify-center">
                          <div style={{ width: `${Math.round(100 * Math.min(1.25, radarZoom))}%`, maxWidth: "100%", transition: "width .15s ease" }}>
                            <EChart option={radarOption} height={Math.round(420 * radarZoom)} />
                          </div>
                        </div>
                      </SectionCard>
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-4 mt-4 paired-row xl:h-[560px]">
                    <div className="col-span-12 xl:col-span-7 min-h-0 xl:h-full">
                      <SectionCard
                        className="h-full flex flex-col overflow-hidden"
                        title="信源覆盖差异"
                        sub={`按信源自身证据归属，仅统计「${group.productName}」相关回答：信源标题 / 链接 / 域名直接包含本品牌或竞品名称、别名、型号才记 ✓（本品牌官网只归本品牌，竞品官网只归对应竞品）；仅本品牌的中标 / 采购 / 合同记录在标题不含品牌时，可结合引用回答中同一句出现标题里的机构 / 客户名与本品牌词来判定；竞品仅认信源自身的标题 / 链接 / 域名证据，通用文章、数据平台、检索页等不会因回答里提到多个品牌而被连带勾选；表格较长时可在卡片内下滑查看`}
                        right={<Chip tone="red">{coverage.filter((c) => !c.self && Object.keys(c.comp).length === 1).length} 个竞品独占站点</Chip>}
                        bodyClass="p-0 overflow-x-auto xl:flex-1 xl:min-h-0 xl:overflow-auto scroll-thin"
                      >
                        {coverage.length === 0 ? (
                          <EmptyState compact title="当前范围该产品/服务没有引用信源" desc="模型回答未挂引用，可能是关闭了联网检索。" />
                        ) : (
                          <div>
                            <table className="w-full" style={{ minWidth: 190 + compList.length * 68 }}>
                              <thead className="bg-[#FAFBFD] border-b border-line xl:sticky xl:top-0 xl:z-10">
                                <tr>
                                  <Th>域名</Th>
                                  <Th className="w-[70px] text-center">{brandShort}</Th>
                                  {compList.map((c) => (
                                    <Th key={c.id} className="w-[68px] text-center">
                                      {traceName(c.name)}
                                    </Th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {coverage.map((r) => (
                                  <tr key={r.domain} className="border-b border-line last:border-0 row-hover">
                                    <Td className="text-[12px]">{r.domain}</Td>
                                    <Td className="text-center">
                                      {r.self ? <span className="text-fall text-[13px]">✓</span> : <span className="text-[#D5DBE5]">—</span>}
                                    </Td>
                                    {compList.map((c) => (
                                      <Td key={c.id} className="text-center">
                                        {r.comp[c.id] ? <span className="text-fall text-[13px]">✓</span> : <span className="text-[#D5DBE5]">—</span>}
                                      </Td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                        {coverage.length > 0 ? (
                          <div className="px-4 py-2.5 border-t border-line text-[10px] text-sub leading-relaxed">
                            ✓ 表示「信源自身包含该品牌信息」：信源标题 / 链接 / 域名出现本品牌或竞品名称、别名、型号；本品牌官网只计本品牌，竞品官网只计该竞品；仅本品牌的中标 / 采购记录在标题不含品牌时，可结合回答同一句里的机构 / 客户名与本品牌词判定。没有上述证据的通用页面不会因同一条回答提到多个品牌而被连带记入。
                          </div>
                        ) : null}
                      </SectionCard>
                    </div>
                    <div className="col-span-12 xl:col-span-5 min-h-0 xl:h-full">
                      <SectionCard
                        className="h-full flex flex-col overflow-hidden"
                        bodyClass="p-5 xl:flex-1 xl:min-h-0 overflow-y-auto scroll-thin"
                        title="提及次数对比"
                        sub={`「${group.productName}」在「${SCOPE_LABEL[scope]}」口径共 ${answerCount} 条无品牌回答（${questionTotal} 道无品牌题、${rounds.length} 轮，按平台汇总）中，本品牌与全部竞品被提及的次数`}
                        right={<Chip tone="gray">{answerCount} 条</Chip>}
                      >
                        <EChart option={countOption} height={Math.max(200, 74 + allMetrics.length * 26)} />
                      </SectionCard>
                    </div>
                  </div>
                </>
              )}
            </>
          ) : null}
        </>
      )}

      {/* ───── 添加 / 编辑竞品弹窗 ───── */}
      {form ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-[#0F172A]/40 backdrop-blur-[2px]" onClick={() => !saving && setForm(null)} />
          <div className="relative bg-white rounded-2xl w-full max-w-[560px] shadow-2xl border border-line overflow-hidden">
            <div className="px-6 pt-5 pb-4 border-b border-line">
              <div className="text-[16px] font-semibold text-ink">{form.id ? "编辑竞品" : "添加竞品"}</div>
              <div className="text-[12px] text-sub mt-1">
                竞品归属到具体产品 / 服务，纳入该产品/服务的全量竞品分析，不会与其他产品/服务的竞品混在一起
              </div>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-ink mb-1.5">
                  所属产品 / 服务 <span className="text-rise">*</span>
                </label>
                <select
                  className="inp w-full"
                  value={form.productId}
                  onChange={(e) => setForm({ ...form, productId: e.target.value })}
                >
                  <option value="">未指定（暂不归属产品/服务）</option>
                  {state.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.kind === "service" ? "服务" : "产品"} · {p.name}
                    </option>
                  ))}
                </select>
                <div className="text-[11px] text-sub mt-1">不同产品/服务下可以分别添加同名竞品，分析口径互不影响</div>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-ink mb-1.5">
                  竞品名称 <span className="text-rise">*</span>
                </label>
                <input
                  className="inp w-full"
                  value={form.name}
                  maxLength={40}
                  autoFocus
                  placeholder="如 竞品公司全称 / 简称"
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
                <div className="text-[11px] text-sub mt-1">
                  建议填写企业或品牌的完整常用名，系统会自动拆分简称用于回答中的提及识别，无需单独设置别名
                </div>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-ink mb-1.5">备注（更详细的信息）</label>
                <textarea
                  className="inp-area w-full text-[13px] leading-relaxed"
                  rows={5}
                  maxLength={1000}
                  value={form.note}
                  placeholder={"可填写定位、主打产品线、价格带、渠道、优劣势等，便于后续竞品分析，例如：\n- 定位：面向中小企业的项目管理 SaaS\n- 主打：任务协作、进度跟踪\n- 优势：品牌知名度高、渠道覆盖广"}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                />
                <div className="text-[11px] text-sub mt-1">{form.note.length}/1000 字</div>
              </div>
              {formErr ? (
                <div className="rounded-lg border border-[#F3C9C4] bg-[#FEF6F5] px-3 py-2 text-[12px] text-rise">{formErr}</div>
              ) : null}
            </div>
            <div className="px-6 py-4 border-t border-line bg-[#FAFBFD] flex items-center justify-end gap-2">
              <button type="button" className="btn-ghost h-8" disabled={saving} onClick={() => setForm(null)}>
                取消
              </button>
              <button type="button" className="btn-primary h-8" disabled={saving} onClick={() => void submitForm()}>
                {saving ? "保存中…" : "保存"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
