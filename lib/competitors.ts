import type { CompetitorSeed } from "./types";

/** 常见地域 / 企业后缀 / 行业通用词：用于从竞品名称自动推导 AI 回答中可能出现的简称 */
const REGION_PREFIX =
  /^(?:中国)?(?:北京|上海|天津|重庆|安徽|江苏|浙江|广东|深圳|广州|珠海|苏州|杭州|南京|合肥|武汉|成都|山东|湖南|河南|河北|福建|厦门|青岛|辽宁|沈阳|大连|黑龙江|吉林|陕西|西安|四川|云南|贵州|广西|江西|山西|内蒙古|新疆|甘肃|海南|宁夏|青海|西藏)(?:市|省)?/;
const LEGAL_SUFFIX = /(?:股份有限公司|有限责任公司|有限公司|集团公司|集团|公司)$/;
const INDUSTRY_SUFFIX = /(?:医疗器械|医疗科技|医疗设备|生物科技|医疗|科技|生物|电子|仪器|器械|实业|健康|医药)$/;
const GENERIC = new Set([
  "医疗",
  "科技",
  "生物",
  "器械",
  "医用",
  "设备",
  "仪器",
  "集团",
  "公司",
  "健康",
  "医药",
  "电子",
  "实业",
  "医疗器械",
]);

function clean(s: string): string {
  return String(s ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

/** 备注：保留换行与段落，去掉首尾空白与多余空行 */
export function cleanNote(s: unknown): string {
  return String(s ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * 从竞品名称推导内部识别词（去重，保留长度 ≥2 且非行业通用词的部分）。
 * 例如「某某医疗科技」→ 某某医疗科技 / 医疗科技 / 某某。
 */
export function deriveAliases(name: string): string[] {
  const full = clean(name);
  const out: string[] = [];
  const push = (s: string) => {
    const v = s.trim();
    if (v.length >= 2 && !GENERIC.has(v) && !out.includes(v)) out.push(v);
  };
  push(full);
  let base = full.replace(LEGAL_SUFFIX, "");
  push(base);
  // 反复剥离行业后缀，直到长度不足 2
  let cur = base;
  for (let i = 0; i < 3; i++) {
    const next = cur.replace(INDUSTRY_SUFFIX, "");
    if (next === cur) break;
    cur = next;
    if (cur.length < 2) break;
    push(cur);
  }
  // 去掉开头地域：对 full 与去后缀后的名字分别尝试
  for (const src of [full.replace(LEGAL_SUFFIX, ""), base]) {
    let noRegion = src.replace(REGION_PREFIX, "");
    if (noRegion !== src && noRegion.length >= 2) {
      push(noRegion);
      // 再去行业后缀
      for (let i = 0; i < 3; i++) {
        const next = noRegion.replace(INDUSTRY_SUFFIX, "");
        if (next === noRegion) break;
        noRegion = next;
        if (noRegion.length >= 2) push(noRegion);
      }
    }
  }
  return out;
}

export function normalizeCompetitor(raw: unknown): CompetitorSeed | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const name = clean(String(r.name ?? ""));
  if (!name) return null;
  const rawAliases = Array.isArray(r.aliases) ? r.aliases.map((x) => clean(String(x ?? ""))) : [];
  const aliases = Array.from(new Set([...rawAliases, ...deriveAliases(name)].filter((x) => x.length >= 2)));
  const origin: CompetitorSeed["origin"] =
    r.origin === "diagnosis" ? "diagnosis" : r.origin === "research" ? "research" : "user";
  const productId = clean(String(r.productId ?? "")) || null;
  const out: CompetitorSeed = {
    id: String(r.id ?? "").trim() || `c_${Math.random().toString(36).slice(2, 8)}`,
    name,
    aliases,
    note: cleanNote(r.note),
    origin,
    productId,
  };
  if (Array.isArray(r.models)) {
    const models = Array.from(
      new Set(r.models.map((x) => clean(String(x ?? ""))).filter((x) => x.length >= 1 && x.length <= 40))
    ).slice(0, 8);
    if (models.length) out.models = models;
  }
  if (typeof r.website === "string" && clean(r.website)) out.website = clean(r.website).slice(0, 120);
  if (r.profileStatus === "provisional" || r.profileStatus === "enriched") out.profileStatus = r.profileStatus;
  if (r.discoveredAt) out.discoveredAt = String(r.discoveredAt);
  if (r.discoveredRunId) out.discoveredRunId = String(r.discoveredRunId);
  return out;
}

/** 迁移 / 读写时的竞品列表归一化（旧数据无 origin / note 时补默认值：对标竞品、空备注） */
export function normalizeCompetitors(raw: unknown): CompetitorSeed[] {
  if (!Array.isArray(raw)) return [];
  const out: CompetitorSeed[] = [];
  for (const item of raw) {
    const c = normalizeCompetitor(item);
    if (!c) continue;
    if (out.some((x) => x.id === c.id)) c.id = `c_${Math.random().toString(36).slice(2, 8)}`;
    out.push(c);
  }
  return out;
}

/** 生成下一个不重复的竞品 id（c1、c2…） */
export function nextCompetitorId(list: CompetitorSeed[]): string {
  let max = 0;
  for (const c of list) {
    const m = /^c(\d+)$/.exec(c.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  let n = max + 1;
  while (list.some((c) => c.id === `c${n}`)) n++;
  return `c${n}`;
}

/** 给竞品对象的识别词补全自动推导部分（用户名称变更 / 诊断导入后调用） */
export function withDerivedAliases(name: string, extra: string[] = []): string[] {
  return Array.from(new Set([...extra.map(clean), ...deriveAliases(name)].filter((x) => x.length >= 2)));
}

/**
 * 推断竞品所属产品 / 服务：在最近一轮回答里按「问题绑定的产品 / 服务」统计该竞品（名称 / 识别词）出现次数，
 * 取出现最多的那个产品 / 服务；若回答里都没出现则返回 null（未指定）。
 */
export function inferCompetitorProductId(
  comp: { name: string; aliases?: string[] },
  products: { id: string }[],
  questions: { id: string; type?: string; productId?: string | null }[],
  answers: { qid: string; text?: string; error?: string }[]
): string | null {
  const valid = new Set(products.map((p) => p.id));
  const qById = new Map(questions.map((q) => [q.id, q]));
  const terms = Array.from(new Set([comp.name, ...(comp.aliases ?? [])].map(clean).filter((x) => x.length >= 2))).map((x) =>
    x.toLowerCase()
  );
  if (!terms.length) return null;
  const score = new Map<string, number>();
  for (const a of answers) {
    if (a.error || !a.text) continue;
    const q = qById.get(a.qid);
    if (!q || q.type === "brand") continue;
    const pid = q.productId ?? null;
    if (!pid || !valid.has(pid)) continue;
    const lower = a.text.toLowerCase();
    let hits = 0;
    for (const t of terms) {
      let from = 0;
      while (true) {
        const idx = lower.indexOf(t, from);
        if (idx < 0) break;
        hits++;
        from = idx + t.length;
      }
    }
    if (hits > 0) score.set(pid, (score.get(pid) ?? 0) + hits);
  }
  let best: string | null = null;
  let bestScore = 0;
  for (const [pid, s] of score.entries()) {
    if (s > bestScore) {
      best = pid;
      bestScore = s;
    }
  }
  return best;
}
