"use client";

import { useEffect, useState } from "react";
import EmptyState from "@/components/EmptyState";
import PlatformLogo from "@/components/PlatformLogo";
import { useData } from "@/components/DataProvider";
import { Card, Chip, PageHeader, SectionCard } from "@/components/ui";
import type { SourceItem } from "@/lib/view";

/** 类型筛选分组：三方机构 = 媒体 + 机构；未归入其他分组的类型（如学术）计入「其他」 */
const kinds = ["全部", "官网", "三方机构", "企业信息", "百科", "电商", "自媒体", "其他"] as const;
const kindGroup = (raw: string): (typeof kinds)[number] => {
  if (raw === "官网") return "官网";
  if (raw === "媒体" || raw === "机构") return "三方机构";
  if (raw === "企业信息") return "企业信息";
  if (raw === "百科") return "百科";
  if (raw === "电商") return "电商";
  if (raw === "自媒体") return "自媒体";
  return "其他";
};
const kindTone: Record<string, string> = {
  官网: "blue",
  三方机构: "green",
  媒体: "green",
  机构: "gray",
  企业信息: "gray",
  百科: "purple",
  电商: "amber",
  学术: "gray",
  自媒体: "gray",
  其他: "gray",
};
type OwnerFilter = "all" | "self" | "other";

const hitDate = (s: SourceItem) => (s.lastSeen ? s.lastSeen.slice(0, 10) : "—");

export default function SourcesPage() {
  const { state, refresh } = useData();
  const [kind, setKind] = useState<(typeof kinds)[number]>("全部");
  const [owner, setOwner] = useState<OwnerFilter>("all");
  const [busyUrl, setBusyUrl] = useState<string | null>(null);
  /** 平台筛选：all=全部已启用平台；否则为单个平台 engineId */
  const [platform, setPlatform] = useState<string>("all");
  /** 按域名聚合弹窗 */
  const [domainOpen, setDomainOpen] = useState(false);

  // 平台被关闭 / 清除 Key 后自动回到「全部平台」
  useEffect(() => {
    if (!state || platform === "all") return;
    const p = state.platforms.find((x) => x.id === platform);
    if (!p || !p.configured || !p.enabled) setPlatform("all");
  }, [state, platform]);

  // 域名聚合弹窗：Esc 关闭、锁定页面滚动
  useEffect(() => {
    if (!domainOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDomainOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [domainOpen]);

  if (!state) return <div className="py-24 text-center text-[13px] text-sub">加载中…</div>;

  /** 设置中已启用且已配置的平台（与后端统计口径一致），按平台偏好的生效顺序排列 */
  const prefs = state.platformSourcePrefs ?? [];
  const prefOrder = new Map(prefs.map((p, i) => [p.engineId, i] as const));
  const configuredPlatforms = state.platforms
    .filter((p) => p.configured && p.enabled)
    .sort((a, b) => (prefOrder.get(a.id) ?? 999) - (prefOrder.get(b.id) ?? 999));
  const activePlatform = platform === "all" ? null : configuredPlatforms.find((p) => p.id === platform) ?? null;
  const stateSources = state.sources ?? [];

  // 选中某个平台时，按该平台的命中次数 / 最近命中时间 / 轮次重新展开信源；「全部平台」使用后端已汇总的启用平台数据
  const all: SourceItem[] = stateSources
    .map((s) => {
      if (platform === "all") return s;
      const ph = s.platformHits?.[platform];
      if (!ph || ph.hits <= 0) return null;
      return {
        ...s,
        hits: ph.hits,
        lastSeen: ph.lastHitAt,
        runs: ph.runs,
        qids: ph.qids,
      };
    })
    .filter((s): s is SourceItem => !!s)
    // 按命中引用次数从高到低；次数相同按最近命中日期从新到旧
    .sort(
      (a, b) =>
        b.hits - a.hits ||
        ((a.lastSeen ?? "") === (b.lastSeen ?? "") ? 0 : (a.lastSeen ?? "") < (b.lastSeen ?? "") ? 1 : -1) ||
        a.title.localeCompare(b.title, "zh-Hans-CN")
    );

  // 各平台对应的信源数（用于平台切换按钮）
  const platformSourceCount = new Map<string, number>();
  for (const s of stateSources) {
    for (const [id, ph] of Object.entries(s.platformHits ?? {})) {
      if (ph.hits > 0) platformSourceCount.set(id, (platformSourceCount.get(id) ?? 0) + 1);
    }
  }
  const platformShort = new Map<string, string>();
  for (const p of configuredPlatforms) platformShort.set(p.id, p.short);
  for (const p of prefs) if (!platformShort.has(p.engineId)) platformShort.set(p.engineId, p.short || p.name);

  // 归属为主筛选，类型为次级筛选：类型数量随当前选中的归属变化
  const ownerScope = all.filter(
    (s) => owner === "all" || (owner === "self" ? !s.nonSelf : !!s.nonSelf)
  );
  const kindCount = (k: (typeof kinds)[number]) =>
    k === "全部" ? ownerScope.length : ownerScope.filter((s) => kindGroup(s.kind) === k).length;
  const base = ownerScope.filter((s) => kind === "全部" || kindGroup(s.kind) === kind);
  const selfListAll = base.filter((s) => !s.nonSelf);
  const otherListAll = base.filter((s) => !!s.nonSelf);

  const domainMap = new Map<string, { hits: number; official: boolean }>();
  for (const s of all) {
    const cur = domainMap.get(s.domain) ?? { hits: 0, official: s.official };
    cur.hits += s.hits;
    if (s.official) cur.official = true;
    domainMap.set(s.domain, cur);
  }
  const domainRank = Array.from(domainMap.entries())
    .sort((a, b) => b[1].hits - a[1].hits)
    .slice(0, 8);
  /** 按域名聚合（弹窗）：每个域名的信源数、命中合计、自身/非自身条数、类型与代表标题 */
  const domainGroups = Array.from(domainMap.entries())
    .map(([domain, v]) => {
      const list = all.filter((s) => s.domain === domain);
      return {
        domain,
        hits: v.hits,
        official: v.official,
        count: list.length,
        self: list.filter((s) => !s.nonSelf).length,
        other: list.filter((s) => s.nonSelf).length,
        kinds: Array.from(new Set(list.map((s) => kindGroup(s.kind)))),
        titles: list
          .slice()
          .sort((a, b) => b.hits - a.hits)
          .map((s) => s.title)
          .slice(0, 3),
      };
    })
    .sort((a, b) => b.hits - a.hits || b.count - a.count || a.domain.localeCompare(b.domain));

  const totalHits = all.reduce((sum, x) => sum + x.hits, 0);
  const maxHits = domainRank[0]?.[1].hits ?? 1;
  const domains = domainMap.size;
  const selfCount = all.filter((s) => !s.nonSelf).length;
  const otherCount = all.filter((s) => !!s.nonSelf).length;
  const autoSelfListed = all.filter((s) => !s.nonSelf && typeof s.manualSelf !== "boolean").length;
  const autoOtherListed = all.filter((s) => !!s.nonSelf && typeof s.manualSelf !== "boolean").length;
  const manualSelfListed = all.filter((s) => !s.nonSelf && typeof s.manualSelf === "boolean").length;
  const manualOtherListed = all.filter((s) => !!s.nonSelf && typeof s.manualSelf === "boolean").length;

  const setManual = async (s: SourceItem, manualSelf: boolean | null) => {
    setBusyUrl(s.url);
    try {
      await fetch("/api/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: s.url, manualSelf }),
      });
      await refresh();
    } finally {
      setBusyUrl(null);
    }
  };

  /** 归属判定说明：自动结果 + 手动修改状态 */
  const ownershipNote = (s: SourceItem) => {
    const autoText = s.autoSelf
      ? `自动判定：${s.selfVia || "提及品牌事实"}`
      : "自动判定：信源标题 / 链接 / 域名、中标采购记录内容均未包含本品牌事实，也非品牌官方自媒体账号";
    if (typeof s.manualSelf === "boolean") {
      return `手动改为${s.manualSelf ? "自身资产" : "非自身资产"} · ${autoText}`;
    }
    return autoText;
  };

  /** 全部平台视图下展示该信源在各平台的命中分布 */
  const platformBreakdown = (s: SourceItem) =>
    Object.entries(s.platformHits ?? {})
      .filter(([, v]) => v.hits > 0)
      .sort((a, b) => b[1].hits - a[1].hits)
      .map(([id, v]) => `${platformShort.get(id) ?? id} ${v.hits}`);

  const renderList = (items: SourceItem[], emptyTitle: string, emptyDesc: string) => {
    if (!items.length) return <EmptyState compact title={emptyTitle} desc={emptyDesc} />;
    return (
      <div className="space-y-1.5">
        {items.map((s) => {
          const breakdown = platformBreakdown(s);
          return (
            <div
              key={s.id}
              className={`group flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 rounded-lg border hover:border-[#C9D4E8] hover:bg-[#FCFDFE] transition-colors ${
                s.nonSelf ? "border-dashed border-[#E3D6C2] bg-[#FFFCF7]" : "border-line"
              }`}
            >
              <div className={`w-7 h-7 rounded-md flex items-center justify-center text-[10px] font-medium shrink-0 ${s.official ? "bg-brand-soft text-brand" : s.nonSelf ? "bg-[#FBF0DF] text-[#B76E00]" : "bg-canvas text-[#7B8794]"}`}>
                {s.domain[0]?.toUpperCase()}
              </div>
              <div className="min-w-0 flex-1 basis-[calc(100%-44px)] sm:basis-auto">
                <div className="flex items-center gap-2 flex-wrap">
                  <a href={s.url} target="_blank" rel="noreferrer" className="text-[12.5px] text-ink truncate hover:text-brand max-w-[440px]">
                    {s.title}
                  </a>
                  {s.official ? <Chip tone="blue">自有官网</Chip> : null}
                  {s.nonSelf ? <Chip tone="amber">非自身资产</Chip> : <Chip tone="green">自身资产</Chip>}
                  {typeof s.manualSelf === "boolean" ? <Chip tone="purple">手动修改</Chip> : <Chip tone="gray">自动判定</Chip>}
                  <Chip tone={kindTone[s.kind]}>{s.kind}</Chip>
                </div>
                <div className="flex items-center gap-2.5 mt-1 text-[11px] text-sub flex-wrap">
                  <span className="truncate max-w-[220px]">{s.domain}</span>
                  <span className="text-[#D5DBE5]">|</span>
                  <span className="text-ink">
                    命中引用 <span className="font-num font-medium">{s.hits}</span> 次
                  </span>
                  <span className="text-[#D5DBE5]">|</span>
                  <span>关联 {s.qids.slice(0, 4).join(" ")}{s.qids.length > 4 ? " …" : ""}</span>
                  {s.runs && s.runs > 1 ? (
                    <>
                      <span className="text-[#D5DBE5]">|</span>
                      <span>{s.runs} 轮诊断命中</span>
                    </>
                  ) : null}
                  {platform === "all" && breakdown.length > 1 ? (
                    <>
                      <span className="text-[#D5DBE5]">|</span>
                      <span className="truncate max-w-[300px]" title={breakdown.join(" · ")}>
                        平台 {breakdown.slice(0, 3).join(" / ")}{breakdown.length > 3 ? " …" : ""}
                      </span>
                    </>
                  ) : null}
                </div>
                <div className={`mt-1 text-[10px] leading-snug ${s.autoSelf ? "text-[#5B8A72]" : "text-sub"}`}>
                  {ownershipNote(s)}
                </div>
              </div>
              <div className="shrink-0 flex items-center flex-wrap gap-x-3 gap-y-1">
                <span className="text-[10.5px] text-sub whitespace-nowrap" title="最近一次被 AI 回答命中引用的日期">
                  最近命中 {hitDate(s)}
                </span>
                {typeof s.manualSelf === "boolean" ? (
                  <button
                    type="button"
                    disabled={busyUrl === s.url}
                    onClick={() => void setManual(s, null)}
                    className="text-[11px] text-sub hover:text-brand hover:underline disabled:opacity-50"
                    title="清除手动修改，恢复自动判定"
                  >
                    恢复自动
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={busyUrl === s.url}
                  onClick={() => void setManual(s, !!s.nonSelf)}
                  className={`text-[11px] hover:underline disabled:opacity-50 ${
                    s.nonSelf ? "text-brand" : "text-[#B76E00]"
                  }`}
                  title={s.nonSelf ? "手动改回自身资产" : "手动标为非自身资产并单独归类"}
                >
                  {busyUrl === s.url ? "保存中…" : s.nonSelf ? "标为自身资产" : "标为非自身资产"}
                </button>
              </div>
              <a href={s.url} target="_blank" rel="noreferrer" className="shrink-0 text-[11px] text-sub group-hover:text-brand flex items-center gap-0.5">
                访问
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M7 17L17 7M9 7h8v8" />
                </svg>
              </a>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div>
      <PageHeader
        title="信源资产"
        desc="每一次采集，AI 引用过的网页都会自动留存并归档，跨轮累计，并按系统设置中已启用且已配置的平台分别统计：每条信源显示各平台命中次数、最近命中日期与平台分布，列表统一按命中引用次数从高到低排序。自身资产只认「信源本身包含本品牌事实信息」：信源标题 / 链接 / 域名提及本品牌事实，中标 / 采购 / 合同记录内容明确写明本品牌或型号，或信源来自品牌官方自媒体账号（品牌知识库登记过的官方社媒主页 / 账号名命中，或引用回答明确标明为本品牌官方公众号、头条号等），才归为自身资产；仅在 AI 回答正文里与本品牌顺带同时出现、但信源本身与本品牌无关的网页不算（手动修改优先）。顶部「平台信源偏好」随每轮诊断实时汇总各平台偏好的信源类型、头部域名及命中本品牌回答的引用占比。"
        actions={
          <>
            <a href="/api/sources/export" className="btn-ghost h-8" download title="完整内容：导出全部信源、统计概览与平台信源偏好，含排版与表格美化">
              导出内容
            </a>
            <button type="button" onClick={() => setDomainOpen(true)} className="btn-primary h-8">
              按域名聚合
            </button>
          </>
        }
      />

      {/* ───── 按设置的平台区分（仅已启用且已配置的平台） ───── */}
      <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] text-sub mr-1">按平台区分</span>
          <button
            type="button"
            onClick={() => setPlatform("all")}
            className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-[12px] transition-colors ${
              platform === "all"
                ? "border-[#B9C8F5] bg-brand-soft text-brand font-medium"
                : "border-line bg-white text-[#475569] hover:border-[#C9D4E8]"
            }`}
          >
            全部平台
            <span className="text-[10px] font-num opacity-70">{stateSources.length} 信源</span>
          </button>
          {configuredPlatforms.map((p) => {
            const on = platform === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPlatform(p.id)}
                className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-[12px] transition-colors ${
                  on
                    ? "border-[#B9C8F5] bg-brand-soft text-brand font-medium"
                    : "border-line bg-white text-[#475569] hover:border-[#C9D4E8]"
                }`}
                title={`${p.name} · ${p.model}`}
              >
                <PlatformLogo vendor={p.vendor} label={p.name} size={14} />
                <span>{p.name}</span>
                <span className="text-[10px] font-num opacity-70">{platformSourceCount.get(p.id) ?? 0} 信源</span>
              </button>
            );
          })}
        </div>
        <span className="text-[10.5px] text-sub leading-relaxed">
          仅统计「系统设置」中已启用且已配置的平台 · 随每轮诊断实时更新
        </span>
      </div>

      {/* ───── 平台信源偏好：及时汇总统计 ───── */}
      <SectionCard
        className="mb-4"
        title="平台信源偏好 · 实时汇总"
        sub="按当前已启用且已配置的平台，实时统计各平台引用命中的信源类型、头部域名与「命中本品牌回答」的引用占比；点击平台卡片可按该平台筛选下方信源"
        right={<Chip tone="blue">{prefs.length} 个平台</Chip>}
      >
        {prefs.length ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {prefs.map((p) => {
              const on = platform === p.engineId;
              return (
                <button
                  key={p.engineId}
                  type="button"
                  onClick={() => setPlatform(on ? "all" : p.engineId)}
                  className={`text-left rounded-lg border p-3 transition-colors ${
                    on
                      ? "border-[#B9C8F5] bg-brand-soft/50 ring-1 ring-[#B9C8F5]"
                      : "border-line bg-white hover:border-[#C9D4E8] hover:bg-[#FCFDFE]"
                  }`}
                  title={`点击${on ? "取消平台筛选" : `只看 ${p.name} 的信源`}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <PlatformLogo vendor={p.vendor} label={p.name} size={18} />
                      <span className="text-[12.5px] font-medium text-ink truncate" title={`${p.name} · ${p.model}`}>
                        {p.name}
                      </span>
                    </div>
                    {on ? <Chip tone="blue">当前筛选</Chip> : null}
                  </div>
                  <div className="grid grid-cols-3 gap-1 mt-2.5 text-center">
                    {(
                      [
                        ["命中引用", p.citationCount],
                        ["去重信源", p.uniqueSources],
                        ["诊断回答", p.answerCount],
                      ] as [string, number][]
                    ).map(([label, n]) => (
                      <div key={label} className="rounded bg-canvas/70 py-1">
                        <div className="text-[13px] font-num font-semibold text-ink leading-tight">{n}</div>
                        <div className="text-[9.5px] text-sub mt-0.5">{label}</div>
                      </div>
                    ))}
                  </div>
                  {p.citationCount ? (
                    <>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {p.kindMix.slice(0, 3).map((k) => (
                          <span
                            key={k.kind}
                            className="inline-flex items-center gap-1 h-[18px] px-1.5 rounded bg-canvas text-[10px] text-ink"
                            title={`${k.kind}：引用 ${k.hits} 次，占 ${k.share}%`}
                          >
                            {k.kind}
                            <span className="font-num text-sub">{k.share}%</span>
                          </span>
                        ))}
                      </div>
                      <div className="mt-1.5 space-y-0.5">
                        {p.topDomains.slice(0, 2).map((d) => (
                          <div key={d.domain} className="flex items-center justify-between gap-2 text-[10.5px] text-sub">
                            <span className="truncate">{d.domain}</span>
                            <span className="font-num shrink-0 text-ink">{d.share}%</span>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : null}
                  <div className="mt-2 pt-1.5 border-t border-line text-[10px] text-sub leading-relaxed break-words">
                    {p.summary}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <EmptyState
            compact
            title="暂无已启用平台"
            desc="请到「系统设置」中配置并启用至少一个模型平台，完成诊断后会自动汇总各平台的信源偏好。"
          />
        )}
      </SectionCard>

      <div className="grid grid-cols-4 gap-3.5 mb-4 resp-kpi4">
        {[
          [
            "累计命中信源",
            String(all.length),
            `${activePlatform ? activePlatform.name : "全部已启用平台"} · 独立域名 ${domains} 个`,
            "text-ink",
          ],
          [
            "自身资产",
            String(selfCount),
            `自动判定 ${autoSelfListed} 条 · 手动修改 ${manualSelfListed} 条（信源本身含本品牌事实或来自品牌官方自媒体）`,
            "text-ink",
          ],
          [
            "非自身资产",
            String(otherCount),
            `自动判定 ${autoOtherListed} 条 · 手动修改 ${manualOtherListed} 条`,
            otherCount ? "text-[#B76E00]" : "text-sub",
          ],
          [
            "命中引用总计",
            String(totalHits),
            `${activePlatform ? activePlatform.name : "全部平台"} · 跨轮累计引用命中次数`,
            "text-sub",
          ],
        ].map(([l, v, s, c]) => (
          <Card key={l} className="px-4 py-3.5">
            <div className="text-xs text-sub">{l}</div>
            <div className="kpi-num mt-2">{v}</div>
            <div className={`text-[11px] mt-1.5 ${c}`}>{s}</div>
          </Card>
        ))}
      </div>

      {all.length === 0 ? (
        <Card>
          <EmptyState
            title="还没有信源资产"
            desc="信源来自每轮采集中模型回答的引用列表，跑完一轮后会自动出现在这里，之后每轮诊断只累加引用次数。"
          />
        </Card>
      ) : (
        <div className="grid grid-cols-12 gap-4 resp-12">
          <div className="col-span-3 space-y-4">
            <Card className="p-4">
              <div className="sec-title mb-2">按归属</div>
              <div className="space-y-0.5 mb-4">
                {(
                  [
                    ["all", "全部", all.length],
                    ["self", "自身资产", selfCount],
                    ["other", "非自身资产", otherCount],
                  ] as [OwnerFilter, string, number][]
                ).map(([k, label, n]) => {
                  const on = owner === k;
                  return (
                    <button
                      key={k}
                      onClick={() => setOwner(k)}
                      className={`w-full flex items-center justify-between h-8 px-2.5 rounded-lg text-[12px] transition-colors ${
                        on ? "bg-brand-soft text-brand font-medium" : "text-[#475569] hover:bg-canvas"
                      }`}
                    >
                      <span>{label}</span>
                      <span className={on ? "text-brand" : "text-[#B0B8C4]"}>{n}</span>
                    </button>
                  );
                })}
              </div>
              <div className="sec-title mb-2 pt-3 border-t border-line flex items-center justify-between gap-2">
                <span>按类型</span>
                <span className="text-[10px] font-normal text-sub">
                  {owner === "self" ? "自身资产内" : owner === "other" ? "非自身资产内" : "全部归属内"}统计
                </span>
              </div>
              <div className="space-y-0.5">
                {kinds.map((k) => {
                  const n = kindCount(k);
                  const on = kind === k;
                  return (
                    <button
                      key={k}
                      onClick={() => setKind(k)}
                      className={`w-full flex items-center justify-between h-8 px-2.5 rounded-lg text-[12px] transition-colors ${
                        on ? "bg-brand-soft text-brand font-medium" : "text-[#475569] hover:bg-canvas"
                      }`}
                    >
                      <span>{k}</span>
                      <span className={on ? "text-brand" : "text-[#B0B8C4]"}>{n}</span>
                    </button>
                  );
                })}
              </div>
            </Card>

            <SectionCard
              title="域名被引榜"
              sub={`${activePlatform ? activePlatform.name : "全部已启用平台"} · 按命中引用次数排序`}
              bodyClass="p-0"
            >
              <div className="px-4 py-3 space-y-2.5">
                {domainRank.length ? (
                  domainRank.map(([d, v]) => (
                    <div key={d}>
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className={`truncate ${v.official ? "text-brand font-medium" : "text-ink"}`}>{d}</span>
                        <span className="text-sub ml-2 shrink-0">{v.hits}</span>
                      </div>
                      <div className="h-1 rounded-full bg-[#F1F4F8] overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${(v.hits / maxHits) * 100}%`, background: v.official ? "#1F4FD8" : "#CBD5E1" }} />
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-[11px] text-sub py-2">当前筛选暂无可统计域名</div>
                )}
              </div>
            </SectionCard>
          </div>

          <div className="col-span-9 space-y-4">
            {owner !== "other" ? (
              <SectionCard
                title="自身资产（信源本身含本品牌事实）"
                sub={`当前筛选 ${selfListAll.length} 条 · 自动判定 ${autoSelfListed} 条${manualSelfListed ? `，手动调整 ${manualSelfListed} 条` : ""} · 信源标题 / 链接 / 域名、中标采购记录内容包含本品牌事实，或来自品牌官方自媒体账号时计入 · 按命中引用次数从高到低，右侧标注最近命中日期`}
                right={<Chip tone="green">{selfListAll.length} 条</Chip>}
              >
                {renderList(
                  selfListAll,
                  "没有匹配的自身资产信源",
                  "换个类型或归属；信源本身未包含本品牌事实信息的会归到非自身资产，也可手动标为自身资产。"
                )}
              </SectionCard>
            ) : null}
            {owner !== "self" ? (
              <SectionCard
                title="非自身资产（单独分类）"
                sub={`当前筛选 ${otherListAll.length} 条 · 自动判定 ${autoOtherListed} 条${manualOtherListed ? `，手动调整 ${manualOtherListed} 条` : ""} · 信源标题 / 链接 / 域名及中标采购记录内容本身未包含本品牌事实的信源自动归入；其中能判定为竞品官网的归入「官网」类型`}
                right={<Chip tone="amber">{otherListAll.length} 条</Chip>}
              >
                {renderList(
                  otherListAll,
                  "暂无未命中自身相关的信源",
                  "当前信源本身都包含本品牌事实信息；也可以把仅在回答中与本品牌同时出现、但信源本身无关的网页在自身资产里点「标为非自身资产」手动归到这里。"
                )}
              </SectionCard>
            ) : null}
          </div>
        </div>
      )}

      {/* 按域名聚合弹窗 */}
      {domainOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 px-4 app-modal-mask"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDomainOpen(false);
          }}
        >
          <div
            className="w-full max-w-[880px] max-h-[calc(100vh-48px)] rounded-2xl border border-line bg-white shadow-xl flex flex-col overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label="按域名聚合"
          >
            <div className="px-5 py-3.5 border-b border-line flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="text-[14px] font-medium text-ink">按域名聚合</div>
                <div className="text-[11px] text-sub mt-0.5">
                  {activePlatform ? activePlatform.name : "全部已启用平台"} · 当前筛选范围共 {all.length} 条信源 / {domainGroups.length} 个域名，按命中引用次数从高到低
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a href="/api/sources/export" className="btn-ghost h-8 text-[12px]" download>
                  导出内容
                </a>
                <button type="button" onClick={() => setDomainOpen(false)} className="btn-ghost h-8 text-[12px]">
                  关闭
                </button>
              </div>
            </div>
            <div className="overflow-auto flex-1">
              <table className="w-full min-w-[760px]">
                <thead className="bg-[#FAFBFD] sticky top-0 z-10">
                  <tr className="border-b border-line">
                    <th className="text-left px-4 py-2.5 text-[11px] font-medium text-sub w-[52px]">排名</th>
                    <th className="text-left px-3 py-2.5 text-[11px] font-medium text-sub">域名</th>
                    <th className="text-right px-3 py-2.5 text-[11px] font-medium text-sub w-[84px]">命中引用</th>
                    <th className="text-right px-3 py-2.5 text-[11px] font-medium text-sub w-[84px]">信源条数</th>
                    <th className="text-left px-3 py-2.5 text-[11px] font-medium text-sub w-[130px]">归属构成</th>
                    <th className="text-left px-3 py-2.5 text-[11px] font-medium text-sub w-[160px]">类型</th>
                  </tr>
                </thead>
                <tbody>
                  {domainGroups.map((d, i) => (
                    <tr key={d.domain} className="border-b border-line last:border-0 hover:bg-[#FCFDFE]">
                      <td className="px-4 py-2.5 text-[12px] font-num text-sub">{i + 1}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[12.5px] ${d.official ? "text-brand font-medium" : "text-ink"}`}>{d.domain}</span>
                          {d.official ? <Chip tone="blue">官方</Chip> : null}
                        </div>
                        <div className="text-[10.5px] text-sub mt-0.5 truncate max-w-[360px]" title={d.titles.join(" ｜ ")}>
                          {d.titles.join(" ｜ ")}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right text-[12.5px] font-num font-medium text-ink">{d.hits}</td>
                      <td className="px-3 py-2.5 text-right text-[12px] font-num text-sub">{d.count}</td>
                      <td className="px-3 py-2.5 text-[11px] text-sub whitespace-nowrap">
                        自身 {d.self} · 非自身 {d.other}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1 flex-wrap">
                          {d.kinds.map((k) => (
                            <span key={k} className="chip bg-canvas text-[#475569] border border-line text-[10px]">
                              {k}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
