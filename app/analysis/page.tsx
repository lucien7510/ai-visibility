"use client";

import { Fragment, useState } from "react";
import EmptyState from "@/components/EmptyState";
import PlatformLogo from "@/components/PlatformLogo";
import SnapshotModal from "@/components/SnapshotModal";
import { useData } from "@/components/DataProvider";
import { Card, Chip, PageHeader, Progress, SectionCard, Td, Th } from "@/components/ui";
import { fmtCST } from "@/lib/view";
import { BRAND_BIND_ID } from "@/lib/questions";
import type { AnalysisScope, PlatformView, Snapshot, StateView } from "@/lib/view";

export default function AnalysisPage() {
  const { state: liveState } = useData();
  const [open, setOpen] = useState<string | null>(null);
  const [openEngine, setOpenEngine] = useState<string | null>(null);
  /** 历史任务：选中某轮时使用该轮的状态快照展示，未选中时跟随最新实时数据 */
  const [histRunId, setHistRunId] = useState<string | null>(null);
  const [histState, setHistState] = useState<StateView | null>(null);
  const [histOpen, setHistOpen] = useState(false);
  const [histLoading, setHistLoading] = useState(false);
  /** 问答快照墙：当前选中的平台（all=全部），默认每页 6 条、每次追加 9 条（3 列布局） */
  const [snapPlat, setSnapPlat] = useState<string>("all");
  /** 问答快照墙：按产品 / 服务筛选（all=全部，__none__=未绑定） */
  const [snapProd, setSnapProd] = useState<string>("all");
  const [snapLimit, setSnapLimit] = useState(6);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  /** 可见度统计范围：本轮 / 最近 30 轮累计（默认最近 30 轮） */
  const [scope, setScope] = useState<AnalysisScope>("all");
  const state = histRunId && histState ? histState : liveState;

  if (!state) return <div className="py-24 text-center text-[13px] text-sub">加载中…</div>;

  const run = state.run;
  if (!run) {
    return (
      <div>
        <PageHeader title="可见度分析" desc="一轮采集 = 基线全部题目 × 已配置 API 的平台。每题在每个平台各跑一次，结果按平台分别留存。" />
        <Card>
          <EmptyState
            title="还没有采集任务"
            desc="点击页面顶部「发起诊断」会同时执行官网诊断与联网检索，逐题向各平台提问并留存回答与引用信源。"
          />
        </Card>
      </div>
    );
  }

  // 只展示已启用且已配置的平台：配置几个就显示几个（未配置的平台暂不显示）
  const platforms = state.platforms.filter((p) => p.enabled !== false && p.configured);

  // 可见度统计范围（本轮 / 最近 30 轮累计）：平台对比、结果矩阵与统计结论均按所选范围聚合
  const scopes = state.analysisScopes;
  const scopeData = scopes?.[scope] ?? scopes?.all ?? null;
  const scopeRow = (qid: string) => scopeData?.questions?.[qid];
  const scopeOverall = scopeData?.overall ?? {
    total: 0,
    hit: 0,
    mentioned: 0,
    rate: 0,
    avgRank: 0,
    topQuestions: 0,
    topRate: 0,
    topBrand: null,
    topBrandRate: 0,
  };
  const scopeRounds = scopeData?.rounds ?? 0;
  const scopeAnswerCount = scopeData?.answerCount ?? 0;
  const scopeQuestionCount = scopeData?.questionCount ?? 0;
  const partialRounds = scope === "all" && scopeRounds > 0 && scopeRounds < 30;
  const scopeLabel = scope === "latest" ? "本轮" : partialRounds ? `最近 30 轮累计（已累计 ${scopeRounds} 轮）` : "最近 30 轮累计";
  const scopeBtnText = (sc: AnalysisScope) =>
    sc === "all" ? (partialRounds ? `最近 30 轮（已累计 ${scopeRounds} 轮）` : "最近 30 轮") : "本轮";

  // 快照墙：按产品 / 服务筛选（未绑定的题目归「未绑定」），平台标签数量按产品筛选后的快照统计
  const productOptions = (() => {
    const counts = new Map<string, number>();
    for (const s of state.snapshots) {
      const k = s.productId ?? "__none__";
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const out: { key: string; name: string; kind: "product" | "service" | "none"; count: number }[] = [];
    const brandC = counts.get(BRAND_BIND_ID) ?? 0;
    if (brandC > 0) out.push({ key: BRAND_BIND_ID, name: "品牌", kind: "none", count: brandC });
    for (const p of state.products) {
      const c = counts.get(p.id) ?? 0;
      if (c > 0) out.push({ key: p.id, name: p.name, kind: p.kind === "service" ? "service" : "product", count: c });
    }
    const noneC = counts.get("__none__") ?? 0;
    if (noneC > 0) out.push({ key: "__none__", name: "未绑定", kind: "none", count: noneC });
    return out;
  })();
  const snapProdKey = snapProd !== "all" && productOptions.some((p) => p.key === snapProd) ? snapProd : "all";
  const prodFilteredSnaps =
    snapProdKey === "all" ? state.snapshots : state.snapshots.filter((s) => (s.productId ?? "__none__") === snapProdKey);
  const activeSnapProd = snapProdKey === "all" ? null : productOptions.find((p) => p.key === snapProdKey) ?? null;

  /**
   * 快照墙按平台分类：以设置中「已启用且已配置」的平台为准（新启用、但尚未参与最近一轮诊断的平台也一并启用展示），
   * 同时兼容本轮有快照但已停用的平台，避免历史快照丢失分类
   */
  const snapPlatforms = state.platforms
    .filter((p) => (p.configured && p.enabled !== false) || prodFilteredSnaps.some((s) => s.engineId === p.id))
    .map((p) => ({
      id: p.id,
      short: p.short ?? p.id,
      name: p.name ?? p.id,
      vendor: p.vendor ?? "",
      count: prodFilteredSnaps.filter((s) => s.engineId === p.id).length,
      error: p.error ?? null,
    }));
  const activeSnapPlat = snapPlat === "all" || snapPlatforms.some((p) => p.id === snapPlat) ? snapPlat : "all";
  const activeSnapMeta = activeSnapPlat === "all" ? null : snapPlatforms.find((p) => p.id === activeSnapPlat) ?? null;
  const snapList = activeSnapPlat === "all" ? prodFilteredSnaps : prodFilteredSnaps.filter((s) => s.engineId === activeSnapPlat);
  const running = run.status === "running";
  const totalTasks = run.total || state.questions.length;
  const answeredTasks = state.snapshots.length;
  const answeredQs = state.questions.filter((q) => q.answered);
  const duration = run.finishedAt
    ? Math.max(1, Math.round((new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime()) / 1000))
    : null;
  // 提醒本轮采集失败的平台：按该轮实际 engineErrors 列出具体平台（即使该平台随后被停用 / 清除 Key 也如实提示）
  const engineErrorEntries = Object.entries(run.engineErrors ?? {});
  const errorRows = engineErrorEntries.map(([id, info]) => ({
    id,
    name: state.platforms.find((p) => p.id === id)?.name ?? id,
    ...info,
  }));
  const runEngineCount = (run.engineIds ?? [run.engineId]).length;
  const hasEngineError = errorRows.length > 0;
  const allEnginesErrored = hasEngineError && runEngineCount > 0 && errorRows.length >= runEngineCount;
  /**
   * 平台图标标注：仅当本轮存在采集失败时标注——失败平台画红色 ✕，采集成功平台画绿色 ✓；
   * 没有采集失败则全部不标注。具体错误详情只在后台日志，前端不展示。
   */
  const markOf = (id: string, ok?: boolean): "fail" | "ok" | null => {
    if (!hasEngineError) return null;
    if (errorRows.some((r) => r.id === id)) return "fail";
    const p = state.platforms.find((x) => x.id === id);
    const success = ok ?? (!!p && p.configured && p.enabled !== false && p.inRun);
    return success ? "ok" : null;
  };

  const platStatus = (p: PlatformView) => {
    if (p.error) return <Chip tone="red">采集失败</Chip>;
    if (!p.configured) return <Chip tone="gray">未配置</Chip>;
    if (p.inRun) return <Chip tone="green">已参与本轮</Chip>;
    return <Chip tone="amber">未参与本轮</Chip>;
  };

  const runsAsc = state.runs;
  const latestRunId = runsAsc.length ? runsAsc[runsAsc.length - 1].id : null;
  const isHistory = !!run && run.id !== latestRunId;

  const viewRun = async (id: string | null) => {
    if (!id || id === latestRunId) {
      setHistRunId(null);
      setHistState(null);
      setHistOpen(false);
      return;
    }
    setHistLoading(true);
    try {
      const res = await fetch(`/api/state?runId=${encodeURIComponent(id)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as StateView;
      setHistState(data);
      setHistRunId(id);
      setHistOpen(false);
    } finally {
      setHistLoading(false);
    }
  };

  const runPlatforms = (r: (typeof runsAsc)[number]) => {
    const ids = r.engineIds ?? [r.engineId];
    const names = state.platforms.filter((p) => ids.includes(p.id)).map((p) => p.short);
    return names.length ? names.join("、") : r.model;
  };

  return (
    <div>
      <PageHeader
        title="可见度分析"
        desc="一轮采集 = 按基线全部题目 × 已配置 API 的平台逐题采集并原样落库；平台可见度对比与结果矩阵支持「本轮 / 最近 30 轮累计」两种统计范围（默认最近 30 轮），提及标注累计提及次数与平均位次，首推品牌后标注首推率；位次按回答内全部品牌（含未收录品牌）首次出现顺序统计；问答快照墙支持按平台与产品 / 服务筛选（未绑定归「未绑定」）。"
        actions={
          <button type="button" onClick={() => setHistOpen(true)} className="btn-ghost h-8">
            历史任务（{state.runs.length}）
          </button>
        }
      />

      {isHistory ? (
        <div className="mb-4 rounded-lg border border-[#F3D9A4] bg-[#FEF9EC] px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="text-[12px] text-[#8A5A00]">
            正在查看历史任务 <span className="font-medium">{run.id}</span>（{run.startedAt.replace("T", " ").slice(0, 16)} 起），非最新一轮；下方矩阵、平台统计与结论均为该轮数据。
          </div>
          <button type="button" onClick={() => void viewRun(null)} className="btn-ghost h-7 px-3 text-[12px]">
            返回最新任务
          </button>
        </div>
      ) : null}

      <Card className="p-4 mb-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-3 flex-wrap">
            <span className={`w-2 h-2 rounded-full ${running ? "bg-brand animate-pulse" : allEnginesErrored || run.failed === run.total ? "bg-rise" : hasEngineError ? "bg-[#D97706]" : "bg-fall"}`} />
            <span className="text-[13px] font-medium text-ink">{run.id}</span>
            {running ? (
              <Chip tone="blue">{run.stage === "researching" ? "竞品调研中" : "采集中"}</Chip>
            ) : allEnginesErrored || run.failed === run.total ? (
              <Chip tone="red">全部采集失败</Chip>
            ) : hasEngineError ? (
              <Chip tone="amber">部分平台采集失败</Chip>
            ) : (
              <Chip tone="green">已完成</Chip>
            )}
            <span className="text-[11px] text-sub">
              {run.startedAt.replace("T", " ").slice(0, 16)} 起 · 基线 v2.0 · {run.model}
            </span>
          </div>
          <div className="flex items-center gap-x-5 gap-y-1 flex-wrap text-[11px] text-sub">
            <span>
              采集进度 <span className="text-ink font-medium">{run.done}</span>/{totalTasks}
            </span>
            <span>
              回填率 <span className="text-ink font-medium">{totalTasks ? Math.round((answeredTasks / totalTasks) * 100) : 0}%</span>
            </span>
            <span>
              失败 <span className={`font-medium ${run.failed ? "text-rise" : "text-ink"}`}>{run.failed}</span>
            </span>
            {run.skipped ? (
              <span>
                已中止 <span className="font-medium text-[#B76E00]">{run.skipped}</span> 题
              </span>
            ) : null}
            {duration ? (
              <span>
                耗时 <span className="text-ink font-medium">{duration}s</span>
              </span>
            ) : null}
            <span>
              Token <span className="text-ink font-medium">{state.totalTokens.input + state.totalTokens.output}</span>
            </span>
            <span>
              估算成本 <span className="text-ink font-medium">¥{state.cost}</span>
            </span>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-4">
          <div className="flex-1">
            <Progress
              value={totalTasks ? (Math.min(totalTasks, run.done) / totalTasks) * 100 : 0}
              tone={running ? "#1F4FD8" : allEnginesErrored || run.failed === run.total ? "#D92D20" : hasEngineError ? "#D97706" : "#0E9F6E"}
            />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            {platforms.map((p) => (
              <span
                key={p.id}
                className={`chip border ${
                  p.error
                    ? "bg-[#FEF2F0] text-rise border-[#F3C9C4]"
                    : p.configured
                      ? p.inRun
                        ? "bg-brand-soft text-brand border-[#D5DEFB]"
                        : "bg-white text-[#475569] border-line"
                      : "bg-white text-[#B0B8C4] border-line"
                }`}
                title={p.error ? `${p.name} · 采集失败` : p.configured ? `${p.name} · ${p.model}` : "未配置 API Key"}
              >
                <span className="inline-flex items-center gap-1">
                  <PlatformLogo vendor={p.vendor} label={p.name} size={12} mark={markOf(p.id)} />
                  {p.short}
                </span>
              </span>
            ))}
          </div>
        </div>
        {run.researchNote ? (
          <div className={`mt-2 text-[11px] leading-relaxed ${run.researchNote.includes("未完成") || run.researchNote.includes("跳过") ? "text-[#B76E00]" : "text-sub"}`}>
            {run.researchNote}
          </div>
        ) : null}
      </Card>

      {!running && hasEngineError ? (
        <div className="mb-4 rounded-xl border border-[#F3C9C4] bg-[#FEF6F5] px-4 py-2.5 flex items-center gap-2 flex-wrap text-[12.5px] font-medium text-rise">
          <span className="w-1.5 h-1.5 rounded-full bg-rise shrink-0" />
          <span>本轮采集失败平台：</span>
          {errorRows.map((r) => {
            const p = state.platforms.find((x) => x.id === r.id);
            return (
              <span
                key={r.id}
                className="inline-flex items-center gap-1.5 rounded-md bg-white/85 border border-[#F3C9C4] pl-1.5 pr-2 py-0.5"
              >
                {p ? <PlatformLogo vendor={p.vendor} label={r.name} size={14} mark="fail" /> : null}
                <span className="text-[12px] text-ink font-medium">{r.name}</span>
              </span>
            );
          })}
          <span>，请联系服务商解决。</span>
        </div>
      ) : null}

      {run.error && !hasEngineError ? (
        <div className="mb-4 rounded-lg border border-[#F3C9C4] bg-[#FEF6F5] px-4 py-2.5 text-[11.5px] text-rise">
          采集失败，请联系服务商解决。
        </div>
      ) : null}

      {/* 统计范围（本轮 / 最近 30 轮累计，默认最近 30 轮） */}
      <div className="mb-3 rounded-xl border border-line bg-white px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap text-[11px] text-sub">
          <span className="text-[12px] font-medium text-ink">统计范围</span>
          <span className="text-[#D5DBE5]">|</span>
          <span>
            纳入 <span className="font-num text-ink font-medium">{scopeRounds}</span> 轮 · 有效回答{" "}
            <span className="font-num text-ink font-medium">{scopeAnswerCount}</span> 条（题 × 平台 × 轮）· 已回填{" "}
            <span className="font-num text-ink font-medium">{scopeQuestionCount}</span> 题
          </span>
          <Chip tone={scope === "latest" ? "blue" : "green"}>{scopeLabel}</Chip>
          <span className="text-[10.5px] text-[#94A3B8]">
            平台可见度对比、结果矩阵与统计结论均按此范围聚合；问答快照墙始终展示当前查看轮次的原始回答
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-line bg-white p-0.5">
            {(["latest", "all"] as AnalysisScope[]).map((sc) => (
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

      {/* ───── 平台可见度对比 ───── */}
      <SectionCard
        title="平台可见度对比"
        sub={`按平台统计「${scopeLabel}」结果：提及率 = 该平台提及本品牌的回答实例数 ÷ 有效回答实例数（题 × 轮累计）；位次按每条回答内全部品牌（本品牌 + 已收录竞品 + 未收录但可识别的品牌）首次出现顺序排序，平均位次仅统计提及本品牌的回答实例；每行同时标注累计提及次数；首推品牌后标注该品牌的首推率；仅展示已配置 API 的平台；采集失败的平台会保留展示并在图标上标注红色 ✕（其余正常平台标注绿色 ✓，无失败则不标注），失败轮次不计入统计`}
        right={<Chip tone="blue">{platforms.length} 个平台 · {scopeLabel}</Chip>}
        bodyClass="p-0"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead className="bg-[#FAFBFD] border-b border-line">
              <tr>
                <Th className="w-[150px]">平台</Th>
                <Th className="w-[100px]">状态</Th>
                <Th>模型</Th>
                <Th className="w-[104px] text-center">有效回答</Th>
                <Th className="w-[196px]">提及率 · 累计提及</Th>
                <Th className="w-[136px] text-center">平均位次（仅提及）</Th>
                <Th className="w-[100px] text-center">首位推荐率</Th>
                <Th className="w-[150px]">首推品牌 · 首推率</Th>
              </tr>
            </thead>
            <tbody>
              {platforms.map((p) => {
                const st = scopeData?.platforms?.[p.id];
                const has = !!st && st.answered > 0;
                return (
                  <tr key={p.id} className="border-b border-line row-hover">
                    <Td className="text-[12.5px] text-ink">
                      <div className="flex items-center gap-2">
                        <PlatformLogo vendor={p.vendor} label={p.name} size={18} mark={markOf(p.id)} />
                        <span>{p.name}</span>
                      </div>
                    </Td>
                    <Td>{platStatus(p)}</Td>
                    <Td className="text-[11px] text-sub font-num truncate max-w-[180px]">
                      <span title={p.model}>{p.configured ? p.model : <span className="text-[#B0B8C4]">未配置 API Key</span>}</span>
                    </Td>
                    <Td className="text-center">
                      {has ? (
                        <div className="inline-flex flex-col items-center leading-tight">
                          <span className="text-[12px] font-num text-ink">{st!.answered} 条</span>
                          <span className="text-[10px] text-sub mt-0.5">{st!.rounds} 轮</span>
                        </div>
                      ) : (
                        <span className="text-[12px] text-[#B0B8C4]">—</span>
                      )}
                    </Td>
                    <Td>
                      {has ? (
                        <div>
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 rounded-full bg-[#EEF1F6] overflow-hidden">
                              <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, st!.mentionRate)}%` }} />
                            </div>
                            <span className="text-[12px] font-num text-ink w-[46px] text-right">{st!.mentionRate.toFixed(1)}%</span>
                          </div>
                          <div className="text-[10px] text-sub mt-1">
                            累计提及 <span className="font-num text-ink font-medium">{st!.mentioned}</span> 次
                          </div>
                        </div>
                      ) : (
                        <span className="text-[12px] text-[#B0B8C4]">—</span>
                      )}
                    </Td>
                    <Td className="text-center">
                      {has && st!.avgRank ? (
                        (() => {
                          const lowSample = st!.answered > 0 && st!.mentioned / st!.answered < 0.3;
                          return (
                            <div className="inline-flex flex-col items-center leading-tight">
                              <span className={`text-[12px] font-num ${lowSample ? "text-[#B76E00]" : "text-ink"}`}>
                                #{st!.avgRank.toFixed(1)}
                              </span>
                              <span className={`text-[10px] mt-0.5 ${lowSample ? "text-[#B76E00]" : "text-sub"}`}>
                                仅 {st!.rankCount} 条提及{lowSample ? " · 样本偏少" : ""}
                              </span>
                            </div>
                          );
                        })()
                      ) : (
                        <span className="text-[12px] text-[#B0B8C4]">—</span>
                      )}
                    </Td>
                    <Td className="text-center">
                      {has ? (
                        <div className="inline-flex flex-col items-center leading-tight">
                          <span className="text-[12px] font-num text-ink">{st!.topRate.toFixed(1)}%</span>
                          <span className="text-[10px] text-sub mt-0.5">累计 {st!.top} 次</span>
                        </div>
                      ) : (
                        <span className="text-[12px] text-[#B0B8C4]">—</span>
                      )}
                    </Td>
                    <Td className="text-[12px] text-sub">
                      {has && st!.topBrand ? (
                        <div className="leading-tight">
                          <span className="block truncate max-w-[138px] text-ink" title={st!.topBrand}>{st!.topBrand}</span>
                          <span className="text-[10px] text-sub">首推率 {st!.topBrandRate.toFixed(1)}%</span>
                        </div>
                      ) : (
                        "—"
                      )}
                    </Td>
                  </tr>
                );
              })}
              <tr className="bg-[#FAFBFD]">
                <Td className="text-[12.5px] text-ink font-medium">全部平台合计</Td>
                <Td className="text-[11px] text-sub">跨平台汇总</Td>
                <Td className="text-[11px] text-sub">任一平台提及即计为提及</Td>
                <Td className="text-center">
                  <div className="inline-flex flex-col items-center leading-tight">
                    <span className="text-[12px] font-num text-ink">{scopeAnswerCount} 条</span>
                    <span className="text-[10px] text-sub mt-0.5">{scopeOverall.total} 题</span>
                  </div>
                </Td>
                <Td>
                  <div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-[#EEF1F6] overflow-hidden">
                        <div className="h-full rounded-full bg-[#0E9F6E]" style={{ width: `${Math.min(100, scopeOverall.rate)}%` }} />
                      </div>
                      <span className="text-[12px] font-num text-ink w-[46px] text-right">{scopeOverall.rate.toFixed(1)}%</span>
                    </div>
                    <div className="text-[10px] text-sub mt-1">
                      累计提及 <span className="font-num text-ink font-medium">{scopeOverall.mentioned}</span> 次
                    </div>
                  </div>
                </Td>
                <Td className="text-center text-[12px] font-num text-ink">
                  {scopeOverall.avgRank ? `#${scopeOverall.avgRank.toFixed(1)}` : <span className="text-[#B0B8C4]">—</span>}
                </Td>
                <Td className="text-center">
                  <div className="inline-flex flex-col items-center leading-tight">
                    <span className="text-[12px] font-num text-ink">{scopeOverall.topRate.toFixed(1)}%</span>
                    <span className="text-[10px] text-sub mt-0.5">{scopeOverall.topQuestions} 题首推</span>
                  </div>
                </Td>
                <Td className="text-[12px] text-sub">
                  {scopeOverall.topBrand ? (
                    <div className="leading-tight">
                      <span className="block truncate max-w-[138px] text-ink" title={scopeOverall.topBrand}>{scopeOverall.topBrand}</span>
                      <span className="text-[10px] text-sub">首推率 {scopeOverall.topBrandRate.toFixed(1)}%</span>
                    </div>
                  ) : (
                    "—"
                  )}
                </Td>
              </tr>
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* ───── 结果矩阵（按平台列展示结果与位次） ───── */}
      <div className="mt-4">
        <SectionCard
          title="结果矩阵"
          sub={`按「${scopeLabel}」聚合：每道题在各平台的结果并列展示，已提及的格子标注累计提及次数与平均位次；位次 = 回答中所有品牌（本品牌 + 已收录竞品 + 未收录但可识别的品牌）按首次出现位置排序后的本品牌序位（#1 最靠前）；首推品牌后标注该题内的首推率；点击任意一行可展开当前查看轮次的问答快照与引用信源`}
          right={<Chip tone="blue">{platforms.length} 个平台 · {state.questions.length} 题 · {scopeLabel}</Chip>}
          bodyClass="p-0"
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] table-fixed">
              <colgroup>
                <col style={{ width: 46 }} />
                <col style={{ width: 212 }} />
                {platforms.map((p) => (
                  <col key={p.id} style={{ width: 104 }} />
                ))}
                <col style={{ width: 96 }} />
              </colgroup>
              <thead className="bg-[#FAFBFD] border-b border-line">
                <tr>
                  <Th>序号</Th>
                  <Th>问题</Th>
                  {platforms.map((p) => (
                    <Th key={p.id} className="text-center">
                      <div className="leading-tight">
                        <div className="flex items-center justify-center gap-1 truncate" title={p.name}>
                          <PlatformLogo vendor={p.vendor} label={p.name} size={14} mark={markOf(p.id)} />
                          <span className="truncate" title={p.name}>{p.short}</span>
                        </div>
                        <div className="text-[10px] font-normal text-sub">
                          {p.inRun ? "结果 / 位次" : "未参与本轮"}
                        </div>
                      </div>
                    </Th>
                  ))}
                  <Th>首推品牌</Th>
                </tr>
              </thead>
              <tbody>
                {state.questions.map((q) => {
                  const isOpen = open === q.id;
                  const snaps = state.snapshots.filter((s) => s.qid === q.id);
                  const configuredSnaps = snaps.filter((s) => platforms.some((p) => p.id === s.engineId && p.configured));
                  const activeEng =
                    openEngine && snaps.some((s) => s.engineId === openEngine)
                      ? openEngine
                      : configuredSnaps[0]?.engineId ?? platforms.find((p) => p.configured)?.id ?? null;
                  const snap = activeEng ? snaps.find((s) => s.engineId === activeEng) : undefined;
                  const activePlat = platforms.find((p) => p.id === activeEng);
                  return (
                    <Fragment key={q.id}>
                      <tr
                        onClick={() => {
                          setOpen(isOpen ? null : q.id);
                          setOpenEngine(null);
                        }}
                        className={`border-b border-line cursor-pointer row-hover align-top ${isOpen ? "bg-[#FAFBFD]" : ""}`}
                      >
                        <Td className="font-num text-[12px] text-sub pt-3">{q.seq}</Td>
                        <Td className="py-2.5">
                          <span className="inline-flex items-start gap-1.5">
                            <svg
                              width="10"
                              height="10"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="#94A3B8"
                              strokeWidth="2.5"
                              className={`transition-transform shrink-0 mt-1 ${isOpen ? "rotate-90" : ""}`}
                            >
                              <path d="M9 6l6 6-6 6" />
                            </svg>
                            <span className="text-[12.5px] leading-snug break-words">{q.text}</span>
                          </span>
                        </Td>
                        {platforms.map((p) => {
                          if (!p.configured) {
                            return (
                              <Td key={p.id} className="text-center py-2.5">
                                <span className="text-[11px] text-[#B0B8C4]">未配置</span>
                              </Td>
                            );
                          }
                          const r = q.byPlatform[p.id];
                          const cell = scopeRow(q.id)?.byPlatform[p.id];
                          if (!cell || !cell.answered) {
                            return (
                              <Td key={p.id} className="text-center py-2.5">
                                {r?.error ? (
                                  <span className="text-[11px] text-rise">采集失败</span>
                                ) : (
                                  <span className="text-[11px] text-[#B0B8C4]">{running ? "采集中" : "未回填"}</span>
                                )}
                              </Td>
                            );
                          }
                          return (
                            <Td key={p.id} className="text-center py-2.5">
                              <div className="flex flex-col items-center gap-1">
                                {cell.mentioned > 0 ? <Chip tone="green">提及</Chip> : <Chip tone="gray">未提及</Chip>}
                                <span className="text-[11px] font-num text-sub leading-none">提及 {cell.mentioned} 次</span>
                                <span className="text-[11px] font-num text-sub leading-none">
                                  {cell.avgRank ? `平均位次 #${cell.avgRank.toFixed(1)}` : "—"}
                                </span>
                              </div>
                            </Td>
                          );
                        })}
                        <Td className="text-[12px] text-sub py-2.5">
                          {(() => {
                            const row = scopeRow(q.id);
                            if (!row?.firstBrand) return "—";
                            return (
                              <div className="leading-tight">
                                <span className="block truncate max-w-[150px] text-ink" title={row.firstBrand}>{row.firstBrand}</span>
                                <span className="text-[10px] text-sub">首推率 {row.firstBrandRate.toFixed(1)}%</span>
                              </div>
                            );
                          })()}
                        </Td>
                      </tr>
                      {isOpen ? (
                        <tr className="border-b border-line bg-[#FAFBFD]">
                          <td colSpan={platforms.length + 3} className="px-4 py-4">
                            <div className="flex items-center gap-2 flex-wrap mb-3">
                              {platforms.map((p) => {
                                const ok = p.configured;
                                const on = activeEng === p.id;
                                const s = snaps.find((x) => x.engineId === p.id);
                                return (
                                  <button
                                    key={p.id}
                                    type="button"
                                    disabled={!ok}
                                    onClick={() => setOpenEngine(p.id)}
                                    title={ok ? p.model : "未配置 API Key"}
                                    className={`px-2.5 h-7 rounded-lg border text-[11px] transition-colors ${
                                      !ok
                                        ? "border-line bg-white text-[#B0B8C4] cursor-not-allowed"
                                        : on
                                          ? "border-[#B9C8F5] bg-brand-soft text-brand font-medium"
                                          : "border-line bg-white text-[#475569] hover:border-[#C9D4E8]"
                                    }`}
                                  >
                                    <span className="inline-flex items-center gap-1">
                                      <PlatformLogo vendor={p.vendor} label={p.name} size={14} mark={markOf(p.id)} />
                                      {p.short}
                                    </span>
                                    {s ? (s.mentioned ? " · 提及" : " · 未提及") : ""}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="grid grid-cols-12 gap-4 resp-12">
                              <div className="col-span-8">
                                <div className="flex items-center gap-2 mb-2">
                                  <span className="text-[11px] text-sub">
                                    问答快照{activePlat ? ` · ${activePlat.name}（${activePlat.model}）` : ""}
                                  </span>
                                  <Chip tone="gray">原样留存</Chip>
                                </div>
                                <div className="rounded-lg border border-line bg-white p-3.5">
                                  <p className="text-[12px] text-[#3D4757] leading-relaxed whitespace-pre-wrap">
                                    {snap?.answer || (activePlat && !activePlat.configured ? "该平台未配置 API Key，未参与采集。" : "该题在该平台尚未回填，或本次调用失败。")}
                                  </p>
                                </div>
                              </div>
                              <div className="col-span-4">
                                <div className="text-[11px] text-sub mb-2">引用信源（{snap?.citations?.length ?? 0}）</div>
                                <div className="space-y-1.5">
                                  {(snap?.citations ?? []).length ? (
                                    snap!.citations.map((c) => (
                                      <a
                                        key={c.url}
                                        href={c.url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex items-center justify-between rounded-lg border border-line bg-white px-2.5 py-1.5 hover:border-[#C9D4E8]"
                                      >
                                        <span className="text-[11px] text-ink truncate">{c.domain}</span>
                                        <span className="text-[10px] text-brand">↗</span>
                                      </a>
                                    ))
                                  ) : (
                                    <div className="rounded-lg border border-dashed border-line px-2.5 py-3 text-center text-[11px] text-[#B0B8C4]">
                                      无引用信源
                                    </div>
                                  )}
                                </div>
                                <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                                  <div className="rounded-lg bg-white border border-line p-2">
                                    <div className="text-sub">绑定品牌 / 产品</div>
                                    <div className="text-ink mt-0.5 truncate">
                                      {q.productId === BRAND_BIND_ID
                                        ? `品牌 · ${state.brand.shortName || state.brand.name || "本品牌"}`
                                        : q.productId
                                          ? state.products.find((p) => p.id === q.productId)?.name
                                          : "不绑定"}
                                    </div>
                                  </div>
                                  <div className="rounded-lg bg-white border border-line p-2">
                                    <div className="text-sub">权重</div>
                                    <div className="text-ink mt-0.5 font-num">{q.weight.toFixed(1)}</div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>

      <div className="grid grid-cols-12 gap-4 mt-4 resp-12">
        <div className="col-span-4">
          <Card className="p-5 h-full">
            <div className="sec-title">{scope === "latest" ? "本轮结论" : "累计结论（最近 30 轮）"}</div>
            <div className="mt-3 space-y-3">
              {[
                {
                  k: "被提及",
                  v: `${scopeOverall.hit} 题`,
                  s: `${scopeOverall.total} 道已回填题，${scopeOverall.rate.toFixed(1)}% 提及率 · 累计提及 ${scopeOverall.mentioned} 次`,
                  tone: scopeOverall.hit ? "text-rise" : "text-ink",
                },
                {
                  k: "首位推荐",
                  v: `${scopeOverall.topQuestions} 题`,
                  s: `任一平台位次 #1 · 首推率 ${scopeOverall.topRate.toFixed(1)}%${scopeOverall.topBrand ? ` · 首推品牌 ${scopeOverall.topBrand}` : ""}`,
                  tone: scopeOverall.topQuestions ? "text-rise" : "text-sub",
                },
                { k: "参与平台", v: `${platforms.filter((p) => p.inRun).length} 个`, s: `已配置 ${platforms.length} 个平台${errorRows.length ? ` · 采集失败 ${errorRows.length} 个` : ""}`, tone: "text-ink" },
                { k: "信源总数", v: `${state.kpi.sources} 条`, s: `本轮官网曝光 ${state.kpi.officialExposure} 次`, tone: "text-ink" },
              ].map((r) => (
                <div key={r.k} className="flex items-center justify-between">
                  <span className="text-[12px] text-sub">{r.k}</span>
                  <div className="text-right">
                    <div className={`text-[13px] font-medium ${r.tone}`}>{r.v}</div>
                    <div className="text-[10px] text-[#B0B8C4]">{r.s}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="col-span-4">
          <Card className="p-5 h-full">
            <div className="sec-title">采集参数</div>
            <div className="mt-3 space-y-2 text-[11px]">
              {[
                ["参与平台", platforms.filter((p) => p.inRun).map((p) => p.short).join("、") || "—"],
                ["模型", platforms.filter((p) => p.inRun).map((p) => p.model).join(" / ") || run.model],
                ["temperature", String(state.settings.temperature)],
                ["并发", String(state.settings.concurrency)],
                ["超时", "120s / 题"],
                ["快照留存", "全文 + 引用"],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2">
                  <span className="text-sub shrink-0">{k}</span>
                  <span className="text-ink font-num truncate" title={v}>{v}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 p-2.5 rounded-lg bg-canvas">
              <p className="text-[10px] text-sub leading-relaxed">
                单次采样存在波动。同一题隔天再问，措辞与引用都会变。跨期对比看趋势，不看单题。
              </p>
            </div>
          </Card>
        </div>

        <div className="col-span-4">
          <Card className="p-5 h-full">
            <div className="sec-title">回填情况</div>
            <p className="text-[11px] text-sub mt-2 leading-relaxed">
              {answeredQs.length === state.questions.length && answeredTasks === totalTasks
                ? "本轮全部平台回填率 100%，可下趋势结论。"
                : `已回填 ${answeredQs.length}/${state.questions.length} 题（答题记录 ${answeredTasks}/${totalTasks} 条）。某个平台回填率低于 70% 时不建议下趋势结论。`}
            </p>
            <div className="mt-3">
              <Progress value={totalTasks ? (answeredTasks / totalTasks) * 100 : 0} tone={answeredTasks === totalTasks ? "#0E9F6E" : "#E8A33D"} />
            </div>
          </Card>
        </div>
      </div>

      {/* 问答快照墙（从总览整体移入）：按平台分类，原样留存模型回答 */}
      <div className="mt-4">
        <div className="h-full [&>.card]:h-full">
          <SectionCard
            title="问答快照墙"
            sub={`共 ${state.snapshots.length} 条 · 支持按平台、产品 / 服务筛选（未绑定题目的归「未绑定」），原样留存模型回答，点击任意一条查看完整回复与引用信源`}
            right={<Chip tone="green">{state.layers.overall.hit} 条提及</Chip>}
          >
            {productOptions.length ? (
              <div className="flex items-center gap-1.5 flex-wrap mb-2">
                <span className="text-[11px] text-sub mr-1">产品 / 服务</span>
                <button
                  type="button"
                  onClick={() => {
                    setSnapProd("all");
                    setSnapLimit(6);
                  }}
                  className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border text-[11px] transition-colors ${
                    snapProdKey === "all"
                      ? "border-[#B9C8F5] bg-brand-soft text-brand font-medium"
                      : "border-line bg-white text-[#475569] hover:border-[#C9D4E8]"
                  }`}
                >
                  全部
                  <span className="font-num opacity-70">{state.snapshots.length}</span>
                </button>
                {productOptions.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    title={p.name}
                    onClick={() => {
                      setSnapProd(p.key);
                      setSnapLimit(6);
                    }}
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border text-[11px] transition-colors ${
                      snapProdKey === p.key
                        ? "border-[#B9C8F5] bg-brand-soft text-brand font-medium"
                        : "border-line bg-white text-[#475569] hover:border-[#C9D4E8]"
                    }`}
                  >
                    {p.kind === "service" ? (
                      <span className="text-[9.5px] px-1 rounded bg-[#F3E8FF] text-[#7C3AED]">服务</span>
                    ) : null}
                    <span className="max-w-[130px] truncate">{p.name}</span>
                    <span className="font-num opacity-70">{p.count}</span>
                  </button>
                ))}
              </div>
            ) : null}
            <div className="flex items-center gap-1.5 flex-wrap mb-3.5">
              <span className="text-[11px] text-sub mr-1">平台</span>
              <button
                type="button"
                onClick={() => {
                  setSnapPlat("all");
                  setSnapLimit(6);
                }}
                className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border text-[11px] transition-colors ${
                  activeSnapPlat === "all"
                    ? "border-[#B9C8F5] bg-brand-soft text-brand font-medium"
                    : "border-line bg-white text-[#475569] hover:border-[#C9D4E8]"
                }`}
              >
                全部平台
                <span className="font-num opacity-70">{prodFilteredSnaps.length}</span>
              </button>
              {snapPlatforms.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.name}
                  onClick={() => {
                    setSnapPlat(p.id);
                    setSnapLimit(6);
                  }}
                  className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border text-[11px] transition-colors ${
                    activeSnapPlat === p.id
                      ? "border-[#B9C8F5] bg-brand-soft text-brand font-medium"
                      : "border-line bg-white text-[#475569] hover:border-[#C9D4E8]"
                  }`}
                >
                  <PlatformLogo vendor={p.vendor} label={p.name} size={14} mark={markOf(p.id)} />
                  {p.short}
                  <span className="font-num opacity-70">{p.count}</span>
                </button>
              ))}
            </div>
            {snapList.length ? (
              <div className="grid grid-cols-3 gap-3 resp-3">
                {snapList.slice(0, snapLimit).map((s) => (
                  <div
                    key={s.id}
                    onClick={() => setSnap(s)}
                    className="cursor-pointer rounded-lg border border-line p-3.5 hover:border-[#C9D4E8] hover:bg-[#FCFDFE] transition-colors flex flex-col"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[12px] font-medium text-ink leading-snug">{s.question}</span>
                      {s.mentioned ? <Chip tone="green">提及 #{s.rank}</Chip> : <Chip tone="red">未提及</Chip>}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] text-[#64748B] bg-canvas px-1.5 py-0.5 rounded">
                        {s.productName ?? "未绑定"}
                      </span>
                      {s.engineName ? <span className="text-[10px] text-[#94A3B8]">{s.engineName}</span> : null}
                    </div>
                    <p className="text-[11px] text-sub mt-2 leading-relaxed line-clamp-3 flex-1">{s.answer}</p>
                    <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-line">
                      <div className="flex items-center gap-1 flex-wrap">
                        {s.cited.slice(0, 2).map((c) => (
                          <a
                            key={c}
                            href={/^https?:\/\//.test(c) ? c : `https://${c}`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-[10px] text-[#7B8794] bg-canvas px-1.5 py-0.5 rounded hover:text-brand truncate max-w-[110px]"
                          >
                            {c}
                          </a>
                        ))}
                        {s.cited.length > 2 ? <span className="text-[10px] text-[#B0B8C4]">+{s.cited.length - 2}</span> : null}
                      </div>
                      <span className="text-[10px] text-brand shrink-0">查看回复 →</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                compact
                title={
                  activeSnapProd
                    ? `「${activeSnapProd.name}」${activeSnapMeta ? ` · ${activeSnapMeta.short}` : ""} 暂无问答快照`
                    : activeSnapMeta
                      ? `${activeSnapMeta.short} 暂无问答快照`
                      : "暂无问答快照"
                }
                desc={
                  activeSnapMeta?.error
                    ? "该平台本轮采集失败，请联系服务商解决。"
                    : activeSnapProd && activeSnapMeta
                      ? `该平台已启用但当前产品 / 服务「${activeSnapProd.name}」下暂无快照，可切换平台或产品 / 服务查看。`
                      : "该平台已在「系统设置」启用，尚未参与最近一轮诊断；发起一轮新诊断后会自动留存问答快照。"
                }
              />
            )}
            {snapList.length > 6 ? (
              <div className="mt-3.5 flex flex-col items-center gap-1.5">
                <span className="text-[10px] text-sub">
                  已展示 {Math.min(snapLimit, snapList.length)} / {snapList.length} 条
                </span>
                {snapLimit < snapList.length ? (
                  <button
                    type="button"
                    onClick={() => setSnapLimit((n) => Math.min(snapList.length, n + 9))}
                    className="btn h-8 px-4 text-[12px] border border-line bg-white hover:bg-canvas text-ink"
                  >
                    查看更多（剩余 {snapList.length - snapLimit} 条）
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSnapLimit(6)}
                    className="btn h-8 px-4 text-[12px] border border-line bg-white hover:bg-canvas text-sub"
                  >
                    收起
                  </button>
                )}
              </div>
            ) : null}
          </SectionCard>
        </div>
      </div>

      {/* 历史任务弹窗 */}
      {histOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-[#0F172A]/40 backdrop-blur-[2px]" onClick={() => setHistOpen(false)} />
          <div className="relative bg-white rounded-2xl w-full max-w-[860px] shadow-2xl border border-line overflow-hidden">
            <div className="px-6 pt-5 pb-4 border-b border-line flex items-start justify-between gap-4">
              <div>
                <div className="text-[16px] font-semibold text-ink">历史任务</div>
                <div className="text-[12px] text-sub mt-1">
                  共 {state.runs.length} 轮诊断记录，点击「查看该轮」可将页面切换为该轮的任务数据（矩阵、平台统计与结论）
                </div>
              </div>
              <button type="button" onClick={() => setHistOpen(false)} className="text-[12px] text-sub hover:text-ink shrink-0">
                关闭 ✕
              </button>
            </div>
            <div className="max-h-[62vh] overflow-y-auto">
              {state.runs.length === 0 ? (
                <EmptyState compact title="暂无历史任务" desc="发起一次诊断后，这里会记录每轮任务的执行情况。" />
              ) : (
                <table className="w-full min-w-[720px]">
                  <thead className="bg-[#FAFBFD] border-b border-line sticky top-0 z-10">
                    <tr>
                      <Th className="w-[190px]">任务</Th>
                      <Th className="w-[140px]">开始时间</Th>
                      <Th className="w-[90px]">状态</Th>
                      <Th className="w-[110px]">采集进度</Th>
                      <Th className="w-[70px] text-center">失败</Th>
                      <Th>平台 / 模型</Th>
                      <Th className="w-[100px] text-right">操作</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...state.runs].reverse().map((r) => {
                      const isLatest = r.id === latestRunId;
                      const viewing = r.id === run.id;
                      return (
                        <tr
                          key={r.id}
                          className={`border-b border-line last:border-0 align-middle ${viewing ? "bg-brand-soft/40" : "row-hover"}`}
                        >
                          <Td className="text-[12px] font-num text-ink">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate max-w-[150px]" title={r.id}>{r.id}</span>
                              {isLatest ? <Chip tone="blue">最新</Chip> : null}
                            </div>
                          </Td>
                          <Td className="text-[12px] text-sub font-num">{r.startedAt.replace("T", " ").slice(0, 16)}</Td>
                          <Td>
                            {r.status === "running" ? (
                              <Chip tone="blue">采集中</Chip>
                            ) : r.engineErrors && Object.keys(r.engineErrors).length ? (
                              Object.keys(r.engineErrors).length >= (r.engineIds ?? [r.engineId]).length ? (
                                <Chip tone="red">全部采集失败</Chip>
                              ) : (
                                <Chip tone="amber">部分采集失败</Chip>
                              )
                            ) : r.status === "failed" || r.failed === r.total ? (
                              <Chip tone="red">失败</Chip>
                            ) : r.status === "aborted" ? (
                              <Chip tone="amber">已中止</Chip>
                            ) : (
                              <Chip tone="green">已完成</Chip>
                            )}
                          </Td>
                          <Td className="text-[12px] font-num text-ink">
                            {r.done}/{r.total}
                          </Td>
                          <Td className="text-center text-[12px] font-num">
                            <span className={r.failed ? "text-rise" : "text-sub"}>{r.failed}</span>
                          </Td>
                          <Td className="text-[11px] text-sub max-w-[220px]">
                            <span className="block truncate" title={`${runPlatforms(r)} · ${r.model}`}>
                              {runPlatforms(r)}
                            </span>
                          </Td>
                          <Td className="text-right">
                            {viewing ? (
                              <span className="text-[12px] text-brand font-medium">查看中</span>
                            ) : (
                              <button
                                type="button"
                                disabled={histLoading}
                                onClick={() => void viewRun(r.id)}
                                className="text-[12px] text-brand hover:underline disabled:opacity-50"
                              >
                                {isLatest ? "回到最新" : "查看该轮"}
                              </button>
                            )}
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            <div className="px-6 py-3 border-t border-line bg-[#FAFBFD] text-[11px] text-sub flex items-center justify-between gap-3">
              <span>历史任务数据为当时落库的回答与快照；竞品/产品词表与当前配置可能不同。</span>
              <button type="button" onClick={() => setHistOpen(false)} className="btn-ghost h-7 px-3 text-[12px]">
                关闭
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <SnapshotModal snap={snap} engineName={snap?.engineName ?? state.engine?.name} onClose={() => setSnap(null)} />
    </div>
  );
}
