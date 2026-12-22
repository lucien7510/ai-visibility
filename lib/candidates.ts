import { buildBrandOrder, selfTermsOf } from "./brands";
import { cleanNote, deriveAliases, nextCompetitorId, withDerivedAliases } from "./competitors";
import { mutate, readDb } from "./db";
import { activeEngines } from "./platforms";
import { askArk } from "./providers/ark";
import { BRAND_BIND_ID } from "./questions";
import type { Answer, CompetitorCandidate, CompetitorSeed, DB, QuestionSeed } from "./types";
import type { CompetitorScope } from "./view";

const REPORT_DIR: Record<string, string> = { brand: "品牌认知", product: "产品认知", scene: "场景认知" };
const SCOPES: CompetitorScope[] = ["latest", "all"];
const MAX_ROUNDS = 30;

const clean = (s: unknown) => String(s ?? "").trim().replace(/\s+/g, " ");

const GENERIC_NAMES = new Set(
  [
    "医用控温仪",
    "控温仪",
    "亚低温治疗仪",
    "医用升温毯",
    "升温毯",
    "充气式升温毯",
    "控温毯",
    "降温毯",
    "冰毯机",
    "振动排痰机",
    "排痰机",
    "背心式排痰机",
    "全胸式排痰机",
    "叩击式排痰机",
    "手持式排痰机",
    "医疗器械",
    "医疗设备",
    "医疗仪器",
    "医疗科技",
    "国产品牌",
    "进口品牌",
    "国际品牌",
    "知名品牌",
    "主流品牌",
    "品牌",
    "厂商",
    "厂家",
    "本品牌",
    "其他品牌",
  ].map((x) => x.toLowerCase())
);

function normKey(s: string): string {
  return clean(s)
    .toLowerCase()
    .replace(/（[^）]*）|\([^)]*\)/g, "")
    .replace(/[\s·・.\-—]/g, "");
}

/** 候选 / 竞品的全部识别词（小写） */
function termsOf(c: { name: string; aliases?: string[] }): string[] {
  const arr = new Set<string>();
  for (const raw of [c.name, ...(c.aliases ?? []), ...deriveAliases(c.name)]) {
    const v = clean(raw).toLowerCase();
    if (v.length >= 2) arr.add(v);
  }
  return Array.from(arr);
}

function normTermsOf(c: { name: string; aliases?: string[] }): string[] {
  return Array.from(new Set(termsOf(c).map(normKey).filter((x) => x.length >= 2)));
}

function termsOverlap(a: string[], b: string[]): boolean {
  return a.some((x) => b.some((y) => x === y || (x.length >= 2 && y.length >= 2 && (x.includes(y) || y.includes(x)))));
}

function candidateInputTerms(name: string, aliases: string[]): string[] {
  return Array.from(new Set([name, ...aliases, ...deriveAliases(name)].map(normKey).filter((x) => x.length >= 2)));
}

/** 各统计范围对应的轮次（与竞品分析统计范围一致：本轮 / 最近 30 个有效轮次） */
function runSetsForScopes(db: DB): Record<CompetitorScope, string[]> {
  const runsDesc = [...db.runs].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const valid = new Set<string>();
  for (const a of db.answers) if (!a.error && a.text && a.text.trim()) valid.add(a.runId);
  const answered = runsDesc.filter((r) => valid.has(r.id));
  const latest = runsDesc[0];
  return {
    latest: latest ? [latest.id] : [],
    all: answered.slice(0, MAX_ROUNDS).map((r) => r.id),
  };
}

function productQids(db: DB, productId: string | null): Set<string> {
  const all = db.questions.filter((q) => (q.productId ?? null) === (productId ?? null));
  const nonBrand = all.filter((q) => q.type !== "brand");
  const use = nonBrand.length ? nonBrand : all;
  return new Set(use.map((q) => q.id));
}

function productAnswersFor(db: DB, productId: string, answers: Answer[]): Answer[] {
  const qs = productQids(db, productId);
  return answers.filter((a) => qs.has(a.qid) && !a.error && a.text && a.text.trim());
}

/** 按各统计范围重算候选出现次数（命中回答条数） */
export function recountCandidates(d: DB) {
  const list = d.competitorCandidates ?? [];
  if (!list.length) return;
  const sets = runSetsForScopes(d);
  const scopeAnsIds = {} as Record<CompetitorScope, Set<string>>;
  for (const sc of SCOPES) scopeAnsIds[sc] = new Set(sets[sc]);
  const cache = new Map<string, Record<CompetitorScope, Answer[]>>();
  const poolsFor = (pid: string | null): Record<CompetitorScope, Answer[]> => {
    const key = pid ?? "__none__";
    const hit = cache.get(key);
    if (hit) return hit;
    const qids = productQids(d, pid);
    const res = {} as Record<CompetitorScope, Answer[]>;
    for (const sc of SCOPES) {
      res[sc] = d.answers.filter(
        (a) => scopeAnsIds[sc].has(a.runId) && qids.has(a.qid) && !a.error && a.text && a.text.trim()
      );
    }
    cache.set(key, res);
    return res;
  };
  for (const c of list) {
    const pools = poolsFor(c.productId ?? null);
    const terms = termsOf(c);
    const counts: NonNullable<CompetitorCandidate["counts"]> = {};
    for (const sc of SCOPES) {
      let n = 0;
      for (const a of pools[sc]) {
        const low = a.text.toLowerCase();
        if (terms.some((t) => low.includes(t))) n++;
      }
      counts[sc] = n;
    }
    c.counts = counts;
    c.count = counts.all ?? counts.latest ?? 0;
  }
}

export interface IncomingCandidate {
  name: string;
  aliases?: string[];
  note?: string;
  models?: string[];
  website?: string;
  productId: string | null;
  source: "local" | "auto";
  scope?: CompetitorScope;
  runId?: string;
}

/** 合并疑似竞品到候选池：排除已有竞品 / 已忽略 / 通用词；同产品内按名称或别名归并；随后重算出现次数 */
export function upsertCandidates(d: DB, items: IncomingCandidate[]) {
  if (!Array.isArray(d.competitorCandidates)) d.competitorCandidates = [];
  const list = d.competitorCandidates;
  const selfKeys = selfTermsOf(d).map(normKey).filter((x) => x.length >= 2);
  const blocked = (d.dismissedCompetitors ?? []).map(normKey).filter(Boolean);
  const now = new Date().toISOString();
  const touched: { name: string; productId: string | null; scope: CompetitorScope }[] = [];

  for (const raw of items) {
    const name = clean(raw.name);
    if (name.length < 2 || name.length > 30) continue;
    if (GENERIC_NAMES.has(name.toLowerCase())) continue;
    const aliases = Array.from(
      new Set((raw.aliases ?? []).map((x) => clean(x)).filter((x) => x.length >= 2 && x.length <= 20))
    );
    const keys = candidateInputTerms(name, aliases);
    if (!keys.length) continue;
    if (selfKeys.some((t) => keys.some((k) => k === t || k.includes(t) || t.includes(k)))) continue;
    if (blocked.some((b) => keys.some((k) => k === b || k.includes(b) || b.includes(k)))) continue;

    // 已经是竞品的品牌跳过
    const isCompetitor = d.competitors.some((c) => {
      if ((c.productId ?? null) !== (raw.productId ?? null)) return false;
      return termsOverlap(normTermsOf(c), keys);
    });
    if (isCompetitor) continue;

    const hit = list.find((c) => {
      if ((c.productId ?? null) !== (raw.productId ?? null)) return false;
      return termsOverlap(normTermsOf(c), keys);
    });
    if (hit) {
      // 保留更完整的名称；合并简称与备注（不覆盖已有完整备注）
      if (name.length > hit.name.length && raw.source === "auto") hit.name = name;
      hit.aliases = Array.from(new Set([...(hit.aliases ?? []), ...aliases, ...deriveAliases(hit.name)])).slice(0, 8);
      if (raw.note && (!hit.note || (raw.source === "auto" && hit.source !== "auto"))) hit.note = cleanNote(raw.note).slice(0, 240);
      if (raw.models?.length) {
        hit.models = Array.from(new Set([...(hit.models ?? []), ...raw.models.map((x) => clean(x)).filter(Boolean)])).slice(0, 6);
      }
      if (raw.website && !hit.website) hit.website = clean(raw.website).slice(0, 120);
      if (raw.source === "auto") hit.source = "auto";
      hit.lastSeenAt = now;
      if (raw.runId) hit.lastRunId = raw.runId;
      touched.push({ name: hit.name, productId: hit.productId ?? null, scope: raw.scope ?? "all" });
      continue;
    }

    const item: CompetitorCandidate = {
      id: `cc_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`,
      name,
      aliases: Array.from(new Set([...aliases, ...deriveAliases(name)])).slice(0, 8),
      note: raw.note ? cleanNote(raw.note).slice(0, 240) : undefined,
      models: raw.models?.length ? raw.models.map((x) => clean(x)).filter(Boolean).slice(0, 6) : undefined,
      website: raw.website ? clean(raw.website).slice(0, 120) : undefined,
      productId: raw.productId ?? null,
      count: 0,
      source: raw.source,
      firstSeenAt: now,
      lastSeenAt: now,
      lastRunId: raw.runId,
    };
    list.push(item);
    touched.push({ name: item.name, productId: item.productId ?? null, scope: raw.scope ?? "all" });
  }

  recountCandidates(d);
  // AI 识别出来的候选若因别名写法差异在回答里未命中，至少记为 1 次（在其来源范围内）
  for (const t of touched) {
    const hit = list.find((c) => (c.productId ?? null) === t.productId && c.name === t.name);
    if (!hit) continue;
    const counts = hit.counts ?? {};
    const total = (counts.latest ?? 0) + (counts.all ?? 0);
    if (total === 0) {
      counts[t.scope] = 1;
      hit.counts = counts;
      hit.count = counts.all ?? counts.latest ?? 1;
    }
  }
  // 清掉已无出现次数、且来源仅为本地提取的旧候选（统计窗口滑出后自动过期）
  d.competitorCandidates = list.filter((c) => {
    const total = (c.counts?.latest ?? 0) + (c.counts?.all ?? 0);
    return total > 0 || c.source === "auto";
  });
}

/** 移除已经变成竞品 / 被忽略的候选 */
export function pruneResolvedCandidates(d: DB) {
  const list = d.competitorCandidates ?? [];
  if (!list.length) return;
  const blocked = (d.dismissedCompetitors ?? []).map(normKey);
  d.competitorCandidates = list.filter((c) => {
    const keys = normTermsOf(c);
    if (blocked.some((b) => keys.some((k) => k === b || k.includes(b) || b.includes(k)))) return false;
    const comp = d.competitors.some(
      (x) => (x.productId ?? null) === (c.productId ?? null) && termsOverlap(normTermsOf(x), keys)
    );
    return !comp;
  });
}

/** 明显是技术参数 / 商务条款 / 通用词而非品牌名的候选过滤（仅用于本地轻量提取，AI 识别不套用） */
const BAD_LOCAL_NAME =
  /(闭环|开环|升温|降温|噪声|噪音|质保|保修|输液|显示屏|屏幕|参数|功能|模式|要求|范围|方式|时间|温度|湿度|精度|误差|功率|电压|尺寸|重量|材质|附件|配置|资质|售后|培训|包装|运输|验收|付款|商务|报价|价格|成本|维护|清洁|消毒|报警|操作|显示|控制|安全|性能|结构|原理|技术|指标|标准|规定|环境|条件|因素|场景|适用|使用|检查|评估|数据|信息|方案|方法|问题|趋势|市场|行业|品牌|厂商|设备|产品|系统|模块|部件|配件|耗材|传感器|主机|探头|导管|面罩|管路|电池|电源|压力|流量|频率|振幅|容量|接口|按键|遥控|提示|记录|存储|计时|定时|程序|心率|呼吸|临床|成人|儿童|家用|医用|国产|进口|雾化|吸氧|吸引|监护|注射|引流|加热|制冷|报警|常见|推荐|建议|注意|优势|特点|区别|对比|总结|结论|清单|明细|说明|备注|目录|概况|简介|定位|优势|劣势|卖点|亮点|小结|其他|综合|主要|部分|以上|以下|左右|之间|以及|或者|并且|因为|所以|如果|可以|需要|应该|必须|支持|具备|采用|通过|进行|实现|提供|满足|包括|例如|比如|其中|此外|同时|首先|其次|最后|总之|骨科|呼吸科|康复科|内科|外科|儿科|急诊科|神经科|肿瘤科|重症|手术室|病房|门诊|科室|卫生院|诊所|学会|协会|研究院|研究所|大学|学院|杂志|期刊|出版社|网站|平台|论坛|社区|贴吧|百科|知乎|微博|微信|抖音|小红书|京东|天猫|淘宝|商城|旗舰店|专营店)/;

/** 本地提取只接受这些来源，避免把标题下的普通说明、字段值误当品牌 */
const LOCAL_OK_SOURCES = new Set(["table", "heading", "company", "bold", "list", "listAfterLabel"]);

/** 仅提取本轮回答中的未收录品牌（不调用模型，用于每次诊断后自动汇总疑似竞品） */
export function collectLocalCandidates(db: DB, answers: Answer[]): { productId: string; name: string; count: number }[] {
  const qmap = new Map(db.questions.map((q) => [q.id, q]));
  const out = new Map<string, { productId: string; name: string; count: number }>();
  for (const a of answers) {
    if (a.error || !a.text) continue;
    const q = qmap.get(a.qid);
    // 只用产品认知题提取疑似品牌：场景 / 招标参数题的标题多为技术参数（如「升温」「闭环」「质保期」），不是品牌
    // 绑定品牌的问题不是产品口径，不参与按产品提取候选竞品
    if (!q || !q.productId || q.productId === BRAND_BIND_ID || q.type !== "product") continue;
    const order = buildBrandOrder(a.text, db);
    const seen = new Set<string>();
    for (const e of order) {
      if (e.known) continue;
      if (!LOCAL_OK_SOURCES.has(e.source)) continue;
      const rawName = clean(e.name).replace(/^[（(【\[、·]+/, "").replace(/[）)】\]、，,。；;：:]+$/, "");
      if (!rawName || rawName.length < 2 || rawName.length > 30) continue;
      if (BAD_LOCAL_NAME.test(rawName)) continue;
      const k = normKey(rawName);
      if (!k || k.length < 2 || seen.has(k)) continue;
      seen.add(k);
      const key = `${q.productId}|${k}`;
      const cur = out.get(key);
      if (cur) {
        cur.count++;
        if (rawName.length > cur.name.length) cur.name = rawName;
      } else {
        out.set(key, { productId: q.productId, name: rawName, count: 1 });
      }
    }
  }
  return Array.from(out.values());
}

function parseItems(text: string): { name: string; aliases?: unknown; note?: unknown; models?: unknown; website?: unknown }[] {
  const cleaned = String(text ?? "")
    .replace(/```json|```/gi, "")
    .trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  try {
    const arr = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

interface LlmOutcome {
  productId: string;
  productName: string;
  items: { name: string; aliases: string[]; note: string; models: string[]; website: string }[];
  error: string | null;
}

function buildBlocks(questions: QuestionSeed[], answers: Answer[], engines: DB["engines"]): string[] {
  const nonBrand = questions.filter((q) => q.type !== "brand");
  const use = nonBrand.length ? nonBrand : questions;
  const blocks: string[] = [];
  let total = 0;
  use.forEach((q, i) => {
    const qAnswers = answers.filter((a) => a.qid === q.id && a.text && a.text.trim()).slice(0, 2);
    for (const a of qAnswers) {
      const body = a.text.replace(/\s+/g, " ").trim().slice(0, 800);
      const engineName = engines.find((e) => e.id === a.engineId)?.name ?? a.engineId;
      const block = `【回答 ${i + 1}｜${REPORT_DIR[q.type] ?? q.type}｜平台：${engineName}｜题目：${q.text}】\n${body}`;
      if (total + block.length > 12000) return;
      total += block.length;
      blocks.push(block);
    }
  });
  return blocks;
}

/** 调用已启用方舟模型，对单个产品的指定回答集合做疑似竞品识别（不写库） */
async function askProductLlm(db: DB, productId: string, productName: string, answers: Answer[]): Promise<LlmOutcome> {
  const base: LlmOutcome = { productId, productName, items: [], error: null };
  const questions = db.questions.filter((q) => q.productId === productId);
  const blocks = buildBlocks(questions, answers, db.engines);
  if (!blocks.length) return base;

  const key = process.env.ARK_API_KEY || db.settings.arkApiKey || "";
  if (!key) return { ...base, error: "尚未配置火山方舟 API Key" };
  const arkEnabled = db.engines.filter((e) => e.enabled !== false && e.provider === "ark");
  const engine = activeEngines(db).find((e) => e.provider === "ark") ?? arkEnabled[0] ?? db.engines.find((e) => e.provider === "ark");
  if (!engine) return { ...base, error: "尚未配置可用的火山方舟模型" };
  const model = engine.model;

  const dismiss = (db.dismissedCompetitors ?? []).map((x) => clean(x).toLowerCase());
  const existing = db.competitors.filter((c) => (c.productId ?? null) === productId);
  const excludeTerms = Array.from(
    new Set<string>(
      [
        db.brand.name,
        db.brand.shortName,
        ...(db.brand.aliases ?? []),
        ...existing.flatMap((c) => [c.name, ...(c.aliases ?? []), ...deriveAliases(c.name)]),
        ...dismiss,
      ]
        .map((x) => clean(x))
        .filter((x: string) => x.length >= 2)
    )
  );

  const prompt = [
    "你是医疗器械 / 医疗设备行业的竞品情报分析助手。下面是一批用户在 AI 搜索 / 问答中得到的真实回答。",
    `目标产品/服务：${productName}`,
    "请从这些回答中找出「被提及或被推荐的其他品牌 / 厂商名称」——要求是与本品牌在该产品/服务上可能形成竞争关系的企业或品牌（疑似竞品，供用户确认后添加）。",
    "严格要求：",
    "1. 不要包含本品牌及其别名（见排除列表）。",
    "2. 不要包含排除列表里的已有竞品。",
    "3. 只识别明确的品牌名 / 企业名，不要把产品品类词（如 医用控温仪、排痰机、升温毯）、医院名、地区名、平台名、信源网站名当成竞品。",
    "4. name 用最完整常见的品牌或企业名称（2–20 字）；aliases 列出回答中出现过的简称写法（可为空数组）；note 用 30–80 字概括它在回答里的定位 / 主打产品 / 被推荐的理由（只基于回答内容，不要编造）；models 代表型号（可为空数组）；website 官网域名（可为空字符串）。",
    "5. 最多输出 12 个，按在回答中被提及的热度从高到低排序。",
    "6. 只输出 JSON 数组，不要任何解释，格式：",
    '[{"name":"品牌或企业名","aliases":["简称"],"note":"定位/主打/被推荐理由","models":["型号"],"website":""}]',
    "",
    `排除列表：${excludeTerms.join("、") || "无"}`,
    "",
    ...blocks,
  ].join("\n");

  const call = () =>
    askArk({
      apiKey: key,
      baseUrl: db.settings.arkBaseUrl,
      model,
      question: prompt,
      search: false,
      temperature: 0.2,
      timeoutMs: 90000,
      maxOutputTokens: 16384,
    });

  try {
    let r;
    try {
      r = await call();
    } catch (e) {
      if (!String((e as Error)?.message ?? e).includes("模型返回为空")) throw e;
      r = await call();
    }
    const items: LlmOutcome["items"] = [];
    const taken = new Set<string>();
    for (const raw of parseItems(r.text)) {
      const name = clean(String(raw?.name ?? ""));
      if (name.length < 2 || name.length > 30) continue;
      if (GENERIC_NAMES.has(name.toLowerCase())) continue;
      const lower = name.toLowerCase();
      if (excludeTerms.some((x) => x === lower || lower.includes(x) || x.includes(lower))) continue;
      const nk = normKey(name);
      if (!nk || taken.has(nk)) continue;
      taken.add(nk);
      const aliases = Array.isArray(raw?.aliases)
        ? (raw.aliases as unknown[]).map((x) => clean(x)).filter((x) => x.length >= 2 && x.length <= 20)
        : [];
      const models = Array.isArray(raw?.models)
        ? (raw.models as unknown[]).map((x) => clean(x)).filter((x) => x.length >= 1 && x.length <= 40).slice(0, 6)
        : [];
      const website = clean(raw?.website).slice(0, 120);
      const note = cleanNote(raw?.note).slice(0, 240);
      items.push({ name, aliases, note, models, website });
      if (items.length >= 12) break;
    }
    return { ...base, items };
  } catch (e) {
    return { ...base, error: e instanceof Error ? e.message : String(e) };
  }
}

/** 把识别到的候选写入候选池（不自动加为竞品） */
async function upsertForOutcomes(outcomes: LlmOutcome[], scope: CompetitorScope, source: "auto" | "local") {
  await mutate((d) => {
    for (const o of outcomes) {
      if (o.error || !o.items.length) continue;
      upsertCandidates(
        d,
        o.items.map((it) => ({
          name: it.name,
          aliases: it.aliases,
          note: it.note,
          models: it.models,
          website: it.website,
          productId: o.productId,
          source,
          scope,
        }))
      );
    }
    pruneResolvedCandidates(d);
    recountCandidates(d);
  });
}

function insertCompetitorFromItem(
  d: DB,
  productId: string,
  it: { name: string; aliases?: string[]; note?: string; models?: string[]; website?: string },
  origin: CompetitorSeed["origin"] = "diagnosis"
): CompetitorSeed | null {
  const name = clean(it.name);
  if (name.length < 2 || name.length > 30) return null;
  const keys = candidateInputTerms(name, it.aliases ?? []);
  const dup = d.competitors.find(
    (c) => (c.productId ?? null) === productId && termsOverlap(normTermsOf(c), keys)
  );
  if (dup) return null;
  const now = new Date().toISOString();
  const item: CompetitorSeed = {
    id: nextCompetitorId(d.competitors),
    name,
    aliases: withDerivedAliases(name, it.aliases ?? []),
    note: it.note ? cleanNote(it.note).slice(0, 300) : "",
    origin,
    productId,
    profileStatus: "provisional",
    discoveredAt: now,
  };
  if (it.models?.length) item.models = Array.from(new Set(it.models.map((x) => clean(x)).filter(Boolean))).slice(0, 6);
  if (it.website) item.website = clean(it.website).slice(0, 120);
  d.competitors.push(item);
  return item;
}

/**
 * 诊断结束后执行：
 * - 初次体检（该产品/服务还没有任何竞品）：自动识别并添加到竞品列表（origin=diagnosis）；
 * - 已有竞品的产品：只把本轮回答中新出现的疑似品牌写入「竞品洞察」，不自动加入竞品列表，由用户查看筛选后一键添加。
 */
export async function processPostDiagnosisInsights(runId: string): Promise<void> {
  const db = await readDb();
  const run = db.runs.find((r) => r.id === runId);
  if (!run) return;
  const answers = db.answers.filter((a) => a.runId === runId && !a.error && a.text && a.text.trim());
  if (!answers.length) return;

  const qmap = new Map(db.questions.map((q) => [q.id, q]));
  const productIds = Array.from(
    new Set(
      answers
        .map((a) => qmap.get(a.qid)?.productId)
        .filter((pid): pid is string => !!pid && db.products.some((p) => p.id === pid))
    )
  );
  if (!productIds.length) return;

  const initialPids = productIds.filter((pid) => !db.competitors.some((c) => (c.productId ?? null) === pid));

  // 1) 本地提取本轮回答中的未收录品牌 → 候选池（每次诊断后自动汇总，不调用模型）
  const locals = collectLocalCandidates(db, answers);
  await mutate((d) => {
    upsertCandidates(
      d,
      locals.map((l) => ({ name: l.name, productId: l.productId, source: "local" as const, scope: "latest" as const, runId })),
      );
    pruneResolvedCandidates(d);
    recountCandidates(d);
  });

  if (!initialPids.length) return;

  // 2) 初次体检的产品：用 AI 自动识别竞品并直接加入竞品列表
  const llmOutcomes = await Promise.all(
    initialPids.map(async (pid) => {
      const prod = db.products.find((p) => p.id === pid)!;
      return await askProductLlm(db, pid, prod.name, productAnswersFor(db, pid, answers));
    })
  );

  await mutate((d) => {
    for (const o of llmOutcomes) {
      // 仅当该产品仍然没有任何竞品时自动添加（避免与用户刚手动添加的重复）
      if (o.error) continue;
      const stillEmpty = !d.competitors.some((c) => (c.productId ?? null) === o.productId);
      if (!stillEmpty) continue;
      for (const it of o.items) {
        insertCompetitorFromItem(d, o.productId, it, "diagnosis");
      }
      // 若 AI 不可用/未识别出任何竞品，退化为本地候选自动加入（初次体检至少给出初始竞品）
      if (!d.competitors.some((c) => (c.productId ?? null) === o.productId)) {
        const localsForProduct = (d.competitorCandidates ?? [])
          .filter((c) => c.productId === o.productId)
          .sort((a, b) => (b.counts?.latest ?? b.count) - (a.counts?.latest ?? a.count))
          .slice(0, 8);
        for (const c of localsForProduct) {
          insertCompetitorFromItem(d, o.productId, c, "diagnosis");
        }
      }
    }
    pruneResolvedCandidates(d);
    recountCandidates(d);
  });
}

export interface IdentifyScopeResult {
  ok: true;
  scope: CompetitorScope;
  /** 识别到的疑似竞品条数（去重后） */
  found: number;
  products: { productId: string; productName: string; found: number; error?: string }[];
}

/**
 * 「自动识别」按钮：参考当前选择的统计范围（本轮 / 最近 30 轮）内的 AI 回答，
 * 识别疑似竞品并写入「竞品洞察」候选池；不自动加入竞品列表，由用户查看筛选后一键添加。
 */
export async function identifyScopeCandidates(scope: CompetitorScope = "all"): Promise<IdentifyScopeResult> {
  const db = await readDb();
  const sets = runSetsForScopes(db);
  const runIds = sets[scope];
  if (!runIds.length) throw new Error("当前统计范围内还没有可用的诊断回答，请先完成一轮诊断");
  const idSet = new Set(runIds);
  const answers = db.answers.filter((a) => idSet.has(a.runId) && !a.error && a.text && a.text.trim());
  const qmap = new Map(db.questions.map((q) => [q.id, q]));
  const productIds = Array.from(
    new Set(
      answers
        .map((a) => qmap.get(a.qid)?.productId)
        .filter((pid): pid is string => !!pid && db.products.some((p) => p.id === pid))
    )
  );
  if (!productIds.length) throw new Error("当前统计范围的回答没有绑定产品/服务，无法按产品识别疑似竞品");

  // 先本地提取范围内的未收录品牌，保证不依赖模型也能识别
  const locals = collectLocalCandidates(db, answers);
  await mutate((d) => {
    upsertCandidates(
      d,
      locals.map((l) => ({ name: l.name, productId: l.productId, source: "local" as const, scope }))
    );
    pruneResolvedCandidates(d);
    recountCandidates(d);
  });

  const outcomes = await Promise.all(
    productIds.map(async (pid) => {
      const prod = db.products.find((p) => p.id === pid)!;
      return await askProductLlm(db, pid, prod.name, productAnswersFor(db, pid, answers));
    })
  );

  await upsertForOutcomes(outcomes, scope, "auto");

  let found = 0;
  const products = outcomes.map((o) => {
    if (!o.error) found += o.items.length;
    return {
      productId: o.productId,
      productName: o.productName,
      found: o.items.length,
      error: o.error ?? undefined,
    };
  });
  if (outcomes.every((o) => o.error)) {
    throw new Error(`自动识别失败：${products.map((p) => `${p.productName}：${p.error}`).join("；")}`);
  }
  return { ok: true, scope, found, products };
}
