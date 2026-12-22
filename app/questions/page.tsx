"use client";

import { useEffect, useRef, useState, type ChangeEvent, type MouseEvent as ReactMouseEvent } from "react";
import Link from "next/link";
import { useData } from "@/components/DataProvider";
import { Card, Chip, PageHeader, SectionCard, Td, Th } from "@/components/ui";
import {
  BRAND_BIND_ID,
  DEFAULT_TOPIC_BY_DIRECTION,
  DIRECTIONS,
  DIRECTION_DESC,
  DIRECTION_LABEL,
  TOPIC_TYPES,
  fallbackTopic,
} from "@/lib/questions";
import type { QType } from "@/lib/types";
import type { QuestionResult } from "@/lib/view";

type FilterCol = "type" | "topic" | "product";

const directionTone: Record<QType, string> = {
  brand: "blue",
  product: "green",
  scene: "purple",
};
interface FilterMenu {
  col: FilterCol;
  left: number;
  top: number;
  width: number;
}

interface RowFields {
  type: QType;
  text: string;
  topicType: string;
  productId: string;
  audience: string;
}

type RowDraft = RowFields & { id: string; seq: number };

type Notice = { tone: "ok" | "err"; text: string; lines?: string[] };

/** 提交给接口的单题结构（已有题带 id，新题不带 id 由服务端自动生成并归位） */
interface QuestionPayload {
  id?: string;
  type: QType;
  text: string;
  topicType: string;
  productId: string | null;
  audience: string;
}

function payloadOf(q: QuestionResult): QuestionPayload {
  return {
    id: q.id,
    type: q.type,
    text: q.text,
    topicType: q.topicType ?? fallbackTopic(q.type),
    productId: q.productId,
    audience: q.audience ?? "",
  };
}

export default function QuestionsPage() {
  const { state, refresh } = useData();
  const [tab, setTab] = useState<"all" | QType>("all");
  /** 正在行内编辑的已有题目 id */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [rowDraft, setRowDraft] = useState<RowDraft | null>(null);
  /** 正在行内新增的草稿行（尚未保存） */
  const [adding, setAdding] = useState<RowFields | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  /** 训练词库管理弹窗 */
  const [wordModal, setWordModal] = useState(false);
  /** 拖动排序：正在拖动的题目 id 与当前落点提示 */
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropHint, setDropHint] = useState<{ id: string; pos: "before" | "after" } | null>(null);
  /** 题目列表筛选：问题方向（与上方页签共用）/ 选题类型 / 绑定产品（点击对应列头筛选） */
  const [topicFilter, setTopicFilter] = useState<string>("all");
  const [productFilter, setProductFilter] = useState<string>("all");
  const [filterMenu, setFilterMenu] = useState<FilterMenu | null>(null);
  /** 题库模板导入 */
  const [importing, setImporting] = useState(false);
  const qFileRef = useRef<HTMLInputElement>(null);

  // 列头筛选浮层：点击外部 / Esc / 滚动 / 缩放时关闭
  useEffect(() => {
    if (!filterMenu) return;
    // 打开后的短暂窗口内忽略滚动事件，避免点击时浏览器把按钮滚入视野触发的滚动立刻关闭浮层
    let armed = false;
    const armTimer = setTimeout(() => {
      armed = true;
    }, 250);
    const onDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("[data-filter-menu]") || el?.closest("[data-filter-trigger]")) return;
      setFilterMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFilterMenu(null);
    };
    const close = () => {
      if (armed) setFilterMenu(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      clearTimeout(armTimer);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [filterMenu]);

  useEffect(() => {
    if (!wordModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setWordModal(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [wordModal]);

  if (!state) return <div className="py-24 text-center text-[13px] text-sub">加载中…</div>;

  const questions = state.questions;
  const locked = state.questionEditLocked;
  const cnt = (t: QType) => questions.filter((q) => q.type === t).length;
  const totalQ = questions.length;
  const productById = new Map(state.products.map((p) => [p.id, p]));
  /** 本品牌绑定展示文案（品牌名可能尚未填写） */
  const brandName = state.brand.shortName || state.brand.name || "本品牌";
  const brandBindLabel = `品牌 · ${brandName}`;

  // ───────────── 问题本身的结构统计（不含任何采集 / 提及结果） ─────────────
  const boundTotal = questions.filter((q) => !!q.productId).length;
  const brandBoundTotal = questions.filter((q) => q.productId === BRAND_BIND_ID).length;
  const directionStats = DIRECTIONS.map((t) => {
    const arr = questions.filter((q) => q.type === t);
    const bound = arr.filter((q) => !!q.productId).length;
    const topicKinds = new Set(arr.map((q) => q.topicType).filter(Boolean)).size;
    return {
      t,
      total: arr.length,
      bound,
      unbound: arr.length - bound,
      topicKinds,
      pct: totalQ ? Math.round((arr.length / totalQ) * 100) : 0,
    };
  });

  // ───────────── 列头筛选（问题方向 / 选题类型 / 绑定产品服务） ─────────────
  const topicKeyOf = (q: QuestionResult) => q.topicType || "未分类";
  const dirPassProduct = (q: QuestionResult) =>
    productFilter === "all" ||
    (productFilter === "__unbound__" ? !q.productId : q.productId === productFilter);
  const dirPassTopic = (q: QuestionResult) => topicFilter === "all" || topicKeyOf(q) === topicFilter;
  const dirCountOf = (t: QType) =>
    questions.filter((q) => q.type === t && dirPassTopic(q) && dirPassProduct(q)).length;
  const dirAllCount = questions.filter((q) => dirPassTopic(q) && dirPassProduct(q)).length;

  const baseForTopic = questions.filter((q) => (tab === "all" || q.type === tab) && dirPassProduct(q));
  const topicFilterCounts = new Map<string, number>();
  baseForTopic.forEach((q) => {
    const k = topicKeyOf(q);
    topicFilterCounts.set(k, (topicFilterCounts.get(k) ?? 0) + 1);
  });
  const topicOptions: string[] = [
    ...TOPIC_TYPES,
    ...(topicFilterCounts.has("未分类") || topicFilter === "未分类" ? ["未分类"] : []),
  ];

  const baseForProduct = questions.filter((q) => (tab === "all" || q.type === tab) && dirPassTopic(q));
  const productCountOf = (id: string) => baseForProduct.filter((q) => q.productId === id).length;
  const unboundCount = baseForProduct.filter((q) => !q.productId).length;

  const filteredQuestions = questions.filter(
    (q) => (tab === "all" || q.type === tab) && dirPassTopic(q) && dirPassProduct(q)
  );
  const filtersActive = topicFilter !== "all" || productFilter !== "all" || tab !== "all";
  const resetFilters = () => {
    setTopicFilter("all");
    setProductFilter("all");
    setTab("all");
  };

  const activeFilterLabel = (col: FilterCol): string | null => {
    if (col === "type") return tab === "all" ? null : DIRECTION_LABEL[tab];
    if (col === "topic") return topicFilter === "all" ? null : topicFilter;
    if (productFilter === "all") return null;
    if (productFilter === "__unbound__") return "未绑定";
    if (productFilter === BRAND_BIND_ID) return brandBindLabel;
    return productById.get(productFilter)?.name ?? null;
  };

  const openFilterMenu = (col: FilterCol, e: ReactMouseEvent<HTMLButtonElement>) => {
    if (filterMenu?.col === col) {
      setFilterMenu(null);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const width = col === "type" ? 196 : col === "topic" ? 214 : 244;
    const left = Math.max(8, Math.min(r.left - 4, window.innerWidth - width - 8));
    setFilterMenu({ col, left, top: r.bottom + 6, width });
  };

  /** 列头筛选触发按钮：未筛选时显示列名，已筛选时显示「列名: 当前值」并高亮 */
  const filterHead = (col: FilterCol, label: string) => {
    const active = activeFilterLabel(col);
    const open = filterMenu?.col === col;
    return (
      <button
        type="button"
        data-filter-trigger
        onClick={(e) => openFilterMenu(col, e)}
        title={`点击按${label}筛选`}
        className={`inline-flex items-center gap-1 max-w-full rounded-md px-1.5 py-1 -ml-1.5 text-[12px] transition ${
          active || open ? "bg-[#EEF4FF] text-brand font-medium" : "text-ink hover:bg-canvas"
        }`}
      >
        {active ? (
          <span className="inline-flex items-center gap-1 min-w-0">
            <span className="shrink-0 text-[11px] font-normal text-sub">{label}</span>
            <span className="truncate">{active}</span>
          </span>
        ) : (
          <span className="truncate">{label}</span>
        )}
        <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true" className="shrink-0 opacity-70">
          <path d="M1.5 2h7L5.8 5.2v3.1L4.2 7.5V5.2L1.5 2Z" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
        </svg>
      </button>
    );
  };

  /** 导入填好的题库模板：整体覆盖当前问题集（题干相同的已有题保留历史采集） */
  const onQuestionsFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || importing) return;
    setImporting(true);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/questions/import", { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setNotice({ tone: "err", text: "导入失败", lines: [data?.error ?? "请确认使用的是导出模板"] });
        return;
      }
      const sm = data.summary as {
        total: number;
        added: number;
        updated: number;
        removed: number;
        skipped: number;
        removedAnswers: number;
        warnings?: string[];
      };
      await refresh();
      const lines = [
        `当前共 ${sm.total} 题：新增 ${sm.added} 题 · 保留/更新 ${sm.updated} 题 · 删除 ${sm.removed} 题${sm.skipped ? ` · 跳过 ${sm.skipped} 行` : ""}`,
        sm.removedAnswers ? `${sm.removedAnswers} 条旧采集答案因题目被改写或删除而已作废` : "",
        ...(sm.warnings ?? []).map((w) => `· ${w}`),
      ].filter(Boolean);
      if (sm.warnings?.length) {
        setNotice({ tone: "err", text: `导入完成：「${file.name}」有 ${sm.warnings.length} 条提示，请核对`, lines });
      } else {
        setNotice({ tone: "ok", text: `导入完成：「${file.name}」`, lines });
      }
    } catch (err) {
      setNotice({ tone: "err", text: "导入失败", lines: [err instanceof Error ? err.message : String(err)] });
    } finally {
      setImporting(false);
    }
  };

  // 校验单行，返回错误文本（无错误返回 null）
  const validateRow = (r: RowFields, label: string): string | null => {
    if (!r.text.trim()) return `${label}：GEO 场景问题不能为空`;
    if (!r.topicType) return `${label}：请选择选题类型`;
    return null;
  };

  /** 统一提交整表；成功返回服务端结果，失败写入 notice 并返回 null */
  const submitList = async (list: QuestionPayload[], okText: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questions: list }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setNotice({ tone: "err", text: "保存失败", lines: [data?.error ?? `请求失败（${res.status}）`] });
        return null;
      }
      await refresh();
      setNotice({
        tone: "ok",
        text: `${okText}（共 ${data.count} 题${data.removedAnswers ? ` · ${data.removedAnswers} 条旧答案已作废` : ""}）`,
      });
      return data as { count: number; removedAnswers: number };
    } catch (e) {
      setNotice({ tone: "err", text: "保存失败", lines: [e instanceof Error ? e.message : String(e)] });
      return null;
    } finally {
      setSaving(false);
    }
  };

  // ───────────── 行内编辑（已有题目） ─────────────
  const startRowEdit = (q: QuestionResult) => {
    setAdding(null);
    setEditingId(q.id);
    setRowDraft({
      id: q.id,
      seq: q.seq,
      type: q.type,
      text: q.text,
      topicType:
        q.topicType && (TOPIC_TYPES as readonly string[]).includes(q.topicType) ? q.topicType : fallbackTopic(q.type),
      productId: q.productId ?? "",
      audience: q.audience ?? "",
    });
    setNotice(null);
  };

  const cancelRowEdit = () => {
    setEditingId(null);
    setRowDraft(null);
  };

  const saveRow = async () => {
    if (!rowDraft || !editingId) return;
    const err = validateRow(rowDraft, `序号 ${rowDraft.seq}`);
    if (err) {
      setNotice({ tone: "err", text: "保存失败", lines: [`· ${err}`] });
      return;
    }
    const original = questions.find((q) => q.id === editingId);
    const moved = !!original && original.type !== rowDraft.type;
    const list = questions.map((q) =>
      q.id === editingId
        ? {
            id: q.id,
            type: rowDraft.type,
            text: rowDraft.text.trim(),
            topicType: rowDraft.topicType,
            productId: rowDraft.productId || null,
            audience: rowDraft.audience.trim(),
          }
        : payloadOf(q)
    );
    const ok = await submitList(
      list,
      moved ? `已保存，题目已归入「${DIRECTION_LABEL[rowDraft.type]}」并重新排序` : `已保存序号 ${rowDraft.seq} 的修改`
    );
    if (ok) {
      setEditingId(null);
      setRowDraft(null);
      // 方向改变后若当前筛选看不到该题，切回「全部」，避免用户误以为题目消失
      if (moved && tab !== "all" && tab !== rowDraft.type) setTab("all");
    }
  };

  // ───────────── 行内删除（已有题目） ─────────────
  const removeRow = async (q: QuestionResult) => {
    const yes = window.confirm(
      `确定删除序号 ${q.seq} 的题目？\n「${q.text}」\n\n删除后本题已有采集结果将作废，后续题目的序号会自动重排。`
    );
    if (!yes) return;
    if (editingId === q.id) cancelRowEdit();
    const list = questions.filter((x) => x.id !== q.id).map(payloadOf);
    await submitList(list, `已删除序号 ${q.seq}，后续题目序号已自动重排`);
  };

  // ───────────── 行内新增 ─────────────
  const openAdd = () => {
    setEditingId(null);
    setRowDraft(null);
    const type: QType = tab === "all" ? "brand" : tab;
    setAdding({ type, text: "", topicType: DEFAULT_TOPIC_BY_DIRECTION[type], productId: "", audience: "" });
    setNotice(null);
  };

  const updAdd = (patch: Partial<RowFields>) => setAdding((a) => (a ? { ...a, ...patch } : a));

  const changeAddDirection = (next: QType) => {
    if (!adding) return;
    // 选题类型仍为旧方向默认值时跟随切换
    const followDefault = adding.topicType === DEFAULT_TOPIC_BY_DIRECTION[adding.type] || !adding.topicType;
    updAdd({ type: next, topicType: followDefault ? DEFAULT_TOPIC_BY_DIRECTION[next] : adding.topicType });
  };

  const saveAdd = async () => {
    if (!adding) return;
    const err = validateRow(adding, "新增题目");
    if (err) {
      setNotice({ tone: "err", text: "保存失败", lines: [`· ${err}`] });
      return;
    }
    const list = [
      ...questions.map(payloadOf),
      {
        type: adding.type,
        text: adding.text.trim(),
        topicType: adding.topicType,
        productId: adding.productId || null,
        audience: adding.audience.trim(),
      },
    ];
    const ok = await submitList(list, `已新增题目，已按问题方向归入「${DIRECTION_LABEL[adding.type]}」并重新连续编号`);
    if (ok) {
      const savedType = adding.type;
      setAdding(null);
      // 保存后该题归入其问题方向；若当前筛选的是其他方向，切到「全部」让新题可见
      if (tab !== "all" && tab !== savedType) setTab("all");
    }
  };

  // 表格显示行：按 品牌认知 → 产品认知 → 场景认知 分组；
  // 新增草稿行固定显示在列表最下方，不预先插入排序（保存后才按问题方向归位并重排序号）
  type Display = { kind: "q"; q: QuestionResult } | { kind: "add" };
  const rows: Display[] = [];
  if (tab === "all") {
    DIRECTIONS.forEach((t) => {
      filteredQuestions.filter((q) => q.type === t).forEach((q) => rows.push({ kind: "q", q }));
    });
  } else {
    filteredQuestions.forEach((q) => rows.push({ kind: "q", q }));
  }
  if (adding) rows.push({ kind: "add" });
  const editingSomething = editingId !== null || adding !== null;

  // 列头筛选菜单：数量按其余已生效筛选实时计算
  const menuItems: { value: string; label: string; count: number }[] = !filterMenu
    ? []
    : filterMenu.col === "type"
      ? [
          { value: "all", label: "全部问题方向", count: dirAllCount },
          ...DIRECTIONS.map((t) => ({ value: t, label: DIRECTION_LABEL[t], count: dirCountOf(t) })),
        ]
      : filterMenu.col === "topic"
        ? [
            { value: "all", label: "全部选题类型", count: baseForTopic.length },
            ...topicOptions.map((t) => ({ value: t, label: t, count: topicFilterCounts.get(t) ?? 0 })),
          ]
        : [
            { value: "all", label: "全部绑定对象", count: baseForProduct.length },
            { value: BRAND_BIND_ID, label: brandBindLabel, count: productCountOf(BRAND_BIND_ID) },
            ...state.products.map((p) => ({
              value: p.id,
              label: `${p.kind === "service" ? "服务 · " : ""}${p.name}`,
              count: productCountOf(p.id),
            })),
            { value: "__unbound__", label: "未绑定", count: unboundCount },
          ];
  const menuCurrentValue = !filterMenu ? "all" : filterMenu.col === "type" ? tab : filterMenu.col === "topic" ? topicFilter : productFilter;
  const menuTitle = !filterMenu ? "" : filterMenu.col === "type" ? "按问题方向筛选" : filterMenu.col === "topic" ? "按选题类型筛选" : "按绑定品牌 / 产品服务筛选";
  const applyMenuValue = (value: string) => {
    if (!filterMenu) return;
    if (filterMenu.col === "type") setTab(value as "all" | QType);
    else if (filterMenu.col === "topic") setTopicFilter(value);
    else setProductFilter(value);
    setFilterMenu(null);
  };

  // 训练词库来源分组（与后端 words 口径一致：品牌别名、产品名、产品别名、规格型号、竞品别名）
  const wordGroups: { key: string; label: string; hint: string; href: string; hrefText: string; words: string[] }[] = [
    {
      key: "brandAlias",
      label: "品牌别名",
      hint: "在品牌知识库 → 品牌档案中维护",
      href: "/brand?tab=profile",
      hrefText: "去品牌档案",
      words: state.brand.aliases ?? [],
    },
    {
      key: "productName",
      label: "产品与服务名称",
      hint: "在品牌知识库 → 产品与服务中维护",
      href: "/brand?tab=products",
      hrefText: "去产品与服务",
      words: state.products.map((p) => p.name).filter(Boolean),
    },
    {
      key: "productAlias",
      label: "产品别名",
      hint: "在品牌知识库 → 产品与服务 → 别名中维护",
      href: "/brand?tab=products",
      hrefText: "去产品与服务",
      words: Array.from(new Set(state.products.flatMap((p) => p.aliases ?? []).filter(Boolean))),
    },
    {
      key: "models",
      label: "规格型号",
      hint: "在品牌知识库 → 产品与服务 → 规格型号中维护",
      href: "/brand?tab=products",
      hrefText: "去产品与服务",
      words: Array.from(new Set(state.products.flatMap((p) => p.models ?? []).filter(Boolean))),
    },
    {
      key: "compAlias",
      label: "竞品名称与识别词",
      hint: "由竞品名称自动拆分简称用于提及识别，可在竞品分析中管理竞品",
      href: "/competitors",
      hrefText: "去竞品分析",
      words: Array.from(
        new Set(
          state.competitors
            .filter((c) => !c.isSelf)
            .flatMap((c) => [c.name, ...(c.aliases ?? [])])
            .filter(Boolean)
        )
      ),
    },
  ];

  // ───────────── 拖动排序 ─────────────
  const canDrag = !locked && editingId === null && adding === null && !saving;

  // 拖动排序只在同一问题方向内生效，不改变题目的问题方向
  const reorderByDrag = async (fromId: string, targetId: string, pos: "before" | "after") => {
    if (fromId === targetId) return;
    const drag = questions.find((q) => q.id === fromId);
    const target = questions.find((q) => q.id === targetId);
    if (!drag || !target || drag.type !== target.type) return;
    const rest = questions.filter((q) => q.id !== fromId);
    const idx = rest.findIndex((q) => q.id === targetId);
    const insertAt = pos === "before" ? idx : idx + 1;
    const items = rest.map((q) => payloadOf(q));
    items.splice(insertAt, 0, payloadOf(drag));
    await submitList(items, "已调整题目顺序并重新连续编号");
  };

  // 行内表单通用控件
  const directionSelect = (value: QType, onChange: (v: QType) => void) => (
    <select className="inp h-8 text-[12px]" value={value} onChange={(e) => onChange(e.target.value as QType)}>
      {DIRECTIONS.map((t) => (
        <option key={t} value={t}>
          {DIRECTION_LABEL[t]}
        </option>
      ))}
    </select>
  );
  const topicSelect = (value: string, onChange: (v: string) => void) => (
    <select className="inp h-8 text-[12px]" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">请选择</option>
      {TOPIC_TYPES.map((t) => (
        <option key={t} value={t}>
          {t}
        </option>
      ))}
    </select>
  );
  const productSelect = (value: string, onChange: (v: string) => void) => (
    <select className="inp h-8 text-[12px]" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">不绑定</option>
      <option value={BRAND_BIND_ID}>{brandBindLabel}</option>
      {state.products.map((p) => {
        // 选项全部来自「产品与服务」已填写内容：服务 / 产品名，并带出规格型号与别名
        const models = (p.models ?? []).filter(Boolean);
        const extra = models.length ? `（${models.join(" / ")}）` : "";
        return (
          <option key={p.id} value={p.id}>
            {p.kind === "service" ? `服务 · ${p.name}` : p.name}
            {extra}
          </option>
        );
      })}
      {value && value !== BRAND_BIND_ID && !productById.has(value) ? (
        <option value={value}>（原绑定产品已删除）</option>
      ) : null}
    </select>
  );

  return (
    <div>
      <PageHeader
        title="问题集基线"
        desc="问题集基线只做问题本身的维护与结构分析（问题方向、选题类型、绑定品牌 / 产品或服务、目标人群及场景），不展示采集结果；基线问题一旦冻结就不再随知识库变化，否则跨期对比失效。产品层与场景层默认不含品牌词，用于衡量「无品牌推荐」。采集结果请到「可见度分析」查看。"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <a href="/api/questions/template" className="btn-ghost h-8" download title="空白模板：只含表头、示例行与填写要求，不含线上题库">
              导出模板
            </a>
            <a href="/api/questions/export" className="btn-ghost h-8" download title="完整内容：导出当前全部题目与统计，含排版与表格美化">
              导出内容
            </a>
            {locked ? (
              <Chip tone="amber">仅后台可编辑</Chip>
            ) : (
              <>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => qFileRef.current?.click()}
                  className="btn-primary h-8 disabled:opacity-60"
                  title="上传填好的模板文件，整体覆盖当前问题集基线"
                >
                  {importing ? "导入中…" : "导入模板"}
                </button>
                <input ref={qFileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={onQuestionsFile} />
              </>
            )}
          </div>
        }
      />

      {notice ? (
        <div
          className={`mb-4 rounded-lg border px-4 py-2.5 text-[12px] ${
            notice.tone === "err" ? "border-[#F3C9C4] bg-[#FEF6F5] text-rise" : "border-[#BFE5D2] bg-[#F0FAF5] text-fall"
          }`}
        >
          <div className="font-medium">{notice.text}</div>
          {notice.lines?.length ? (
            <div className="mt-1 space-y-0.5 leading-relaxed">
              {notice.lines.map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 px-3 h-9 rounded-lg bg-white border border-line">
            <span className="text-[12px] text-sub">当前基线</span>
            <span className="text-[13px] font-medium text-ink">v2.0 · {questions.length} 题</span>
            {locked ? <Chip tone="amber">仅后台可编辑</Chip> : <Chip tone="green">生效中</Chip>}
          </div>
          <span className="text-[11px] text-sub">
            {editingSomething
              ? "行内编辑中，点击该行「保存」生效"
              : `共 ${totalQ} 题 · 已绑定 ${boundTotal} 题（品牌 ${brandBoundTotal} · 产品 / 服务 ${boundTotal - brandBoundTotal}）· 未绑定 ${totalQ - boundTotal} 题`}
          </span>
        </div>
        <div className="flex items-center gap-1 flex-wrap">
          <button onClick={() => setTab("all")} className={`tab ${tab === "all" ? "tab-on" : ""}`}>
            全部 {questions.length}
          </button>
          {DIRECTIONS.map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`tab ${tab === t ? "tab-on" : ""}`}>
              {DIRECTION_LABEL[t]} {cnt(t)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-4 resp-3">
        {directionStats.map((s) => (
          <Card key={s.t} className="p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium text-ink">{DIRECTION_LABEL[s.t]}</span>
                  <Chip tone={directionTone[s.t]}>{s.total} 题</Chip>
                </div>
                <div className="text-[11px] text-sub mt-1">{DIRECTION_DESC[s.t]}</div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[19px] font-medium text-ink leading-none">{s.pct}%</div>
                <div className="text-[10px] text-sub mt-1">占全集 {totalQ} 题</div>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-1.5 flex-wrap">
              <span className="chip bg-canvas text-sub border border-line">选题类型 {s.topicKinds} 类</span>
              <span className="chip bg-canvas text-sub border border-line">已绑定 {s.bound} 题</span>
              {s.unbound ? (
                <span className="chip bg-[#FFF7E8] text-[#B76E00] border border-[#F3E2C2]">未绑定 {s.unbound} 题</span>
              ) : null}
            </div>
          </Card>
        ))}
      </div>

      <SectionCard
        title="题目列表"
        sub="点击表头「问题方向 / 选题类型 / 绑定品牌或产品服务」列可筛选题目；行内直接修改或新增，新增题保存后按问题方向自动归位、序号连续重排；可按住题目行在同一问题方向内拖动调整顺序（不会改变问题方向）"
        right={
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] text-sub">
              {filtersActive ? `筛选结果 ${filteredQuestions.length} / ${questions.length} 题` : `共 ${questions.length} 题`}
            </span>
            {filtersActive ? (
              <button type="button" onClick={resetFilters} className="text-[11.5px] text-brand hover:underline">
                重置筛选
              </button>
            ) : null}
          </div>
        }
        bodyClass="p-0"
      >
        <div className="overflow-x-auto">
        <table className="w-full table-fixed min-w-[980px]">
          <thead className="bg-[#FAFBFD] border-b border-line">
            <tr>
              <Th className="w-[54px]">序号</Th>
              <Th className="w-[150px]">{filterHead("type", "问题方向")}</Th>
              <Th className="w-[210px]">GEO场景问题</Th>
              <Th className="w-[156px]">{filterHead("topic", "选题类型")}</Th>
              <Th className="w-[196px]">{filterHead("product", "绑定品牌 / 产品服务")}</Th>
              <Th className="w-[200px]">目标人群及场景</Th>
              <Th className="w-[84px]">操作</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => {
              if (item.kind === "add" && adding) {
                return (
                  <tr key="__add__" className="border-b border-line last:border-0 bg-[#F6FAFF] align-top">
                    <Td className="pt-3">
                      <span className="chip bg-brand-soft text-brand">新增</span>
                    </Td>
                    <Td className="py-2">{directionSelect(adding.type, changeAddDirection)}</Td>
                    <Td className="py-2">
                      <textarea
                        rows={2}
                        autoFocus
                        className="inp-area text-[12px] py-1.5 leading-snug"
                        value={adding.text}
                        placeholder="输入 GEO 场景问题，如 医用控温仪哪个牌子好？"
                        onChange={(e) => updAdd({ text: e.target.value })}
                      />
                    </Td>
                    <Td className="py-2">{topicSelect(adding.topicType, (v) => updAdd({ topicType: v }))}</Td>
                    <Td className="py-2">{productSelect(adding.productId, (v) => updAdd({ productId: v }))}</Td>
                    <Td className="py-2">
                      <textarea
                        rows={2}
                        className="inp-area text-[12px] py-1.5 leading-snug"
                        value={adding.audience}
                        placeholder="如 ICU 医护 · 高热患者物理降温"
                        onChange={(e) => updAdd({ audience: e.target.value })}
                      />
                    </Td>
                    <Td className="py-2 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={saveAdd}
                          className="text-[12px] text-brand hover:underline disabled:opacity-50"
                        >
                          保存
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            setAdding(null);
                            setNotice(null);
                          }}
                          className="text-[12px] text-sub hover:underline disabled:opacity-50"
                        >
                          取消
                        </button>
                      </div>
                    </Td>
                  </tr>
                );
              }
              if (item.kind !== "q") return null;
              const q = item.q;

              // ── 行内编辑态 ──
              if (editingId === q.id && rowDraft) {
                return (
                  <tr key={q.id} className="border-b border-line last:border-0 bg-[#FCFDFE] align-top">
                    <Td className="font-num text-[12px] text-sub pt-3.5">{q.seq}</Td>
                    <Td className="py-2">{directionSelect(rowDraft.type, (v) => setRowDraft({ ...rowDraft, type: v }))}</Td>
                    <Td className="py-2">
                      <textarea
                        rows={2}
                        autoFocus
                        className="inp-area text-[12px] py-1.5 leading-snug"
                        value={rowDraft.text}
                        onChange={(e) => setRowDraft({ ...rowDraft, text: e.target.value })}
                      />
                    </Td>
                    <Td className="py-2">{topicSelect(rowDraft.topicType, (v) => setRowDraft({ ...rowDraft, topicType: v }))}</Td>
                    <Td className="py-2">{productSelect(rowDraft.productId, (v) => setRowDraft({ ...rowDraft, productId: v }))}</Td>
                    <Td className="py-2">
                      <textarea
                        rows={2}
                        className="inp-area text-[12px] py-1.5 leading-snug"
                        value={rowDraft.audience}
                        onChange={(e) => setRowDraft({ ...rowDraft, audience: e.target.value })}
                      />
                    </Td>
                    <Td className="py-2 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={saveRow}
                          className="text-[12px] text-brand hover:underline disabled:opacity-50"
                        >
                          保存
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={cancelRowEdit}
                          className="text-[12px] text-sub hover:underline disabled:opacity-50"
                        >
                          取消
                        </button>
                      </div>
                    </Td>
                  </tr>
                );
              }

              // ── 查看态 ──
              const isBrandBind = q.productId === BRAND_BIND_ID;
              const prod = q.productId && !isBrandBind ? productById.get(q.productId) : null;
              const hintPos = dropHint?.id === q.id ? dropHint.pos : null;
              const rowShadow =
                hintPos === "before"
                  ? "inset 0 2px 0 0 #1F4FD8"
                  : hintPos === "after"
                    ? "inset 0 -2px 0 0 #1F4FD8"
                    : undefined;
              return (
                <tr
                  key={q.id}
                  draggable={canDrag}
                  onDragStart={(e) => {
                    if (!canDrag) return;
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", q.id);
                    setDragId(q.id);
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setDropHint(null);
                  }}
                  onDragOver={(e) => {
                    // 仅同一问题方向内可放置；跨方向不接收拖放，也不会改变题目方向
                    if (!canDrag || !dragId || dragId === q.id) return;
                    const dragQ = questions.find((x) => x.id === dragId);
                    if (!dragQ || dragQ.type !== q.type) {
                      e.dataTransfer.dropEffect = "none";
                      if (dropHint) setDropHint(null);
                      return;
                    }
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pos = e.clientY < rect.top + rect.height / 2 ? "before" : "after";
                    if (dropHint?.id !== q.id || dropHint.pos !== pos) setDropHint({ id: q.id, pos });
                  }}
                  onDrop={(e) => {
                    if (!canDrag) return;
                    e.preventDefault();
                    const from = dragId || e.dataTransfer.getData("text/plain");
                    const hint = dropHint;
                    setDragId(null);
                    setDropHint(null);
                    if (from && hint) void reorderByDrag(from, hint.id, hint.pos);
                  }}
                  style={{ boxShadow: rowShadow }}
                  className={`border-b border-line last:border-0 row-hover align-top ${
                    canDrag ? "cursor-grab active:cursor-grabbing" : ""
                  } ${dragId === q.id ? "opacity-45" : ""}`}
                >
                  <Td className="font-num text-[12px] text-sub">
                    <span className="inline-flex items-center gap-1">
                      {canDrag ? (
                        <span className="text-[13px] leading-none text-[#C3CBD6] select-none" title="按住拖动调整顺序" aria-hidden>
                          ⠿
                        </span>
                      ) : null}
                      {q.seq}
                    </span>
                  </Td>
                  <Td>
                    <Chip tone={directionTone[q.type]}>{DIRECTION_LABEL[q.type]}</Chip>
                  </Td>
                  <Td className="max-w-[520px]">{q.text}</Td>
                  <Td>
                    {q.topicType ? (
                      <span className="chip bg-[#F4F6FA] text-[#475569] border border-line">{q.topicType}</span>
                    ) : (
                      <span className="text-[12px] text-[#B0B8C4]">未分类</span>
                    )}
                  </Td>
                  <Td className="text-sub text-[12px]">
                    {q.productId ? (
                      isBrandBind ? (
                        <span className="inline-flex items-center gap-1">
                          <Chip tone="blue">品牌</Chip>
                          {brandName}
                        </span>
                      ) : prod ? (
                        <span className="inline-flex items-center gap-1">
                          {prod.kind === "service" ? <Chip tone="purple">服务</Chip> : null}
                          {prod.name}
                        </span>
                      ) : (
                        <span className="text-[#B0B8C4]">原绑定产品已删除</span>
                      )
                    ) : (
                      <span className="text-sub">不绑定</span>
                    )}
                  </Td>
                  <Td className="text-[12px] text-sub">{q.audience || <span className="text-[#B0B8C4]">未填写</span>}</Td>
                  <Td className="whitespace-nowrap">
                    {locked ? (
                      <span className="text-[12px] text-[#B0B8C4]">只读</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => startRowEdit(q)}
                          className="text-[12px] text-brand hover:underline disabled:opacity-50"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => removeRow(q)}
                          className="text-[12px] text-rise hover:underline disabled:opacity-50"
                        >
                          删除
                        </button>
                      </div>
                    )}
                  </Td>
                </tr>
              );
            })}
            {!rows.length ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-[12px] text-[#B0B8C4]">
                  {tab === "all" && topicFilter === "all" && productFilter === "all"
                    ? "暂无题目，点击下方「+ 新增题目」添加"
                    : "当前筛选条件下暂无题目，可调整或重置筛选"}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
        </div>
        <div className="flex items-center justify-center border-t border-line px-4 py-3.5">
          {locked ? (
            <button
              className="btn-ghost h-8"
              disabled
              title="当前已设为仅后台可编辑，可在「系统设置」中开启前端编辑"
            >
              + 新增题目
            </button>
          ) : (
            <button
              type="button"
              onClick={openAdd}
              disabled={adding !== null}
              className="btn-primary h-8 disabled:opacity-60"
            >
              + 新增题目
            </button>
          )}
        </div>
      </SectionCard>

      <div className="mt-4">
        <SectionCard
          title="训练词库"
          sub={`${state.words.length} 个词，来自品牌别名、产品名与型号、竞品名与识别词（去重后用于命中识别）`}
          right={
            <button
              type="button"
              onClick={() => setWordModal(true)}
              className="text-[12px] text-brand hover:underline"
            >
              管理词库 →
            </button>
          }
        >
          <div className="flex flex-wrap gap-1.5">
            {state.words.map((w) => (
              <span key={w} className="chip bg-canvas text-[#5A6675] border border-line">
                {w}
              </span>
            ))}
          </div>
        </SectionCard>
      </div>

      {filterMenu ? (
        <div
          data-filter-menu
          role="menu"
          aria-label={menuTitle}
          className="fixed z-50 rounded-xl border border-line bg-white py-1.5 shadow-[0_12px_32px_rgba(20,32,60,0.14)]"
          style={{ left: filterMenu.left, top: filterMenu.top, width: filterMenu.width }}
        >
          <div className="px-3 pb-1 pt-0.5 text-[10.5px] text-sub">{menuTitle}</div>
          <div className="max-h-[300px] overflow-y-auto scroll-thin">
            {menuItems.map((it) => {
              const on = it.value === menuCurrentValue;
              return (
                <button
                  key={it.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  onClick={() => applyMenuValue(it.value)}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[12px] hover:bg-canvas ${
                    on ? "font-medium text-brand" : "text-ink"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${on ? "bg-brand" : "bg-transparent"}`} />
                    <span className="truncate">{it.label}</span>
                  </span>
                  <span className="shrink-0 text-[11px] tabular-nums text-sub">{it.count}</span>
                </button>
              );
            })}
          </div>
          {activeFilterLabel(filterMenu.col) ? (
            <div className="mt-1 border-t border-line px-2 pt-1.5">
              <button
                type="button"
                onClick={() => {
                  if (filterMenu.col === "type") setTab("all");
                  else if (filterMenu.col === "topic") setTopicFilter("all");
                  else setProductFilter("all");
                  setFilterMenu(null);
                }}
                className="w-full rounded-md px-2 py-1 text-left text-[11.5px] text-brand hover:bg-canvas"
              >
                清除该列筛选
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {wordModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-[#0F172A]/40 backdrop-blur-[2px]" onClick={() => setWordModal(false)} />
          <div className="relative bg-white rounded-2xl w-full max-w-[760px] max-h-[86vh] flex flex-col shadow-2xl border border-line overflow-hidden">
            <div className="px-6 pt-5 pb-4 border-b border-line shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-[16px] font-semibold text-ink">训练词库</div>
                  <div className="text-[12px] text-sub mt-1">
                    共 {state.words.length} 个词 · 词库由品牌与产品资料自动汇总去重，在对应栏目修改后即时生效
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWordModal(false)}
                  className="text-[12px] text-sub hover:text-ink px-2 py-1 rounded border border-line"
                >
                  关闭
                </button>
              </div>
            </div>
            <div className="overflow-y-auto px-6 py-4 space-y-4">
              {wordGroups.map((g) => (
                <div key={g.key} className="rounded-xl border border-line p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-medium text-ink">{g.label}</span>
                      <Chip tone="gray">{g.words.length} 个</Chip>
                    </div>
                    <Link href={g.href} className="text-[12px] text-brand hover:underline shrink-0" onClick={() => setWordModal(false)}>
                      {g.hrefText} →
                    </Link>
                  </div>
                  <div className="text-[11px] text-sub mt-0.5">{g.hint}</div>
                  {g.words.length ? (
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      {g.words.map((w) => (
                        <span key={w} className="chip bg-canvas text-[#5A6675] border border-line">
                          {w}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[12px] text-[#B0B8C4] mt-2">暂无</div>
                  )}
                </div>
              ))}
            </div>
            <div className="px-6 py-3 border-t border-line bg-[#FAFBFD] shrink-0 text-[11px] text-sub">
              提示：词库为只读汇总，命中识别直接使用上述词条；品牌别名、产品名称/别名/型号请到品牌知识库对应栏目修改，竞品请在竞品分析中管理，保存后词库即时更新。
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
