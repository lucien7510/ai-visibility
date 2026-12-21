import * as XLSX from "xlsx-js-style";
import type { PlatformSourcePref, SourceItem, StateView } from "./view";
import { bufferOf, contentSheet, nowCST } from "./xlsx-kit";

/** 平台名称 / 短名映射 */
function platformNamer(state: StateView): (id: string) => string {
  const map = new Map<string, string>();
  for (const p of state.platforms ?? []) map.set(p.id, p.short || p.name || p.id);
  for (const p of state.platformSourcePrefs ?? []) {
    if (!map.has(p.engineId)) map.set(p.engineId, p.short || p.name || p.engineId);
  }
  return (id: string) => map.get(id) ?? id;
}

function breakdownOf(s: SourceItem, nameOf: (id: string) => string): string {
  return Object.entries(s.platformHits ?? {})
    .filter(([, v]) => v.hits > 0)
    .sort((a, b) => b[1].hits - a[1].hits)
    .map(([id, v]) => `${nameOf(id)} ${v.hits}`)
    .join(" · ");
}

/** 导出信源资产完整内容（带排版与表格样式的 Excel，仅供查看 / 归档） */
export function buildSourcesContentExport(state: StateView): Buffer {
  const wb = XLSX.utils.book_new();
  const brand = state.brand?.name || state.brand?.shortName || "企业";
  const stamp = `${brand} · 导出时间 ${nowCST()}（北京时间）`;
  const nameOf = platformNamer(state);
  const sources = [...(state.sources ?? [])].sort(
    (a, b) =>
      b.hits - a.hits ||
      ((a.lastSeen ?? "") === (b.lastSeen ?? "") ? 0 : (a.lastSeen ?? "") < (b.lastSeen ?? "") ? 1 : -1) ||
      a.title.localeCompare(b.title, "zh-Hans-CN")
  );

  const totalHits = sources.reduce((s, x) => s + x.hits, 0);
  const domains = new Set(sources.map((s) => s.domain)).size;
  const selfCount = sources.filter((s) => !s.nonSelf).length;
  const otherCount = sources.length - selfCount;
  const manualCount = sources.filter((s) => typeof s.manualSelf === "boolean").length;

  // 统计概览
  const overviewRows: unknown[][] = [
    ["累计命中信源", sources.length, "跨轮累计去重后的信源条目数"],
    ["独立域名", domains, "按域名去重"],
    ["自身资产", selfCount, "信源本身包含本品牌事实信息，或来自品牌官方自媒体"],
    ["非自身资产", otherCount, "信源本身未包含本品牌事实信息"],
    ["手动修正", manualCount, "在页面上手动调整过归属的信源"],
    ["命中引用总计", totalHits, "全部引用命中次数（跨平台 / 跨轮累计）"],
  ];
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: "信源资产 · 统计概览",
      subtitle: stamp,
      header: ["统计项", "数量", "说明"],
      rows: overviewRows,
      widths: [20, 14, 52],
      centerCols: [1],
    }),
    "统计概览"
  );

  // 平台信源偏好
  const prefs: PlatformSourcePref[] = state.platformSourcePrefs ?? [];
  const prefRows: unknown[][] = prefs.map((p) => [
    p.name,
    p.model,
    p.citationCount,
    p.uniqueSources,
    p.answerCount,
    (p.kindMix ?? []).slice(0, 5).map((k) => `${k.kind} ${k.share}%`).join(" · "),
    (p.topDomains ?? []).slice(0, 5).map((d) => `${d.domain} ${d.share}%`).join(" · "),
    p.summary ?? "",
  ]);
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: "平台信源偏好 · 实时汇总",
      subtitle: stamp,
      header: ["平台", "模型", "命中引用", "去重信源", "诊断回答", "来源类型分布", "头部域名", "偏好摘要"],
      rows: prefRows,
      widths: [16, 22, 10, 10, 10, 34, 38, 46],
      centerCols: [2, 3, 4],
    }),
    "平台信源偏好"
  );

  // 信源完整清单
  const sourceRows: unknown[][] = sources.map((s, i) => [
    i + 1,
    s.domain,
    s.title,
    s.url,
    s.kind || "其他",
    s.nonSelf ? "非自身资产" : "自身资产",
    typeof s.manualSelf === "boolean" ? "手动修改" : "自动判定",
    s.hits,
    s.lastSeen ? s.lastSeen.slice(0, 10) : "",
    s.firstSeen ? s.firstSeen.slice(0, 10) : "",
    breakdownOf(s, nameOf),
    (s.qids ?? []).join("、"),
    s.selfVia || (s.official ? "品牌官方域名 / 官网" : ""),
  ]);
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: `${brand} · 信源资产（共 ${sources.length} 条）`,
      subtitle: stamp,
      header: [
        "序号",
        "域名",
        "信源标题",
        "链接",
        "类型",
        "归属",
        "判定方式",
        "命中引用次数",
        "最近命中",
        "首次收录",
        "平台分布",
        "命中题目",
        "判定依据",
      ],
      rows: sourceRows,
      widths: [7, 22, 40, 46, 12, 14, 12, 12, 12, 12, 26, 20, 24],
      centerCols: [0, 4, 5, 6, 7, 8, 9],
    }),
    "信源资产"
  );

  return bufferOf(wb);
}
