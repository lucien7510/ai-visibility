import * as XLSX from "xlsx-js-style";
import {
  BRAND_BIND_ID,
  DIRECTIONS,
  DIRECTION_LABEL,
  TOPIC_TYPES,
  fallbackTopic,
  isQuestionEditLocked,
  isTopicType,
  prepareQuestions,
} from "./questions";
import type { Brand, DB, Product, QType, QuestionSeed } from "./types";
import { bufferOf, contentSheet, guideSheet, nowCST, templateSheet } from "./xlsx-kit";

// ───────────────────────── 工作表约定 ─────────────────────────

const SHEET = {
  guide: "填写说明",
  questions: "题库",
};

const Q_HEAD = ["序号", "问题方向", "GEO场景问题", "选题类型", "绑定品牌 / 产品服务", "目标人群及场景"];

const Q_GUIDE_ROWS: unknown[][] = [
  ["问题集基线 · 题库填写说明"],
  [],
  ["一、模板怎么用"],
  ["1", "在「问题集基线」点击「导出模板」下载本工作簿；本模板只包含表头、示例行与填写要求，不含线上题库数据。"],
  ["2", "只需填写「题库」工作表：一行一道题，填写 问题方向、GEO场景问题、选题类型、绑定品牌 / 产品服务、目标人群及场景；「序号」由系统自动编号，可留空，无需手工维护。"],
  ["3", "问题方向只能填：品牌认知 / 产品认知 / 场景认知（也可简填 品牌 / 产品 / 场景）；带品牌的题请归入品牌认知，产品认知与场景认知默认不含品牌词，用于衡量「无品牌推荐」。"],
  ["4", "表头行请勿删除、改名或调整列顺序；空白行可保留，也可自行加行。"],
  ["5", "浅黄色行为示例行，请替换为真实题目或整行删除；导入时与示例完全相同的行会被自动忽略。"],
  ["6", "填好后回到系统点击「导入模板」上传：会以文件中的题目整体覆盖当前问题集基线；题干相同的已有题会保留原身份与历史采集，题干被改写或删除的题，其历史采集作废。"],
  ["7", "格式不合法的行会逐条提示并跳过；未填写或不合法的选题类型会按问题方向自动补默认值并提示。"],
  ["8", "想查看当前全部题目？点击「导出内容」，导出带排版和表格样式的完整题目表，仅供查看 / 归档（也可按同一列结构再次导入）。"],
  [],
  ["二、「题库」工作表填写要求"],
  ["工作表", "填写要求", "是否必填"],
  ["题库", "一行一道题：问题方向（品牌认知 / 产品认知 / 场景认知）、GEO场景问题（题干，必填）、选题类型（下拉枚举，见下方）、绑定品牌 / 产品服务（填「品牌」「本品牌」或品牌名绑定本品牌；或填产品/服务名称、别名或型号；留空表示不绑定）、目标人群及场景。序号列可留空。", "是"],
  [],
  ["三、可选项说明"],
  ["问题方向", "品牌认知（已知品牌后，AI 答得对不对）/ 产品认知（不含品牌词的品类推荐）/ 场景认知（场景问题能否进入方案）", ""],
  ["选题类型", TOPIC_TYPES.join(" / "), ""],
  ["绑定品牌 / 产品服务", "绑定品牌：填「品牌」「本品牌」、「品牌 · 名称」，或品牌名称 / 简称 / 别名（如 某某品牌）；绑定产品/服务：填产品 / 服务名称（可带「产品 ·」「服务 ·」前缀），也支持别名、规格型号；留空或填「不绑定」表示不绑定。每题只能绑定一个对象。", ""],
  ["序号", "由系统按问题方向自动连续编号，模板与导入均不需要手工填写；导出内容里的序号仅供参考。", ""],
];

const Q_EXAMPLES: string[][] = [
  ["", "品牌认知", "（示例）某医用控温仪品牌的注册证编号与适用范围是什么？", "资质合规", "品牌", "设备科 / 采购 · 资质核验"],
  ["", "产品认知", "（示例）ICU 患者亚低温治疗设备推荐哪些品牌？", "产品推荐", "医用控温仪", "ICU / 设备科 · 设备选型"],
  ["", "场景认知", "（示例）手术室如何为患者选择术中保温设备？", "场景方案", "", "手术室 / 护理部 · 患者保温"],
];

const rowKey = (vals: string[]) => vals.map((v) => String(v ?? "").trim()).join("\u0001");
const EXAMPLE_KEYS = new Set(Q_EXAMPLES.map(rowKey));

function isExampleRow(vals: string[]): boolean {
  return EXAMPLE_KEYS.has(rowKey(vals));
}

// ───────────────────────── 导出模板（表头 + 示例 + 填写要求） ─────────────────────────

export function buildQuestionsTemplate(): Buffer {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, guideSheet(Q_GUIDE_ROWS), SHEET.guide);
  XLSX.utils.book_append_sheet(
    wb,
    templateSheet(Q_HEAD, Q_EXAMPLES, [10, 14, 52, 14, 24, 30]),
    SHEET.questions
  );
  return bufferOf(wb);
}

// ───────────────────────── 导出内容（完整题目 + 统计概览 + 美化） ─────────────────────────

export function buildQuestionsContentExport(db: DB): Buffer {
  const wb = XLSX.utils.book_new();
  const name = db.brand.name || db.brand.shortName || "企业";
  const stamp = `${name} · 导出时间 ${nowCST()}（北京时间）`;
  const qs = db.questions ?? [];
  const prodName = new Map((db.products ?? []).map((p) => [p.id, p.name] as const));

  const countType = (t: QType) => qs.filter((q) => q.type === t).length;
  const brandLabel = db.brand.shortName || db.brand.name || "本品牌";
  const brandBound = qs.filter((q) => q.productId === BRAND_BIND_ID).length;
  const bound = qs.filter(
    (q) => q.productId && (q.productId === BRAND_BIND_ID ? true : prodName.has(q.productId))
  ).length;
  const overviewRows: unknown[][] = [
    ["题目总数", qs.length, "当前问题集基线全部题目"],
    ...DIRECTIONS.map((t) => [DIRECTION_LABEL[t], countType(t), {
      brand: "已知品牌后，AI 答得对不对",
      product: "不含品牌词的品类推荐",
      scene: "场景问题能否进入方案",
    }[t]]),
    ["已绑定", bound, "题目关联了品牌、产品或服务"],
    ["其中：绑定品牌", brandBound, "题目绑定到本品牌"],
    ["未绑定", qs.length - bound, "不绑定品牌、产品或服务的题目"],
  ];
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: `问题集基线 · 统计概览`,
      subtitle: stamp,
      header: ["统计项", "数量", "说明"],
      rows: overviewRows,
      widths: [22, 12, 44],
      centerCols: [1],
    }),
    "统计概览"
  );

  const questionRows = qs.map((q, i) => [
    i + 1,
    DIRECTION_LABEL[q.type] ?? q.type,
    q.text,
    q.topicType || "未分类",
    q.productId
      ? q.productId === BRAND_BIND_ID
        ? `品牌 · ${brandLabel}`
        : prodName.get(q.productId) ?? "原绑定产品已删除"
      : "不绑定",
    q.audience ?? "",
  ]);
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: `${name} · 问题集基线（共 ${qs.length} 题）`,
      subtitle: stamp,
      header: Q_HEAD,
      rows: questionRows,
      widths: [8, 14, 56, 14, 24, 32],
      centerCols: [0, 1, 3],
    }),
    SHEET.questions
  );

  return bufferOf(wb);
}

// ───────────────────────── 导入模板 ─────────────────────────

type Row = unknown[];

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return "";
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`;
  }
  return String(v).trim();
}

function rowsOf(ws: XLSX.WorkSheet): Row[] {
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: true, blankrows: true }) as unknown as Row[];
}

function rowEmpty(r: Row | undefined): boolean {
  return !r || r.every((c) => cellText(c) === "");
}

function findQuestionSheet(wb: XLSX.WorkBook): XLSX.WorkSheet | null {
  const keywords = ["题库", "问题集", "问题基线", "问题清单"];
  for (const n of wb.SheetNames) {
    if (keywords.includes(n.replace(/\s+/g, ""))) return wb.Sheets[n];
  }
  for (const n of wb.SheetNames) {
    if (keywords.some((k) => n.replace(/\s+/g, "").includes(k))) return wb.Sheets[n];
  }
  return null;
}

function colIndex(header: Row, names: string[], fallback: number): number {
  const cells = header.map((c) => cellText(c).replace(/\s+/g, ""));
  for (const n of names) {
    const i = cells.findIndex((h) => h === n);
    if (i >= 0) return i;
  }
  for (const n of names) {
    const i = cells.findIndex((h) => h.includes(n));
    if (i >= 0) return i;
  }
  return fallback;
}

function parseDirection(v: unknown): QType | null {
  const s = cellText(v).replace(/\s+/g, "");
  if (!s) return null;
  if (s.includes("品牌")) return "brand";
  if (s.includes("产品")) return "product";
  if (s.includes("场景")) return "scene";
  if (s === "brand") return "brand";
  if (s === "product") return "product";
  if (s === "scene") return "scene";
  return null;
}

/** 绑定产品或服务：支持名称、别名、型号、带「产品 / 服务」前缀；空值=不绑定 */
function matchProductRef(ref: string, products: Product[]): Product | null {
  let r = ref.trim();
  if (!r || /^(不绑定|未绑定|无|不绑定产品|不绑定服务|—|-|\/)$/.test(r)) return null;
  r = r.replace(/^(产品|服务)\s*[·:：]\s*/, "").trim();
  if (!r) return null;
  const lower = r.toLowerCase();
  const byId = products.find((p) => p.id === ref.trim());
  if (byId) return byId;
  const byExact = products.find(
    (p) =>
      p.name.toLowerCase() === lower ||
      (p.aliases ?? []).some((a) => a.toLowerCase() === lower) ||
      (p.models ?? []).some((m) => m.toLowerCase() === lower)
  );
  if (byExact) return byExact;
  return (
    products.find(
      (p) =>
        (p.aliases ?? []).some((a) => a && lower.includes(a.toLowerCase())) ||
        (p.models ?? []).some((m) => m && lower.includes(m.toLowerCase())) ||
        (p.name && lower.includes(p.name.toLowerCase()))
    ) ?? null
  );
}

/** 绑定品牌：支持「品牌」「本品牌」「品牌 · 名称」或品牌名称 / 简称 / 别名 */
function isBrandRef(ref: string, brand: Brand): boolean {
  const r = ref.trim();
  if (!r) return false;
  if (/^(品牌|本品牌)$/.test(r) || /^品牌\s*[·:：]/.test(r)) return true;
  const lower = r.toLowerCase();
  return [brand.name, brand.shortName, ...(brand.aliases ?? [])]
    .map((x) => String(x ?? "").trim().toLowerCase())
    .some((x) => !!x && x === lower);
}

export class QuestionLockedError extends Error {}

export interface QuestionImportSummary {
  sheets: string[];
  total: number;
  added: number;
  updated: number;
  removed: number;
  skipped: number;
  removedAnswers: number;
  warnings: string[];
}

/** 导入填好的题库模板：整体覆盖题目（题干相同的已有题保留原身份与历史采集） */
export function applyQuestionImport(db: DB, buffer: Buffer): QuestionImportSummary {
  if (isQuestionEditLocked(db)) {
    throw new QuestionLockedError("问题集基线当前已设为「仅后台可编辑」，请先在系统设置中开启前端编辑");
  }

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buffer, { type: "buffer", cellDates: false });
  } catch {
    throw new Error("无法解析该文件，请确认是 .xlsx / .xls 格式的 Excel 文件");
  }

  const ws = findQuestionSheet(wb);
  if (!ws) throw new Error("未识别到「题库」工作表，请先点击「导出模板」，在导出的工作簿里填写后再导入");

  const rows = rowsOf(ws);
  let headerRow = -1;
  for (let i = 0; i < Math.min(rows.length, 12); i++) {
    const r = rows[i];
    if (!r) continue;
    const cells = r.map((c) => cellText(c).replace(/\s+/g, ""));
    const hasDir = cells.some((c) => c.includes("问题方向"));
    const hasText = cells.some((c) => /GEO场景问题|场景问题|题干/.test(c));
    if (hasDir && hasText) {
      headerRow = i;
      break;
    }
  }
  if (headerRow < 0) {
    throw new Error("「题库」工作表未找到表头（需包含「问题方向」「GEO场景问题」等列），请使用「导出模板」得到的表头");
  }

  const header = rows[headerRow];
  const iSeq = colIndex(header, ["序号", "编号"], 0);
  const iDir = colIndex(header, ["问题方向", "方向"], 1);
  const iText = colIndex(header, ["GEO场景问题", "场景问题", "题干", "问题"], 2);
  const iTopic = colIndex(header, ["选题类型", "题型"], 3);
  const iProduct = colIndex(
    header,
    ["绑定产品或服务", "绑定品牌/产品服务", "绑定品牌/产品或服务", "绑定品牌或产品服务", "绑定品牌", "绑定产品", "绑定对象", "产品/服务", "产品或服务"],
    4
  );
  const iAud = colIndex(header, ["目标人群及场景", "目标人群", "人群及场景"], 5);

  const products = db.products ?? [];
  const warnings: string[] = [];
  const parsed: { type: QType; text: string; topicType: string; productId: string | null; audience: string }[] = [];
  const UNBOUND = /^(不绑定|未绑定|无|不绑定产品|不绑定服务|—|-|\/)$/;
  let skipped = 0;

  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i];
    if (rowEmpty(r)) continue;
    const seq = cellText(r[iSeq]);
    const dirRaw = cellText(r[iDir]);
    const text = cellText(r[iText]);
    const topicRaw = cellText(r[iTopic]);
    const prodRaw = cellText(r[iProduct]);
    const audience = cellText(r[iAud]);
    if (isExampleRow([seq, dirRaw, text, topicRaw, prodRaw, audience])) continue;

    const line = i + 1;
    const type = parseDirection(r[iDir]);
    if (!type) {
      warnings.push(`第 ${line} 行：问题方向「${dirRaw || "（空）"}」无法识别，已跳过`);
      skipped += 1;
      continue;
    }
    if (!text) {
      warnings.push(`第 ${line} 行：GEO 场景问题为空，已跳过`);
      skipped += 1;
      continue;
    }
    let topicType = topicRaw;
    if (!isTopicType(topicType)) {
      topicType = fallbackTopic(type);
      if (topicRaw) warnings.push(`第 ${line} 行：选题类型「${topicRaw}」不在枚举内，已按方向设为「${topicType}」`);
      else warnings.push(`第 ${line} 行：未填选题类型，已按方向设为「${topicType}」`);
    }

    let productId: string | null = null;
    if (prodRaw && !UNBOUND.test(prodRaw)) {
      const prod = matchProductRef(prodRaw, products);
      if (prod) productId = prod.id;
      else if (isBrandRef(prodRaw, db.brand)) productId = BRAND_BIND_ID;
      else warnings.push(`第 ${line} 行：未找到品牌 / 产品 / 服务「${prodRaw}」，已设为不绑定`);
    }

    parsed.push({ type, text, topicType, productId, audience });
  }

  if (!parsed.length) {
    throw new Error("「题库」工作表未解析到任何有效题目，请填写「问题方向」与「GEO场景问题」后再导入");
  }

  const prev = db.questions ?? [];
  // 题干相同的已有题：按顺序保留原身份（id）与历史采集（题库本身允许同题干多题，逐行配对）
  const idsByText = new Map<string, string[]>();
  for (const q of prev) {
    const key = q.text.trim().toLowerCase();
    const arr = idsByText.get(key) ?? [];
    arr.push(q.id);
    idsByText.set(key, arr);
  }
  const usedIds = new Set<string>();
  const input = parsed.map((p) => {
    const id = (idsByText.get(p.text.trim().toLowerCase()) ?? []).find((x) => !usedIds.has(x));
    if (id) {
      usedIds.add(id);
      return { ...p, id };
    }
    return { ...p };
  });

  const prevById = new Map(prev.map((q) => [q.id, q]));
  const next = prepareQuestions(input, prev, products.map((p) => p.id));
  const nextById = new Map(next.map((q) => [q.id, q]));

  const stale = new Set<string>();
  for (const [id, old] of prevById) {
    const cur = nextById.get(id);
    if (!cur || cur.text !== old.text) stale.add(id);
  }
  const beforeAnswers = db.answers.length;
  if (stale.size) db.answers = db.answers.filter((a) => !stale.has(a.qid));
  db.questions = next;

  const updated = next.filter((q) => prevById.has(q.id) && prevById.get(q.id)?.text === q.text).length;
  const added = next.filter((q) => !prevById.has(q.id)).length;
  const removed = prev.filter((q) => !nextById.has(q.id)).length;

  return {
    sheets: [SHEET.questions],
    total: next.length,
    added,
    updated,
    removed,
    skipped,
    removedAnswers: beforeAnswers - db.answers.length,
    warnings,
  };
}

/** 供表头检查等复用（保持导出结构可再导入） */
export const QUESTION_HEADERS = Q_HEAD;
