import * as XLSX from "xlsx-js-style";
import {
  BRAND_FIELDS,
  applyBrandField,
  brandErrors,
  brandFieldText,
  isFilled,
  normalizeAliases,
  normalizeBrand,
  normalizeDateValue,
  normalizeModels,
  patentProductIds,
  honorProductIds,
  splitList,
} from "./kb";
import type { ContactItem, CustomerCase, DB, HonorItem, PatentItem, Product, SocialAccount, SpecRow } from "./types";
import {
  ST,
  autoRowHeight,
  bufferOf,
  contentSheet,
  guideSheet,
  nowCST,
  setCellStyle,
  templateSheet,
} from "./xlsx-kit";


// ───────────────────────── 工作表约定 ─────────────────────────

const SHEET = {
  guide: "填写说明",
  brand: "品牌信息",
  contacts: "联系方式",
  products: "产品与服务",
  specs: "产品参数",
  customers: "客户案例",
  patents: "知识产权",
  honors: "荣誉资质",
  social: "官方社媒",
};

const HEAD = {
  contacts: ["名称", "号码/内容", "备注"],
  // 新列统一追加在末尾，保证旧模板（缺列）按表头匹配时原有列索引不偏移
  products: ["类型", "名称", "规格型号（多个用分号分隔）", "一句话简介", "详细介绍", "核心卖点（分号分隔）", "许可编号", "状态", "别名（多个用逗号分隔）"],
  specs: ["产品名称", "产品型号", "参数名", "参数值"],
  customers: ["客户名称", "使用产品类型", "备注"],
  patents: ["名称", "专利号/证书号", "类型", "备注"],
  honors: ["名称", "证书号", "发证机关", "有效期至", "备注"],
  social: ["平台名称", "社媒账号名", "主页地址（选填）"],
};

// ───────────────────────── 示例行（模板只带表头 + 示例 / 填写要求） ─────────────────────────

type ExampleKey = "contacts" | "products" | "specs" | "customers" | "patents" | "honors" | "social";

const EXAMPLES: Record<ExampleKey, string[][]> = {
  contacts: [
    ["销售电话", "0551-00000000", "工作日 8:30-17:30（示例）"],
    ["售后电话", "0551-00000001", "24 小时（示例）"],
  ],
  products: [
    [
      "产品",
      "示例产品名称",
      "型号A；型号B",
      "一句话说明这个产品是什么、解决什么问题",
      "适用范围、使用方法、禁忌症等详细介绍",
      "卖点一；卖点二",
      "皖械注准20XXXXXXX",
      "启用",
      "别名一, 别名二",
    ],
    [
      "服务",
      "示例服务名称",
      "",
      "一句话说明这项服务的内容",
      "服务流程、服务范围等详细介绍",
      "服务亮点一；服务亮点二",
      "",
      "启用",
      "别名一",
    ],
  ],
  specs: [["示例产品名称", "型号A", "控温精度", "±0.1 ℃"]],
  customers: [["某某市第一人民医院", "示例产品名称", "ICU 装机 6 台（示例）"]],
  patents: [["一种双通道医用控温装置", "ZL2024 2 XXXXXXX.X", "实用新型", "示例，请替换为真实信息"]],
  honors: [["高新技术企业证书", "GR20XXXXXXXX", "安徽省科学技术厅", "2027-12-31", "示例，请替换为真实信息"]],
  social: [["微信公众号", "示例品牌公众号", ""]],
};

const rowKey = (vals: string[]) => vals.map((v) => v.trim()).join("\u0001");
const EXAMPLE_KEYS: Record<ExampleKey, Set<string>> = {
  contacts: new Set(EXAMPLES.contacts.map(rowKey)),
  products: new Set(EXAMPLES.products.map(rowKey)),
  specs: new Set(EXAMPLES.specs.map(rowKey)),
  customers: new Set(EXAMPLES.customers.map(rowKey)),
  patents: new Set(EXAMPLES.patents.map(rowKey)),
  honors: new Set(EXAMPLES.honors.map(rowKey)),
  social: new Set(EXAMPLES.social.map(rowKey)),
};
/** 模板里未替换的示例行：导入时静默忽略，避免把示例当成真实数据写入 */
function isExampleRow(kind: ExampleKey, vals: string[]): boolean {
  return EXAMPLE_KEYS[kind].has(rowKey(vals));
}

const GUIDE_ROWS: unknown[][] = [
  ["品牌知识库 · 填写说明"],
  [],
  ["一、模板怎么用"],
  ["1", "在系统「品牌知识库」点击「导出模板」下载本工作簿；本模板只包含表头、示例行与填写要求，不含线上数据。"],
  ["2", "请填写「品牌信息」「联系方式」「产品与服务」「产品参数」「客户案例」「知识产权」「荣誉资质」「官方社媒」八个工作表；本说明表无需填写。"],
  ["3", "每个工作表第 1 行为表头，请勿删除、改名或调整列顺序；空白行可保留，也可自行加行。"],
  ["4", "表中浅黄色行为示例行，请替换为真实内容或整行删除；导入时与示例完全相同的行会被自动忽略。"],
  ["5", "填好后回到系统点击「导入模板」上传：文件里出现的工作表会整体覆盖线上对应内容；未出现的工作表保持线上数据不变。"],
  ["6", "带 * 号的品牌字段为必填；必填项缺失或格式错误会中止导入并提示具体字段；行级问题会逐条列出提示。"],
  ["7", "想查看当前完整知识库？点击「导出内容」，导出带排版和表格样式的完整数据，仅供查看 / 归档，不用于回导。"],
  [],
  ["二、各工作表填写要求"],
  ["工作表", "填写要求", "是否必填"],
  ["品牌信息", "两列：字段 / 值。带 * 号的字段必填：公司全称、品牌简称、官网、成立时间、所属行业、所在地区、一句话介绍、注册地址、通讯地址。", "是"],
  ["联系方式", "一行一条：名称、号码/内容、备注。可加任意多条，如 销售电话、销售电话2、售后电话、电子邮箱、微信公众号。", "否"],
  ["产品与服务", "一行一个产品或服务：类型填「产品」或「服务」；规格型号可填多个（用分号或顿号分隔）；别名多个用逗号分隔；核心卖点用分号分隔；状态填「启用」或「草稿」。产品图片与彩页请在线在「产品与服务」栏目上传。", "否"],
  ["产品参数", "一行一个参数：产品名称 / 产品型号（用于匹配产品，至少填一个）/ 参数名 / 参数值。", "否"],
  ["客户案例", "一行一个案例：客户名称、使用产品类型（对应产品或服务名称，如 医用控温仪 / 医用升温毯）、备注。", "否"],
  ["知识产权", "一行一项：名称、专利号/证书号、类型（发明专利 / 实用新型 / 外观设计 / 软件著作权 / 商标）、备注。", "否"],
  ["荣誉资质", "一行一项：名称、证书号、发证机关、有效期至（YYYY-MM-DD 或「长期」）、备注。", "否"],
  ["官方社媒", "一行一个账号：平台名称（如 微信公众号 / 微信视频号 / 抖音 / 小红书 / 微博 / 哔哩哔哩 / 知乎 / 快手 / 百家号）、社媒账号名、主页地址（选填）。", "否"],
  [],
  ["三、格式说明"],
  ["日期格式", "支持 2026-12-31 / 2026/12/31 / 2026年12月31日 / Excel 日期单元格；长期有效填「长期」。", ""],
  ["多个值", "品牌别名、产品别名、核心关键词、核心卖点、规格型号：用逗号、分号或换行分隔。", ""],
  ["官网", "填域名或完整 URL 均可，系统会自动去除 https:// 与路径。", ""],
  ["图片与彩页", "产品图片、产品彩页需在系统「品牌知识库 → 产品与服务」中上传，模板不包含二进制文件。", ""],
];

// ───────────────────────── 导出模板（只有表头 + 示例 / 填写要求） ─────────────────────────

export function buildTemplate(_db?: DB): Buffer {
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(wb, guideSheet(GUIDE_ROWS), SHEET.guide);

  const brandHeader = ["字段", "值（请填写）", "是否必填", "填写要求与示例"];
  const brandRows: string[][] = BRAND_FIELDS.filter((f) => !f.sheet).map((f) => [
    f.label,
    "",
    f.required ? "是" : "否",
    f.hint,
  ]);
  const brandWs = XLSX.utils.aoa_to_sheet([brandHeader, ...brandRows]);
  brandWs["!cols"] = [{ wch: 20 }, { wch: 44 }, { wch: 10 }, { wch: 60 }];
  brandWs["!rows"] = [{ hpt: 28 }, ...brandRows.map((r) => ({ hpt: autoRowHeight(r, [20, 44, 10, 60]) }))];
  brandHeader.forEach((_, c) => setCellStyle(brandWs, 0, c, ST.head));
  brandRows.forEach((r, ri) => {
    for (let c = 0; c < brandHeader.length; c++) {
      let st = ri % 2 === 1 ? ST.cellAlt : ST.cell;
      if (c === 1) st = ST.cellAlt; // 值列留空，等待填写
      if (c === 2 && r[2] === "是") st = ST.cellRequired;
      setCellStyle(brandWs, 1 + ri, c, st);
    }
  });
  XLSX.utils.book_append_sheet(wb, brandWs, SHEET.brand);

  XLSX.utils.book_append_sheet(
    wb,
    templateSheet(HEAD.contacts, EXAMPLES.contacts, [18, 30, 34]),
    SHEET.contacts
  );
  XLSX.utils.book_append_sheet(
    wb,
    templateSheet(
      HEAD.products,
      EXAMPLES.products,
      [8, 22, 26, 36, 44, 34, 22, 8, 26]
    ),
    SHEET.products
  );
  XLSX.utils.book_append_sheet(
    wb,
    templateSheet(HEAD.specs, EXAMPLES.specs, [22, 18, 22, 40]),
    SHEET.specs
  );
  XLSX.utils.book_append_sheet(
    wb,
    templateSheet(HEAD.customers, EXAMPLES.customers, [30, 26, 34]),
    SHEET.customers
  );
  XLSX.utils.book_append_sheet(
    wb,
    templateSheet(HEAD.patents, EXAMPLES.patents, [32, 26, 16, 32]),
    SHEET.patents
  );
  XLSX.utils.book_append_sheet(
    wb,
    templateSheet(HEAD.honors, EXAMPLES.honors, [30, 24, 24, 14, 28]),
    SHEET.honors
  );
  XLSX.utils.book_append_sheet(
    wb,
    templateSheet(HEAD.social, EXAMPLES.social, [18, 28, 44]),
    SHEET.social
  );

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

// ───────────────────────── 导出内容（完整数据 + 排版美化） ─────────────────────────

export function buildContentExport(db: DB): Buffer {
  const wb = XLSX.utils.book_new();
  const name = db.brand.name || db.brand.shortName || "企业";
  const stamp = `${name} · 导出时间 ${nowCST()}（北京时间）`;

  const prods = db.products ?? [];
  const contacts = db.contacts ?? [];
  const customers = db.brand.customers ?? [];
  const patents = db.brand.patents ?? [];
  const honors = db.brand.honors ?? [];
  const socials = db.brand.social ?? [];
  const prodName = (id: string) => prods.find((p) => p.id === id)?.name ?? "";
  const joinLinks = (ids: string[]) => ids.map(prodName).filter(Boolean).join("、");

  // 概览
  const overviewRows: unknown[][] = [
    ["品牌信息", BRAND_FIELDS.filter((f) => !f.sheet).length, "公司档案、工商与地址等基础字段"],
    ["联系方式", contacts.length, "销售 / 售后电话、邮箱等"],
    ["产品与服务", prods.length, "产品与服务基本信息"],
    ["产品参数", prods.reduce((s, p) => s + (p.specs?.length ?? 0), 0), "各产品 / 服务的参数明细"],
    ["客户案例", customers.length, "主要客户与使用产品"],
    ["知识产权", patents.length, "专利、软著、商标等"],
    ["荣誉资质", honors.length, "企业荣誉与资质证书"],
    ["官方社媒", socials.length, "官方自媒体账号"],
  ];
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: "品牌知识库 · 内容导出",
      subtitle: stamp,
      header: ["工作表", "数量", "内容说明"],
      rows: overviewRows,
      widths: [20, 12, 46],
      centerCols: [1],
    }),
    "内容概览"
  );

  // 品牌信息
  const brandRows = BRAND_FIELDS.filter((f) => !f.sheet).map((f) => [
    f.label,
    brandFieldText(db.brand, f.key) || "",
    f.required ? "必填" : "选填",
    f.hint,
  ]);
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: `品牌信息 · ${name}`,
      subtitle: stamp,
      header: ["字段", "内容", "是否必填", "填写说明"],
      rows: brandRows,
      widths: [20, 52, 10, 46],
      centerCols: [2],
    }),
    SHEET.brand
  );

  // 联系方式
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: `联系方式 · ${name}`,
      subtitle: stamp,
      header: HEAD.contacts,
      rows: contacts.map((c) => [c.label, c.value, c.note ?? ""]),
      widths: [18, 32, 36],
    }),
    SHEET.contacts
  );

  // 产品与服务
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: `产品与服务 · ${name}`,
      subtitle: `${stamp} · 共 ${prods.length} 个`,
      header: [...HEAD.products, "图片数", "彩页数"],
      rows: prods.map((p) => [
        p.kind === "service" ? "服务" : "产品",
        p.name,
        (p.models ?? []).join("；"),
        p.summary ?? "",
        p.details ?? "",
        p.highlights.join("；"),
        p.certNo ?? "",
        p.status === "draft" ? "草稿" : "启用",
        (p.aliases ?? []).join(", "),
        (p.images ?? []).length,
        (p.brochures ?? []).length,
      ]),
      widths: [8, 22, 24, 32, 42, 32, 22, 8, 24, 8, 8],
      centerCols: [0, 7, 9, 10],
    }),
    SHEET.products
  );

  // 产品参数
  const specRows: unknown[][] = [];
  for (const p of prods) {
    for (const sp of p.specs ?? []) specRows.push([p.name, (p.models ?? []).join("、"), sp.key, sp.value]);
  }
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: `产品参数 · ${name}`,
      subtitle: `${stamp} · 共 ${specRows.length} 项`,
      header: HEAD.specs,
      rows: specRows,
      widths: [22, 20, 24, 40],
    }),
    SHEET.specs
  );

  // 客户案例
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: `客户案例 · ${name}`,
      subtitle: `${stamp} · 共 ${customers.length} 条`,
      header: HEAD.customers,
      rows: customers.map((c) => [c.customer, c.product, c.note ?? ""]),
      widths: [30, 26, 36],
    }),
    SHEET.customers
  );

  // 知识产权（附关联产品）
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: `知识产权 · ${name}`,
      subtitle: `${stamp} · 共 ${patents.length} 项`,
      header: [...HEAD.patents, "关联产品/服务"],
      rows: patents.map((p) => [p.name, p.no, p.type ?? "", p.note ?? "", joinLinks(patentProductIds(p, prods))]),
      widths: [32, 26, 16, 28, 24],
    }),
    SHEET.patents
  );

  // 荣誉资质（附关联产品）
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: `荣誉资质 · ${name}`,
      subtitle: `${stamp} · 共 ${honors.length} 项`,
      header: [...HEAD.honors, "关联产品/服务"],
      rows: honors.map((h) => [
        h.name,
        h.no,
        h.issuer ?? "",
        h.validUntil || "",
        h.note ?? "",
        joinLinks(honorProductIds(h, prods)),
      ]),
      widths: [30, 24, 24, 14, 24, 24],
    }),
    SHEET.honors
  );

  // 官方社媒
  XLSX.utils.book_append_sheet(
    wb,
    contentSheet({
      title: `官方社媒 · ${name}`,
      subtitle: `${stamp} · 共 ${socials.length} 个`,
      header: HEAD.social,
      rows: socials.map((s) => [s.platform, s.account, s.url ?? ""]),
      widths: [18, 28, 46],
    }),
    SHEET.social
  );

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

// ───────────────────────── 解析导入 ─────────────────────────

type Row = unknown[];

const pad2 = (n: number) => String(n).padStart(2, "0");

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return "";
    return `${v.getFullYear()}-${pad2(v.getMonth() + 1)}-${pad2(v.getDate())}`;
  }
  return String(v).trim();
}

function rowsOf(ws: XLSX.WorkSheet): Row[] {
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: true, blankrows: true }) as unknown as Row[];
}

function rowEmpty(r: Row | undefined): boolean {
  if (!r) return true;
  return r.every((c) => cellText(c) === "");
}

function findSheet(wb: XLSX.WorkBook, keywords: string[]): XLSX.WorkSheet | null {
  // 先精确匹配工作表名，再按包含匹配，避免相近的工作表名互相误匹配
  for (const n of wb.SheetNames) {
    const clean = n.replace(/\s+/g, "");
    if (keywords.some((k) => clean === k)) return wb.Sheets[n];
  }
  for (const n of wb.SheetNames) {
    const clean = n.replace(/\s+/g, "");
    if (keywords.some((k) => clean.includes(k))) return wb.Sheets[n];
  }
  return null;
}

function colIndex(header: Row, names: string[], fallback: number): number {
  const cells = header.map((c) => cellText(c).replace(/\s+/g, ""));
  // 先找完全相等，再找包含，避免「产品名称」被「名称」误匹配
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

function looksLikeHeader(row: Row | undefined, must: string[]): boolean {
  if (!row) return false;
  const cells = row.map((c) => cellText(c).replace(/\s+/g, ""));
  return must.some((m) => cells.some((c) => c === m || c.includes(m)));
}

function matchProduct(ref: string, products: Product[]): Product | undefined {
  const r = ref.trim().toLowerCase();
  if (!r) return undefined;
  const exact = products.find(
    (p) =>
      p.name.toLowerCase() === r ||
      (p.aliases ?? []).some((a) => a.toLowerCase() === r) ||
      (p.models ?? []).some((m) => m.toLowerCase() === r)
  );
  if (exact) return exact;
  return products.find(
    (p) =>
      (p.aliases ?? []).some((a) => a && r.includes(a.toLowerCase())) ||
      (p.models ?? []).some((m) => m && r.includes(m.toLowerCase())) ||
      (p.name && r.includes(p.name.toLowerCase()))
  );
}

export interface ImportSummary {
  sheets: string[];
  brandFields: number;
  contacts: number;
  products: number;
  specs: number;
  customers: number;
  patents: number;
  honors: number;
  social: number;
  warnings: string[];
}

export function applyImport(db: DB, buffer: Buffer): ImportSummary {
  let wb: XLSX.WorkBook;
  try {
    // 不用 cellDates：日期单元格保留为 Excel 序列号，由 normalizeDateValue 统一按日历日换算，避免时区偏移一天
    wb = XLSX.read(buffer, { type: "buffer", cellDates: false });
  } catch {
    throw new Error("无法解析该文件，请确认是 .xlsx / .xls 格式的 Excel 文件");
  }

  const brandWs = findSheet(wb, ["品牌信息", "品牌档案", "基础信息"]);
  const contactWs = findSheet(wb, ["联系方式", "联系电话", "联系"]);
  const prodWs = findSheet(wb, ["产品与服务", "产品服务", "产品及服务"]);
  const specWs = findSheet(wb, ["产品参数", "参数明细", "参数"]);
  const customerWs = findSheet(wb, ["客户案例", "主要客户", "客户"]);
  const patentWs = findSheet(wb, ["知识产权", "专利"]);
  const honorWs = findSheet(wb, ["荣誉资质", "荣誉"]);
  const socialWs = findSheet(wb, ["官方社媒", "社媒", "社交媒体"]);

  if (!brandWs && !contactWs && !prodWs && !specWs && !customerWs && !patentWs && !honorWs && !socialWs) {
    throw new Error("未识别到模板工作表，请先点击「导出模板」，在导出的工作簿里填写后再导入");
  }

  const warnings: string[] = [];
  const sheets: string[] = [];
  let brandFields = 0;
  let contactCount = 0;
  let productCount = 0;
  let specCount = 0;
  let customerCount = 0;
  let patentCount = 0;
  let honorCount = 0;
  let socialCount = 0;

  // ── 1. 品牌信息 ──
  if (brandWs) {
    const rows = rowsOf(brandWs);
    const header = rows[0] ?? [];
    const hasHeader = looksLikeHeader(header, ["字段", "值"]);
    const labelCol = hasHeader ? colIndex(header, ["字段", "字段名", "名称"], 0) : 0;
    const valueCol = hasHeader ? colIndex(header, ["值", "内容", "填写内容"], 1) : 1;
    const next = { ...db.brand };
    const start = hasHeader ? 1 : 0;
    for (let i = start; i < rows.length; i++) {
      const r = rows[i];
      if (rowEmpty(r)) continue;
      const label = cellText(r[labelCol]);
      if (!label) continue;
      if (/^字段$/.test(label)) continue;
      const res = applyBrandField(next, label, r[valueCol]);
      if (!res.matched) {
        warnings.push(`「品牌信息」第 ${i + 1} 行：未识别字段「${label}」，已忽略`);
      } else if (res.movedTo) {
        warnings.push(`「品牌信息」第 ${i + 1} 行：「${label}」已改为独立工作表，请在「${res.movedTo}」工作表填写，本行已忽略`);
      } else {
        brandFields += 1;
      }
    }
    const normalized = normalizeBrand(next);
    const errs = brandErrors(normalized);
    if (errs.length) throw new Error(`「品牌信息」填写有误：${errs.join("；")}`);
    normalized.updatedAt = db.brand.updatedAt;
    db.brand = normalized;
    sheets.push(SHEET.brand);
  }

  // ── 1b. 客户案例 / 知识产权 / 荣誉资质（扩展信息结构化条目） ──
  if (customerWs) {
    const rows = rowsOf(customerWs);
    const header = rows[0] ?? [];
    const hasHeader = looksLikeHeader(header, ["客户名称", "使用产品类型", "客户"]);
    const iCustomer = hasHeader ? colIndex(header, ["客户名称", "客户", "医院名称", "名称"], 0) : 0;
    const iProduct = hasHeader ? colIndex(header, ["使用产品类型", "产品类型", "使用产品", "产品"], 1) : 1;
    const iNote = hasHeader ? colIndex(header, ["备注", "说明"], 2) : 2;
    const out: CustomerCase[] = [];
    for (let i = hasHeader ? 1 : 0; i < rows.length; i++) {
      const r = rows[i];
      if (rowEmpty(r)) continue;
      const customer = cellText(r[iCustomer]);
      const product = cellText(r[iProduct]);
      const note = cellText(r[iNote]);
      if (!customer && !product && !note) continue;
      if (isExampleRow("customers", [customer, product, note])) continue;
      if (!customer) {
        warnings.push(`「客户案例」第 ${i + 1} 行缺少客户名称，已跳过`);
        continue;
      }
      const old = db.brand.customers?.find((c) => c.customer === customer && c.product === product);
      out.push({ id: old?.id ?? `cu_${Date.now().toString(36)}_${out.length + 1}`, customer, product, note });
    }
    db.brand.customers = out;
    customerCount = out.length;
    sheets.push(SHEET.customers);
  }
  if (patentWs) {
    const rows = rowsOf(patentWs);
    const header = rows[0] ?? [];
    const hasHeader = looksLikeHeader(header, ["专利号", "证书号", "知识产权名称", "名称"]);
    const iName = hasHeader ? colIndex(header, ["名称", "专利名称", "知识产权名称"], 0) : 0;
    const iNo = hasHeader ? colIndex(header, ["专利号/证书号", "专利号", "证书号", "编号"], 1) : 1;
    const iType = hasHeader ? colIndex(header, ["类型", "专利类型", "知识产权类型"], 2) : 2;
    const iNote = hasHeader ? colIndex(header, ["备注", "说明"], 3) : 3;
    const out: PatentItem[] = [];
    for (let i = hasHeader ? 1 : 0; i < rows.length; i++) {
      const r = rows[i];
      if (rowEmpty(r)) continue;
      const name = cellText(r[iName]);
      const no = cellText(r[iNo]);
      const type = cellText(r[iType]);
      const note = cellText(r[iNote]);
      if (isExampleRow("patents", [name, no, type, note])) continue;
      if (!name) {
        if (no) warnings.push(`「知识产权」第 ${i + 1} 行缺少名称，已跳过`);
        continue;
      }
      const old = db.brand.patents?.find((p) => p.name === name);
      out.push({
        id: old?.id ?? `pt_${Date.now().toString(36)}_${out.length + 1}`,
        name,
        no,
        type,
        note,
        productIds: old?.productIds,
      });
    }
    db.brand.patents = out;
    patentCount = out.length;
    sheets.push(SHEET.patents);
  }
  if (honorWs) {
    const rows = rowsOf(honorWs);
    const header = rows[0] ?? [];
    const hasHeader = looksLikeHeader(header, ["证书号", "荣誉名称", "有效期至", "发证机关"]);
    const iName = hasHeader ? colIndex(header, ["名称", "荣誉名称"], 0) : 0;
    const iNo = hasHeader ? colIndex(header, ["证书号", "证书编号", "编号"], 1) : 1;
    const iIssuer = hasHeader ? colIndex(header, ["发证机关", "颁发机构", "授予单位"], 2) : 2;
    const iUntil = hasHeader ? colIndex(header, ["有效期至", "有效期", "到期日期"], 3) : 3;
    const iNote = hasHeader ? colIndex(header, ["备注", "说明"], 4) : 4;
    const out: HonorItem[] = [];
    for (let i = hasHeader ? 1 : 0; i < rows.length; i++) {
      const r = rows[i];
      if (rowEmpty(r)) continue;
      const name = cellText(r[iName]);
      const rawNo = cellText(r[iNo]);
      const rawIssuer = cellText(r[iIssuer]);
      const rawUntil = cellText(r[iUntil]);
      const rawNote = cellText(r[iNote]);
      if (isExampleRow("honors", [name, rawNo, rawIssuer, rawUntil, rawNote])) continue;
      if (!name) {
        if (rawNo) warnings.push(`「荣誉资质」第 ${i + 1} 行缺少名称，已跳过`);
        continue;
      }
      const untilRaw = r[iUntil];
      const until = normalizeDateValue(untilRaw);
      if (until === null) {
        warnings.push(`「荣誉资质」第 ${i + 1} 行「${name}」有效期无法识别（${cellText(untilRaw)}），已置为待补录`);
      }
      const old = db.brand.honors?.find((h) => h.name === name);
      out.push({
        id: old?.id ?? `hn_${Date.now().toString(36)}_${out.length + 1}`,
        name,
        no: rawNo,
        issuer: rawIssuer,
        validUntil: until ?? "",
        note: rawNote,
        productIds: old?.productIds,
      });
    }
    db.brand.honors = out;
    honorCount = out.length;
    sheets.push(SHEET.honors);
  }
  if (socialWs) {
    const rows = rowsOf(socialWs);
    const header = rows[0] ?? [];
    const hasHeader = looksLikeHeader(header, ["平台名称", "社媒账号名", "官方社媒", "平台"]);
    const iPlatform = hasHeader ? colIndex(header, ["平台名称", "平台", "社媒平台"], 0) : 0;
    const iAccount = hasHeader ? colIndex(header, ["社媒账号名", "账号名", "账号", "名称"], 1) : 1;
    const iUrl = hasHeader ? colIndex(header, ["主页地址", "主页", "链接", "地址"], 2) : 2;
    const out: SocialAccount[] = [];
    for (let i = hasHeader ? 1 : 0; i < rows.length; i++) {
      const r = rows[i];
      if (rowEmpty(r)) continue;
      const platform = cellText(r[iPlatform]);
      const account = cellText(r[iAccount]);
      const url = cellText(r[iUrl]);
      if (!platform && !account && !url) continue;
      if (isExampleRow("social", [platform, account, url])) continue;
      if (!platform) {
        warnings.push(`「官方社媒」第 ${i + 1} 行缺少平台名称，已跳过`);
        continue;
      }
      if (!account) {
        warnings.push(`「官方社媒」第 ${i + 1} 行「${platform}」缺少社媒账号名，已跳过`);
        continue;
      }
      const old = db.brand.social?.find((s) => s.platform === platform && s.account === account);
      out.push({
        id: old?.id ?? `so_${Date.now().toString(36)}_${out.length + 1}`,
        platform,
        account,
        url,
      });
    }
    db.brand.social = out;
    socialCount = out.length;
    sheets.push(SHEET.social);
  }

  // ── 2. 产品与服务 ──
  let productsTouched = false;
  if (prodWs) {
    const rows = rowsOf(prodWs);
    const header = rows[0] ?? [];
    const hasHeader = looksLikeHeader(header, ["类型", "产品名称", "名称"]);
    const iKind = hasHeader ? colIndex(header, ["类型"], 0) : 0;
    const iName = hasHeader ? colIndex(header, ["名称", "产品名称", "服务名称"], 1) : 1;
    const iModels = hasHeader ? colIndex(header, ["规格型号", "型号/规格", "型号", "规格"], 2) : 2;
    const iSummary = hasHeader ? colIndex(header, ["一句话简介", "简介", "概述"], 3) : 3;
    const iDetails = hasHeader ? colIndex(header, ["详细介绍", "详情", "详细内容"], 4) : 4;
    const iHigh = hasHeader ? colIndex(header, ["核心卖点", "卖点", "亮点"], 5) : 5;
    const iCert = hasHeader ? colIndex(header, ["许可编号", "注册证", "证书编号"], 6) : 6;
    const iStatus = hasHeader ? colIndex(header, ["状态"], 7) : 7;
    const iAlias = hasHeader ? colIndex(header, ["别名", "产品别名", "服务别名"], 8) : 8;

    const out: Product[] = [];
    const usedIds = new Set<string>();
    for (let i = hasHeader ? 1 : 0; i < rows.length; i++) {
      const r = rows[i];
      if (rowEmpty(r)) continue;
      const name = cellText(r[iName]);
      const models = normalizeModels(cellText(r[iModels]));
      if (
        isExampleRow("products", [
          cellText(r[iKind]),
          name,
          cellText(r[iModels]),
          cellText(r[iSummary]),
          cellText(r[iDetails]),
          cellText(r[iHigh]),
          cellText(r[iCert]),
          cellText(r[iStatus]),
          cellText(r[iAlias]),
        ])
      )
        continue;
      if (!name) {
        if (models.length || cellText(r[iSummary])) warnings.push(`「产品与服务」第 ${i + 1} 行缺少名称，已跳过`);
        continue;
      }
      const old = db.products.find(
        (p) =>
          (models.length && (p.models ?? []).some((m) => models.some((x) => x.toLowerCase() === m.toLowerCase()))) ||
          p.name === name
      );
      let id = old?.id;
      if (!id || usedIds.has(id)) {
        id = `p_${Date.now().toString(36)}_${out.length + 1}`;
      }
      usedIds.add(id);
      const certNo = cellText(r[iCert]);
      const highlights = splitList(cellText(r[iHigh]).split(/[;；\n]+/).join(","));
      const aliases = normalizeAliases(cellText(r[iAlias])).filter((a) => a.toLowerCase() !== name.toLowerCase());
      out.push({
        id,
        kind: cellText(r[iKind]).includes("服务") ? "service" : "product",
        name,
        aliases,
        models,
        summary: cellText(r[iSummary]),
        details: cellText(r[iDetails]),
        specs: specWs ? [] : old?.specs ? old.specs.map((s) => ({ ...s })) : [],
        certNo,
        certStatus: isFilled(certNo) ? "confirmed" : "pending",
        status: cellText(r[iStatus]).includes("草稿") || /draft/i.test(cellText(r[iStatus])) ? "draft" : "active",
        highlights,
        images: old?.images ?? [],
        brochures: old?.brochures ?? [],
      });
    }
    if (!out.length) {
      throw new Error("「产品与服务」工作表未解析到任何有效产品：请替换或删除示例行，并填写真实的「名称」");
    }
    db.products = out;
    productCount = out.length;
    productsTouched = true;
    sheets.push(SHEET.products);
  }

  // ── 3. 产品参数 ──
  if (specWs) {
    const rows = rowsOf(specWs);
    const header = rows[0] ?? [];
    const hasHeader = looksLikeHeader(header, ["参数名", "参数值", "产品名称"]);
    const iName = hasHeader ? colIndex(header, ["产品名称", "名称"], 0) : 0;
    const iModel = hasHeader ? colIndex(header, ["产品型号", "型号"], 1) : 1;
    const iKey = hasHeader ? colIndex(header, ["参数名", "参数名称"], 2) : 2;
    const iVal = hasHeader ? colIndex(header, ["参数值", "参数内容", "值"], 3) : 3;

    const grouped = new Map<string, SpecRow[]>();
    for (let i = hasHeader ? 1 : 0; i < rows.length; i++) {
      const r = rows[i];
      if (rowEmpty(r)) continue;
      const pname = cellText(r[iName]);
      const pmodel = cellText(r[iModel]);
      const key = cellText(r[iKey]);
      const value = cellText(r[iVal]);
      if (!pname && !pmodel && !key && !value) continue;
      if (isExampleRow("specs", [pname, pmodel, key, value])) continue;
      if (!key) {
        warnings.push(`「产品参数」第 ${i + 1} 行缺少参数名，已跳过`);
        continue;
      }
      const ref = pmodel || pname;
      let prod = pmodel ? matchProduct(pmodel, db.products) : undefined;
      if (!prod && pname) prod = matchProduct(pname, db.products);
      if (!prod) {
        warnings.push(`「产品参数」第 ${i + 1} 行：找不到产品「${ref || "（未填）"}」，已跳过`);
        continue;
      }
      const arr = grouped.get(prod.id) ?? [];
      arr.push({ key, value });
      grouped.set(prod.id, arr);
    }
    if (productsTouched) {
      // 产品表整体覆盖时，参数以本表为准
      for (const p of db.products) p.specs = grouped.get(p.id) ?? [];
      specCount = Array.from(grouped.values()).reduce((s, a) => s + a.length, 0);
    } else {
      for (const [pid, specs] of grouped) {
        const p = db.products.find((x) => x.id === pid);
        if (p) p.specs = specs;
      }
      specCount = Array.from(grouped.values()).reduce((s, a) => s + a.length, 0);
    }
    sheets.push(SHEET.specs);
  } else if (productsTouched) {
    specCount = db.products.reduce((s, p) => s + p.specs.length, 0);
  }

  // ── 4. 联系方式 ──
  if (contactWs) {
    const rows = rowsOf(contactWs);
    const header = rows[0] ?? [];
    const hasHeader = looksLikeHeader(header, ["名称", "号码/内容", "号码", "备注"]);
    const iLabel = hasHeader ? colIndex(header, ["名称", "联系方式名称", "类型"], 0) : 0;
    const iValue = hasHeader ? colIndex(header, ["号码/内容", "号码", "内容", "值"], 1) : 1;
    const iNote = hasHeader ? colIndex(header, ["备注", "说明"], 2) : 2;

    const out: ContactItem[] = [];
    const usedIds = new Set<string>();
    for (let i = hasHeader ? 1 : 0; i < rows.length; i++) {
      const r = rows[i];
      if (rowEmpty(r)) continue;
      const label = cellText(r[iLabel]);
      const value = cellText(r[iValue]);
      const note = cellText(r[iNote]);
      if (!label && !value) continue;
      if (isExampleRow("contacts", [label, value, note])) continue;
      if (!label) {
        warnings.push(`「联系方式」第 ${i + 1} 行缺少名称，已跳过`);
        continue;
      }
      if (!value) {
        warnings.push(`「联系方式」第 ${i + 1} 行「${label}」未填写号码/内容，已跳过`);
        continue;
      }
      const old = db.contacts.find((c) => c.label === label);
      let id = old?.id;
      if (!id || usedIds.has(id)) id = `c_${Date.now().toString(36)}_${out.length + 1}`;
      usedIds.add(id);
      out.push({ id, label, value, note });
    }
    if (!out.length) warnings.push("「联系方式」未填写任何有效行，线上联系方式已清空");
    db.contacts = out;
    contactCount = out.length;
    sheets.push(SHEET.contacts);
  }

  db.brand.updatedAt = new Date().toISOString();

  return {
    sheets,
    brandFields,
    contacts: contactCount,
    products: prodWs ? productCount : db.products.length,
    specs: specCount,
    customers: customerCount,
    patents: patentCount,
    honors: honorCount,
    social: socialCount,
    warnings,
  };
}
