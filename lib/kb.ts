import type {
  Brand,
  BrandAsset,
  ContactItem,
  CustomerCase,
  DB,
  HonorItem,
  MediaKind,
  PatentItem,
  Product,
  ProductAsset,
  SocialAccount,
  SpecRow,
} from "./types";

// ───────────────────────── 字段定义（表单 / 模板 / 导入共用） ─────────────────────────

export type BrandKey =
  | "name"
  | "shortName"
  | "enName"
  | "aliases"
  | "site"
  | "founded"
  | "industry"
  | "region"
  | "intro"
  | "description"
  | "creditCode"
  | "legalRep"
  | "regCapital"
  | "companyType"
  | "regAddress"
  | "mailAddress"
  | "postalCode"
  | "bizScope"
  | "customers"
  | "patents"
  | "honors"
  | "employees"
  | "stockCode"
  | "social"
  | "keywords";

export interface BrandFieldDef {
  key: BrandKey;
  label: string;
  required: boolean;
  hint: string;
  kind?: "text" | "long" | "list";
  /** 扩展信息里的结构化条目已独立成表，不放在「品牌信息」工作表里 */
  sheet?: "customers" | "patents" | "honors" | "social";
}

/** 模板「品牌信息」表的字段顺序与中文名，导入时按中文名匹配 */
export const BRAND_FIELDS: BrandFieldDef[] = [
  { key: "name", label: "公司全称", required: true, hint: "工商登记全称", kind: "text" },
  { key: "shortName", label: "品牌简称", required: true, hint: "对外的品牌名", kind: "text" },
  { key: "enName", label: "英文名称", required: false, hint: "英文公司名或英文品牌名", kind: "text" },
  { key: "aliases", label: "品牌别名", required: false, hint: "AI 或用户可能使用的叫法，多个用逗号分隔", kind: "list" },
  { key: "site", label: "官网", required: true, hint: "官网域名或完整 URL", kind: "text" },
  { key: "founded", label: "成立时间", required: true, hint: "YYYY 或 YYYY-MM，如 2015 或 2015-09", kind: "text" },
  { key: "industry", label: "所属行业", required: true, hint: "如 医疗器械 · 医用温控与气道清理", kind: "text" },
  { key: "region", label: "所在地区", required: true, hint: "省 · 市，如 广东 · 深圳", kind: "text" },
  { key: "intro", label: "一句话介绍", required: true, hint: "60 字以内，说清「做什么、给谁用」", kind: "long" },
  { key: "description", label: "品牌详细介绍", required: false, hint: "完整品牌故事、主营业务、发展历程等", kind: "long" },
  { key: "creditCode", label: "统一社会信用代码", required: false, hint: "18 位，营业执照上的代码", kind: "text" },
  { key: "legalRep", label: "法定代表人", required: false, hint: "工商登记法定代表人姓名", kind: "text" },
  { key: "regCapital", label: "注册资本", required: false, hint: "如 1000 万元人民币", kind: "text" },
  { key: "companyType", label: "企业类型", required: false, hint: "如 有限责任公司（自然人投资或控股）", kind: "text" },
  { key: "regAddress", label: "注册地址", required: true, hint: "营业执照上的住所，写到门牌号", kind: "long" },
  { key: "mailAddress", label: "通讯地址", required: true, hint: "实际办公 / 收件地址", kind: "long" },
  { key: "postalCode", label: "邮政编码", required: false, hint: "6 位邮编", kind: "text" },
  { key: "bizScope", label: "经营范围", required: false, hint: "营业执照经营范围原文或摘要", kind: "long" },
  { key: "customers", label: "主要客户/案例", required: false, hint: "客户名称 + 使用的产品类型，在「客户案例」工作表填写", kind: "long", sheet: "customers" },
  { key: "patents", label: "专利/知识产权", required: false, hint: "名称 + 专利号/证书号，在「知识产权」工作表填写", kind: "long", sheet: "patents" },
  { key: "honors", label: "荣誉资质", required: false, hint: "名称 + 证书号 + 有效期等，在「荣誉资质」工作表填写", kind: "long", sheet: "honors" },
  { key: "employees", label: "员工规模", required: false, hint: "如 50-100 人", kind: "text" },
  { key: "stockCode", label: "上市/融资", required: false, hint: "股票代码或融资阶段，未上市可留空", kind: "text" },
  { key: "social", label: "官方社媒", required: false, hint: "平台名称 + 社媒账号名 + 主页地址，在「官方社媒」工作表填写", kind: "long", sheet: "social" },
  { key: "keywords", label: "核心关键词", required: false, hint: "希望被 AI 关联的品类词、技术词，多个用逗号分隔", kind: "list" },
];

const BRAND_FIELD_MAP = new Map(BRAND_FIELDS.map((f) => [f.label, f]));

export const FACT_GROUPS = ["基础信息", "工商与地址", "联系方式", "产品与服务", "扩展信息"] as const;
export type FactGroup = (typeof FACT_GROUPS)[number];

export interface FactRow {
  key: string;
  value: string;
  status: "confirmed" | "pending";
  src: string;
  checkQid?: string;
  note?: string;
  group: FactGroup;
  required: boolean;
  /** 编辑态里对应表单项的 DOM id，事实校验表点击后滚动定位并高亮 */
  anchor?: string;
}

/** 官方社媒：平台名称下拉选项 */
export const SOCIAL_PLATFORMS = [
  "微信公众号",
  "微信视频号",
  "抖音",
  "小红书",
  "微博",
  "哔哩哔哩",
  "知乎",
  "快手",
  "百家号",
  "头条号",
  "企鹅号",
  "搜狐号",
  "网易号",
  "其他",
];

const EMPTY_MARKS = new Set(["", "待补录", "待补充", "待填写", "待填", "—", "-", "无", "暂无"]);

export function isFilled(v?: string | null): boolean {
  return !!v && !EMPTY_MARKS.has(v.trim());
}

export function splitList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x ?? "").trim()).filter(Boolean);
  return String(v ?? "")
    .split(/[,，;；\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function dedupe(arr: string[]): string[] {
  return Array.from(new Set(arr));
}

// ───────────────────────── 日期 / 有效期 ─────────────────────────

const pad2 = (n: number) => String(n).padStart(2, "0");

/** 把各种输入归一成 YYYY-MM-DD / "长期" / ""；无法识别返回 null */
export function normalizeDateValue(v: unknown): string | null {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    return `${v.getFullYear()}-${pad2(v.getMonth() + 1)}-${pad2(v.getDate())}`;
  }
  if (typeof v === "number" && Number.isFinite(v)) {
    // Excel 序列日期（1900 日期系统）
    if (v < 1 || v > 2958465) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  }
  const s = String(v).trim();
  if (!s) return "";
  if (/^(长期|长期有效|永久|永久有效|长期有效)$/.test(s)) return "长期";
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(s) || /^\d{4}\/\d{1,2}\/\d{1,2}$/.test(s) || /^\d{4}\.\d{1,2}\.\d{1,2}$/.test(s)) {
    const [y, m, d] = s.split(/[-/.]/).map(Number);
    return validYmd(y, m, d);
  }
  if (/^\d{4}年\d{1,2}月\d{1,2}日?$/.test(s)) {
    const m = s.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日?$/)!;
    return validYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  }
  if (/^\d{8}$/.test(s)) {
    return validYmd(Number(s.slice(0, 4)), Number(s.slice(4, 6)), Number(s.slice(6, 8)));
  }
  return null;
}

function validYmd(y: number, m: number, d: number): string | null {
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

export type CertStateCode = "long" | "valid" | "expiring" | "expired" | "pending";

export interface CertStateInfo {
  code: CertStateCode;
  label: string;
  tone: "green" | "blue" | "amber" | "red" | "gray";
  days?: number;
}

/** 资质有效期状态：长期 / 有效 / 即将到期（≤90 天）/ 已过期 / 待补录 */
export function certState(c: { validUntil?: string }, now = new Date()): CertStateInfo {
  const v = (c.validUntil ?? "").trim();
  if (!v) return { code: "pending", label: "有效期待补录", tone: "gray" };
  if (v === "长期") return { code: "long", label: "长期有效", tone: "green" };
  const d = normalizeDateValue(v);
  if (!d || d === "长期" || d === "") return { code: "pending", label: "有效期待补录", tone: "gray" };
  const [y, m, day] = d.split("-").map(Number);
  const end = new Date(y, m - 1, day, 23, 59, 59);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.ceil((end.getTime() - today.getTime()) / 86400000);
  if (days < 0) return { code: "expired", label: "已过期", tone: "red", days };
  if (days <= 90) return { code: "expiring", label: `${days} 天后到期`, tone: "amber", days };
  return { code: "valid", label: "有效", tone: "green", days };
}

// ───────────────────────── 归一化 / 校验（保存与导入共用） ─────────────────────────

const str = (v: unknown) => (typeof v === "string" ? v.trim() : v === null || v === undefined ? "" : String(v).trim());

export function normalizeSite(v: unknown): string {
  let s = str(v);
  s = s.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  s = s.replace(/\/.*$/, ""); // 去路径
  return s;
}

export function normalizeCustomerCases(list: unknown): CustomerCase[] {
  // 兼容旧版纯文本：按行拆成条目
  const arr: unknown[] = Array.isArray(list)
    ? list
    : typeof list === "string"
      ? list.split(/\r?\n|[,，;；]/).map((x) => x.trim()).filter(Boolean)
      : [];
  const out: CustomerCase[] = [];
  for (const raw of arr) {
    if (typeof raw === "string") {
      const customer = raw.trim();
      if (!customer) continue;
      out.push({ id: newId("cu"), customer, product: "", note: "" });
      continue;
    }
    const r = (raw ?? {}) as Partial<CustomerCase>;
    const customer = str(r.customer);
    const product = str(r.product);
    const note = str(r.note);
    if (!customer && !product && !note) continue;
    out.push({ id: str(r.id) || newId("cu"), customer, product, note });
  }
  return out;
}

export function normalizePatents(list: unknown): PatentItem[] {
  const arr: unknown[] = Array.isArray(list)
    ? list
    : typeof list === "string"
      ? list.split(/\r?\n|[,，;；]/).map((x) => x.trim()).filter(Boolean)
      : [];
  const out: PatentItem[] = [];
  for (const raw of arr) {
    if (typeof raw === "string") {
      const name = raw.trim();
      if (!name) continue;
      out.push({ id: newId("pt"), name, no: "", type: "", note: "" });
      continue;
    }
    const r = (raw ?? {}) as Partial<PatentItem>;
    const name = str(r.name);
    if (!name) continue;
    out.push({
      id: str(r.id) || newId("pt"),
      name,
      no: str(r.no),
      type: str(r.type),
      note: str(r.note),
      productIds: Array.isArray(r.productIds) ? normalizeIdList(r.productIds) : undefined,
    });
  }
  return out;
}

export function normalizeHonors(list: unknown): HonorItem[] {
  const arr: unknown[] = Array.isArray(list)
    ? list
    : typeof list === "string"
      ? list.split(/\r?\n|[,，;；]/).map((x) => x.trim()).filter(Boolean)
      : [];
  const out: HonorItem[] = [];
  for (const raw of arr) {
    if (typeof raw === "string") {
      const name = raw.trim();
      if (!name) continue;
      out.push({ id: newId("hn"), name, no: "", issuer: "", validUntil: "", note: "" });
      continue;
    }
    const r = (raw ?? {}) as Partial<HonorItem> & { validUntil?: unknown };
    const name = str(r.name);
    if (!name) continue;
    const vu = normalizeDateValue(r.validUntil);
    if (vu === null) throw new Error(`荣誉「${name}」的有效期格式无法识别：${String(r.validUntil)}`);
    out.push({
      id: str(r.id) || newId("hn"),
      name,
      no: str(r.no),
      issuer: str(r.issuer),
      validUntil: vu,
      note: str(r.note),
      productIds: Array.isArray(r.productIds) ? normalizeIdList(r.productIds) : undefined,
    });
  }
  return out;
}

export function normalizeSocial(list: unknown): SocialAccount[] {
  // 兼容旧版字符串数组：按「平台：账号（主页）」的形式解析
  let arr: unknown[];
  if (Array.isArray(list)) arr = list;
  else if (typeof list === "string") arr = list.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  else arr = [];
  const out: SocialAccount[] = [];
  for (const raw of arr) {
    if (typeof raw === "string") {
      const s = raw.trim();
      if (!s) continue;
      let platform = "";
      let account = s;
      let url = "";
      const m = s.match(/^([^：:]{1,16})[：:]\s*(.+)$/);
      if (m) {
        platform = m[1].trim();
        account = m[2].trim();
      }
      const um = account.match(/(https?:\/\/[^\s)）]+)/i);
      if (um) {
        url = um[1];
        account = account.replace(um[0], "").replace(/[（(]\s*[)）]/g, "").trim();
      }
      out.push({ id: newId("so"), platform, account, url });
      continue;
    }
    const r = (raw ?? {}) as Partial<SocialAccount>;
    const platform = str(r.platform);
    const account = str(r.account);
    const url = str(r.url);
    if (!platform && !account && !url) continue;
    out.push({ id: str(r.id) || newId("so"), platform, account, url });
  }
  return out;
}

/** 品牌 logo 归一化：仅接受 data:image 图片或 http(s) / 站内路径，超长数据丢弃 */
function normalizeLogo(v: unknown): string {
  const s = String(v ?? "").trim();
  if (!s) return "";
  if (s.startsWith("data:image/")) return s.length <= 600_000 ? s : "";
  if (/^https?:\/\//i.test(s) || s.startsWith("/")) return s.slice(0, 500);
  return "";
}

/** 品牌媒体资产归一化：过滤非法项，规范 kind / category / url */
export function normalizeBrandAssets(list: unknown): BrandAsset[] {
  if (!Array.isArray(list)) return [];
  const out: BrandAsset[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Partial<BrandAsset>;
    const name = String(r.name ?? "").trim();
    const url = String(r.url ?? "").trim();
    if (!name || !url) continue;
    // 仅接受站内 /api/files/ 与 http(s) 外链，避免注入任意协议
    if (!url.startsWith("/api/files/") && !/^https?:\/\//i.test(url)) continue;
    const kind: MediaKind = r.kind === "video" || r.kind === "brochure" ? r.kind : "image";
    const id = String(r.id ?? "").trim() || `as_${Math.random().toString(36).slice(2, 10)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: name.slice(0, 300),
      url: url.slice(0, 1000),
      size: Number.isFinite(r.size) && (r.size ?? 0) >= 0 ? Number(r.size) : 0,
      mime: r.mime ? String(r.mime).slice(0, 120) : undefined,
      kind,
      category: String(r.category ?? "").trim().slice(0, 80),
      uploadedAt: String(r.uploadedAt ?? "").trim() || new Date().toISOString(),
    });
  }
  return out;
}

export function normalizeBrand(
  input: Partial<Brand> & {
    aliases?: string[] | string;
    social?: SocialAccount[] | string[] | string;
    keywords?: string[] | string;
    customers?: CustomerCase[] | string;
    patents?: PatentItem[] | string;
    honors?: HonorItem[] | string;
  }
): Brand {
  const b: Brand = {
    logo: normalizeLogo(input.logo),
    assets: normalizeBrandAssets(input.assets),
    name: str(input.name),
    shortName: str(input.shortName),
    enName: str(input.enName),
    aliases: dedupe(splitList(input.aliases ?? [])),
    site: normalizeSite(input.site),
    industry: str(input.industry),
    region: str(input.region),
    founded: str(input.founded),
    intro: str(input.intro),
    description: str(input.description),
    creditCode: str(input.creditCode),
    legalRep: str(input.legalRep),
    regCapital: str(input.regCapital),
    companyType: str(input.companyType),
    regAddress: str(input.regAddress),
    mailAddress: str(input.mailAddress),
    postalCode: str(input.postalCode),
    bizScope: str(input.bizScope),
    employees: str(input.employees),
    stockCode: str(input.stockCode),
    customers: normalizeCustomerCases(input.customers),
    patents: normalizePatents(input.patents),
    honors: normalizeHonors(input.honors),
    social: normalizeSocial(input.social ?? []),
    keywords: dedupe(splitList(input.keywords ?? [])),
    updatedAt: input.updatedAt,
  };
  // 品牌简称默认进入别名，避免删了别名后识别不到品牌名本身
  if (b.shortName && !b.aliases.some((a) => a.toLowerCase() === b.shortName.toLowerCase())) b.aliases.unshift(b.shortName);
  return b;
}

export function brandErrors(b: Brand): string[] {
  const errs: string[] = [];
  if (!isFilled(b.name)) errs.push("公司全称不能为空");
  if (!isFilled(b.shortName)) errs.push("品牌简称不能为空");
  if (!isFilled(b.site)) errs.push("官网不能为空");
  if (b.founded && !/^\d{4}(-\d{1,2})?$/.test(b.founded)) errs.push("成立时间格式应为 YYYY 或 YYYY-MM");
  if (b.postalCode && !/^\d{6}$/.test(b.postalCode)) errs.push("邮政编码应为 6 位数字");
  if (b.creditCode && !/^[0-9A-Z]{18}$/i.test(b.creditCode)) errs.push("统一社会信用代码应为 18 位字母数字");
  return errs;
}

let seq = 0;
function newId(prefix: string): string {
  seq += 1;
  return `${prefix}_${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export function normalizeContacts(list: unknown): ContactItem[] {
  if (!Array.isArray(list)) return [];
  const out: ContactItem[] = [];
  for (const raw of list) {
    const r = (raw ?? {}) as Partial<ContactItem>;
    const label = str(r.label);
    const value = str(r.value);
    if (!label && !value) continue;
    out.push({
      id: str(r.id) || newId("c"),
      label: label || "联系方式",
      value,
      note: str(r.note),
    });
  }
  return out;
}

/** 规格型号归一化：支持数组或「FNR-A、FNR-B」文本，去空去重 */
export function normalizeModels(input: unknown): string[] {
  let parts: unknown[];
  if (Array.isArray(input)) parts = input;
  else if (typeof input === "string") parts = input.split(/[,，;；、\n]+/);
  else parts = [];
  const out: string[] = [];
  for (const raw of parts) {
    const m = str(raw);
    if (!m) continue;
    if (!out.some((x) => x.toLowerCase() === m.toLowerCase())) out.push(m);
  }
  return out;
}

/** 产品/服务别名归一化：多个用逗号（或分号、顿号、换行）分隔，去空去重 */
export function normalizeAliases(input: unknown): string[] {
  return normalizeModels(input);
}

function normalizeIdList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    const id = str(x);
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** 产品 / 服务用于匹配知识产权与荣誉的关键词（名称、去掉「医用」的简称、别名、规格型号） */
function productMatchKeywords(p: Product): string[] {
  const short = p.name.replace(/^医用/, "").trim();
  const list = [p.name, short, ...(p.aliases ?? []), ...(p.models ?? [])]
    .map((x) => (x ?? "").trim())
    .filter((x) => x.length >= 2);
  return Array.from(new Set(list));
}

/** 按文本自动匹配相关产品 / 服务：知识产权或荣誉的名称、类型、备注中出现产品名称/别名/型号 */
export function autoProductIdsFor(text: string, products: Product[]): string[] {
  const hay = (text ?? "").toLowerCase();
  if (!hay.trim()) return [];
  return products
    .filter((p) => productMatchKeywords(p).some((k) => hay.includes(k.toLowerCase())))
    .map((p) => p.id);
}

/** 知识产权实际关联的产品 / 服务 id：显式关联优先，未设置时自动匹配 */
export function patentProductIds(p: PatentItem, products: Product[]): string[] {
  if (Array.isArray(p.productIds)) {
    return p.productIds.filter((id) => products.some((x) => x.id === id));
  }
  return autoProductIdsFor([p.name, p.no, p.type ?? "", p.note ?? ""].join(" "), products);
}

/** 荣誉资质实际关联的产品 / 服务 id：显式关联优先，未设置时自动匹配 */
export function honorProductIds(h: HonorItem, products: Product[]): string[] {
  if (Array.isArray(h.productIds)) {
    return h.productIds.filter((id) => products.some((x) => x.id === id));
  }
  return autoProductIdsFor([h.name, h.no, h.issuer ?? "", h.note ?? ""].join(" "), products);
}

/** 某产品 / 服务关联的知识产权与荣誉资质 */
export function linkedForProduct(
  product: Product,
  brand: Brand,
  products: Product[]
): { patents: PatentItem[]; honors: HonorItem[] } {
  return {
    patents: (brand.patents ?? []).filter((p) => isFilled(p.name) && patentProductIds(p, products).includes(product.id)),
    honors: (brand.honors ?? []).filter((h) => isFilled(h.name) && honorProductIds(h, products).includes(product.id)),
  };
}

export function normalizeSpecs(list: unknown): SpecRow[] {
  if (!Array.isArray(list)) return [];
  const out: SpecRow[] = [];
  for (const raw of list) {
    const r = (raw ?? {}) as Partial<SpecRow>;
    const key = str(r.key);
    const value = str(r.value);
    if (!key && !value) continue;
    if (!key) continue;
    out.push({ key, value });
  }
  return out;
}

export function normalizeAssets(list: unknown): ProductAsset[] {
  if (!Array.isArray(list)) return [];
  const out: ProductAsset[] = [];
  for (const raw of list) {
    const r = (raw ?? {}) as Partial<ProductAsset>;
    const url = str(r.url);
    if (!url) continue;
    out.push({
      id: str(r.id) || newId("as"),
      name: str(r.name) || url.split("/").pop() || "附件",
      url,
      size: Number(r.size ?? 0) || 0,
      mime: str(r.mime) || undefined,
      uploadedAt: str(r.uploadedAt) || new Date().toISOString(),
    });
  }
  return out;
}

export function normalizeProducts(list: unknown): Product[] {
  if (!Array.isArray(list)) return [];
  const out: Product[] = [];
  for (const raw of list) {
    const r = (raw ?? {}) as Partial<Product> & { model?: unknown; models?: unknown };
    const name = str(r.name);
    if (!name) continue;
    const certNo = str(r.certNo);
    // 兼容旧字段 model（单个字符串）
    const models = normalizeModels(r.models !== undefined ? r.models : r.model);
    // 别名不重复记录名称本身
    const aliases = normalizeAliases((r as { aliases?: unknown }).aliases).filter(
      (a) => a.toLowerCase() !== name.toLowerCase()
    );
    out.push({
      id: str(r.id) || newId("p"),
      kind: r.kind === "service" ? "service" : "product",
      name,
      aliases,
      models,
      summary: str(r.summary),
      details: str(r.details),
      specs: normalizeSpecs(r.specs),
      certNo,
      certStatus: isFilled(certNo) ? "confirmed" : "pending",
      status: r.status === "draft" ? "draft" : "active",
      highlights: splitList(r.highlights ?? []),
      images: normalizeAssets(r.images),
      brochures: normalizeAssets(r.brochures),
    });
  }
  return out;
}

// ───────────────────────── 由结构化字段派生「事实校验表」 ─────────────────────────

export function deriveFacts(db: DB): FactRow[] {
  const out: FactRow[] = [];
  const b = db.brand;

  const push = (
    group: FactGroup,
    key: string,
    value: string,
    opts: { required?: boolean; checkQid?: string; note?: string; confirmed?: boolean; anchor?: string } = {}
  ) => {
    const v = (value ?? "").trim();
    const confirmed = opts.confirmed ?? isFilled(v);
    out.push({
      key,
      value: v,
      status: confirmed ? "confirmed" : "pending",
      src: "品牌知识库",
      checkQid: opts.checkQid,
      note: opts.note,
      group,
      required: opts.required ?? false,
      anchor: opts.anchor,
    });
  };

  // ── 基础信息 ──
  push("基础信息", "公司全称", b.name, { required: true, checkQid: "B1", anchor: "fact-name" });
  push("基础信息", "品牌简称", b.shortName, { required: true, anchor: "fact-shortName" });
  push("基础信息", "英文名称", b.enName ?? "", { anchor: "fact-enName" });
  push("基础信息", "品牌别名", (b.aliases ?? []).join(" / "), { anchor: "fact-aliases" });
  push("基础信息", "官网", b.site, { required: true, checkQid: "B3", note: "注意近似域名干扰", anchor: "fact-site" });
  push("基础信息", "成立时间", b.founded, { required: true, checkQid: "B4", anchor: "fact-founded" });
  push("基础信息", "所属行业", b.industry, { required: true, anchor: "fact-industry" });
  push("基础信息", "所在地区", b.region, { required: true, anchor: "fact-region" });
  push("基础信息", "一句话介绍", b.intro, { required: true, anchor: "fact-intro" });
  push("基础信息", "品牌详细介绍", b.description ?? "", { anchor: "fact-description" });

  // ── 工商与地址 ──
  push("工商与地址", "统一社会信用代码", b.creditCode ?? "", { anchor: "fact-creditCode" });
  push("工商与地址", "法定代表人", b.legalRep ?? "", { anchor: "fact-legalRep" });
  push("工商与地址", "注册资本", b.regCapital ?? "", { anchor: "fact-regCapital" });
  push("工商与地址", "企业类型", b.companyType ?? "", { anchor: "fact-companyType" });
  push("工商与地址", "注册地址", b.regAddress || b.region, { required: true, checkQid: "B4", anchor: "fact-regAddress" });
  push("工商与地址", "通讯地址", b.mailAddress ?? "", { required: true, anchor: "fact-mailAddress" });
  push("工商与地址", "邮政编码", b.postalCode ?? "", { anchor: "fact-postalCode" });
  push("工商与地址", "经营范围", b.bizScope ?? "", { anchor: "fact-bizScope" });

  // ── 联系方式 ──
  const contacts = (db.contacts ?? []).filter((c) => isFilled(c.label) || isFilled(c.value));
  if (!contacts.length) {
    push("联系方式", "联系方式", "", { required: true, note: "至少填写一条联系方式（如销售电话、售后电话）", anchor: "fact-contacts" });
  } else {
    contacts.forEach((c) => {
      const q = /售后|客服/.test(c.label) ? "B7" : /销售|商务|合作/.test(c.label) ? "B7" : undefined;
      push("联系方式", c.label || "联系方式", c.value, {
        required: true,
        checkQid: q,
        note: isFilled(c.value) ? c.note || undefined : "号码/内容待填写",
        anchor: `fact-contact-${c.id}`,
      });
    });
  }

  // ── 产品与服务 ──
  const prods = (db.products ?? []).filter((p) => isFilled(p.name));
  if (!prods.length) {
    push("产品与服务", "产品与服务", "", { required: true, note: "至少录入一个产品/服务", anchor: "fact-products" });
  } else {
    push("产品与服务", "核心产品/服务", prods.map((p) => p.name).join(" / "), {
      required: true,
      checkQid: "B5",
      anchor: "fact-products",
    });
    prods.forEach((p) => {
      const anchor = `fact-product-${p.id}`;
      const models = p.models ?? [];
      const aliasText = (p.aliases ?? []).join("、");
      if (aliasText) {
        push("产品与服务", `${p.name} · 别名`, aliasText, { anchor });
      }
      if (p.kind === "service") {
        push("产品与服务", `服务 · ${p.name}`, p.summary || "", {
          required: true,
          note: isFilled(p.summary) ? undefined : "服务详情待填写",
          anchor,
        });
        return;
      }
      const temp = p.specs.find((s) => /控温精度/.test(s.key));
      if (temp) {
        push("产品与服务", `${p.name} · 控温精度`, temp.value, {
          required: true,
          checkQid: "B2",
          note: "存在 0.2/0.3 版本混答风险",
          anchor,
        });
      }
      const modelText = models.join("、");
      if (/排痰/.test(p.name)) {
        push("产品与服务", `${p.name} · 型号`, modelText, {
          required: true,
          checkQid: "B5",
          note: isFilled(modelText) ? undefined : "型号待填写",
          anchor,
        });
      } else if (!temp) {
        push("产品与服务", `${p.name} · 规格型号`, modelText, {
          required: true,
          note: isFilled(modelText) ? undefined : "规格型号待填写",
          anchor,
        });
      }
    });
  }

  // ── 扩展信息 ──
  const cases = (b.customers ?? []).filter((c) => isFilled(c.customer) || isFilled(c.product));
  const patents = (b.patents ?? []).filter((p) => isFilled(p.name) || isFilled(p.no));
  const honors = (b.honors ?? []).filter((h) => isFilled(h.name));
  const socials = (b.social ?? []).filter((s) => isFilled(s.platform) || isFilled(s.account) || isFilled(s.url));
  push(
    "扩展信息",
    "主要客户/案例",
    cases
      .map((c) => `${c.customer || "未填客户"}${c.product ? `（${c.product}）` : ""}`)
      .join(" / "),
    { note: "影响可信度判定", anchor: "fact-customers" }
  );
  push(
    "扩展信息",
    "专利/知识产权",
    patents
      .map((p) => `${p.name || "未填名称"}${p.no ? `（${p.no}）` : ""}`)
      .join(" / "),
    { anchor: "fact-patents" }
  );
  push(
    "扩展信息",
    "荣誉资质",
    honors
      .map((h) => `${h.name}${h.no ? `（证书号 ${h.no}）` : ""}${h.validUntil ? `（有效期 ${h.validUntil === "长期" ? "长期" : h.validUntil}）` : ""}`)
      .join(" / "),
    { anchor: "fact-honors" }
  );
  push("扩展信息", "员工规模", b.employees ?? "", { anchor: "fact-employees" });
  push("扩展信息", "上市/融资", b.stockCode ?? "", { anchor: "fact-stockCode" });
  push(
    "扩展信息",
    "官方社媒",
    socials
      .map((s) => `${s.platform ? `${s.platform}：` : ""}${s.account || "账号待填写"}${s.url ? `（${s.url}）` : ""}`)
      .join(" / "),
    { anchor: "fact-social" }
  );
  push("扩展信息", "核心关键词", (b.keywords ?? []).join(" / "), { anchor: "fact-keywords" });

  return out;
}

/** 品牌档案 → 分栏目校验（每个栏目独立编辑保存时用） */
export function brandSectionErrors(section: "basic" | "biz" | "extended", b: Brand): string[] {
  const errs: string[] = [];
  if (section === "basic") {
    if (!isFilled(b.name)) errs.push("公司全称不能为空");
    if (!isFilled(b.shortName)) errs.push("品牌简称不能为空");
    if (!isFilled(b.site)) errs.push("官网不能为空");
    if (b.founded && !/^\d{4}(-\d{1,2})?$/.test(b.founded)) errs.push("成立时间格式应为 YYYY 或 YYYY-MM");
    if (!isFilled(b.industry)) errs.push("所属行业不能为空");
    if (!isFilled(b.region)) errs.push("所在地区不能为空");
    if (!isFilled(b.intro)) errs.push("一句话介绍不能为空");
  }
  if (section === "biz") {
    if (!isFilled(b.regAddress)) errs.push("注册地址不能为空");
    if (!isFilled(b.mailAddress)) errs.push("通讯地址不能为空");
    if (b.postalCode && !/^\d{6}$/.test(b.postalCode)) errs.push("邮政编码应为 6 位数字");
    if (b.creditCode && !/^[0-9A-Z]{18}$/i.test(b.creditCode)) errs.push("统一社会信用代码应为 18 位字母数字");
  }
  return errs;
}

export interface KbGroupStat {
  name: FactGroup;
  done: number;
  total: number;
}

/** 知识完整度只统计「必填」事实，避免可选项拉低分数 */
export function kbStats(facts: FactRow[]): { done: number; total: number; pct: number; groups: KbGroupStat[] } {
  const groups: KbGroupStat[] = FACT_GROUPS.map((name) => {
    const list = facts.filter((f) => f.group === name && f.required);
    return { name, done: list.filter((f) => f.status === "confirmed").length, total: list.length };
  });
  const total = groups.reduce((s, g) => s + g.total, 0);
  const done = groups.reduce((s, g) => s + g.done, 0);
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0, groups };
}

/** 把品牌字段序列化为模板里的一行文本 */
export function brandFieldText(b: Brand, key: BrandKey): string {
  const v = (b as unknown as Record<string, unknown>)[key];
  if (key === "customers") {
    return (b.customers ?? []).map((c) => [c.customer, c.product, c.note].filter(Boolean).join(" / ")).join("\n");
  }
  if (key === "patents") {
    return (b.patents ?? []).map((p) => [p.name, p.no, p.type].filter(Boolean).join(" / ")).join("\n");
  }
  if (key === "honors") {
    return (b.honors ?? []).map((h) => [h.name, h.no, h.validUntil].filter(Boolean).join(" / ")).join("\n");
  }
  if (key === "social") {
    return (b.social ?? [])
      .map((s) => [s.platform, s.account, s.url].filter(Boolean).join(" / "))
      .join("\n");
  }
  if (Array.isArray(v)) return v.join(", ");
  return v === undefined || v === null ? "" : String(v);
}

/** 解析模板「品牌信息」表的字段值 → 写回 brand 对象 */
export function applyBrandField(
  brand: Brand,
  label: string,
  value: unknown
): { matched: boolean; label: string; movedTo?: string } {
  const def = BRAND_FIELD_MAP.get(label.trim());
  if (!def) return { matched: false, label };
  // 客户案例 / 知识产权 / 荣誉资质 / 官方社媒已改为独立工作表，旧模板里的文本行不再写入
  if (def.sheet) {
    const moved =
      def.sheet === "customers"
        ? "客户案例"
        : def.sheet === "patents"
          ? "知识产权"
          : def.sheet === "social"
            ? "官方社媒"
            : "荣誉资质";
    return { matched: true, label: def.label, movedTo: moved };
  }
  if (def.kind === "list") {
    (brand as unknown as Record<string, unknown>)[def.key] = splitList(value instanceof Date ? "" : String(value ?? ""));
    return { matched: true, label: def.label };
  }
  let text: string;
  if (value instanceof Date) {
    text = def.key === "founded" ? `${value.getFullYear()}-${pad2(value.getMonth() + 1)}` : `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
  } else if (def.key === "founded" && typeof value === "number" && value > 20000 && value < 80000) {
    // 成立时间被 Excel 识别成日期单元格：按序列号还原为 YYYY-MM
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    text = `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}`;
  } else {
    text = str(value);
  }
  if (def.key === "site") text = normalizeSite(text);
  (brand as unknown as Record<string, unknown>)[def.key] = text;
  return { matched: true, label: def.label };
}

/** 生成一个空白产品 / 服务草稿 */
export function blankProduct(kind: "product" | "service" = "product"): Product {
  return {
    id: newId("p"),
    kind,
    name: "",
    aliases: [],
    models: [],
    summary: "",
    details: "",
    specs: [],
    certNo: "",
    certStatus: "pending",
    status: "active",
    highlights: [],
    images: [],
    brochures: [],
  };
}

export function newContact(): ContactItem {
  return { id: newId("c"), label: "", value: "", note: "" };
}

export function newSocialAccount(): SocialAccount {
  return { id: newId("so"), platform: "", account: "", url: "" };
}

export function newCustomerCase(): CustomerCase {
  return { id: newId("cu"), customer: "", product: "", note: "" };
}

export function newPatent(): PatentItem {
  return { id: newId("pt"), name: "", no: "", type: "", note: "" };
}

export function newHonor(): HonorItem {
  return { id: newId("hn"), name: "", no: "", issuer: "", validUntil: "", note: "" };
}
