import { deriveFacts, kbStats } from "./kb";
import { DEFAULT_ARK_BASE_URL, normalizeBaseUrl } from "./providers/ark";
import type { Answer, CompetitorSeed, DB, EngineConfig, QType, QuestionSeed, Run } from "./types";
import { fmtCST } from "./view";
import type {
  AivoDim,
  AivoSub,
  AivoView,
  AnalysisCell,
  AnalysisPlatformStat,
  AnalysisQuestionRow,
  AnalysisScope,
  AnalysisScopeView,
  CompetitorGroup,
  CompetitorMetric,
  CompetitorScope,
  LayerStat,
  PlatformQResult,
  PlatformSourcePref,
  PlatformView,
  QuestionResult,
  Snapshot,
  SourceCoverage,
  SourceItem,
  SourcePlatformHit,
  StateView,
  TrendPoint,
} from "./view";
import { BRAND_BIND_ID, isQuestionEditLocked, sortQuestionsByDirection } from "./questions";
import { deriveAliases } from "./competitors";
import { buildBrandOrder, firstIndexOf, selfTermsOf } from "./brands";
import { deriveShort, GATEWAY_MAP, gatewayOf, maskKey, PLATFORM_MAP, vendorOf } from "./platforms";
import { enabledEngines, engineKey, engineKeySource } from "./platform-keys";
import { brandFactTerms, rebuildSourcesFromAnswers, resolveSourceOwnership, competitorOfficialSiteEvidence } from "./sources";

const hit = (text: string, key: string) => text.toLowerCase().includes(key.toLowerCase());

/** 多模型平台下的自定义模型：协议与 Base URL 沿用所在平台 */
function gatewayProtocol(e: EngineConfig): string | undefined {
  const g = gatewayOf(e);
  return g ? GATEWAY_MAP[g].protocol : undefined;
}
function gatewayBaseUrl(e: EngineConfig): string | undefined {
  const g = gatewayOf(e);
  return g ? GATEWAY_MAP[g].baseUrl : undefined;
}

function accuracyOf(q: QuestionSeed, text: string): number | null {
  const ex = q.expect;
  if (!ex) return null;
  const inc = ex.include ?? [];
  const exc = ex.exclude ?? [];
  if (!inc.length && !exc.length) return null;
  let score = 100;
  if (inc.length) {
    const matched = inc.filter((k) => hit(text, k)).length;
    score = (matched / inc.length) * 100;
  }
  for (const k of exc) {
    if (hit(text, k)) score = Math.max(0, score - 40);
  }
  return Math.round(score);
}

export interface EntityHit {
  id: string;
  name: string;
  isSelf: boolean;
  index: number;
}

/** 问题文本是否已包含本品牌词（这类问题不属于「无品牌题」，其回答天然带品牌，不能计入竞品对比） */
const questionMentionsBrand = (text: string, db: DB): boolean => {
  const lower = String(text ?? "").toLowerCase();
  return selfTermsOf(db).some((t) => lower.includes(t));
};

/** 仅识别已收录实体（本品牌 + 竞品库）；位次计算另用 buildBrandOrder 计入未收录品牌 */
export function detectEntities(text: string, db: DB, allowedCompIds?: Set<string>): EntityHit[] {
  const hits: EntityHit[] = [];
  const lower = text.toLowerCase();
  const selfIdx = firstIndexOf(lower, selfTermsOf(db));
  if (selfIdx >= 0) hits.push({ id: "self", name: db.brand.shortName, isSelf: true, index: selfIdx });
  for (const c of db.competitors) {
    if (allowedCompIds && !allowedCompIds.has(c.id)) continue;
    const terms = c.aliases?.length ? c.aliases : deriveAliases(c.name);
    // 取该竞品所有识别词（全称 / 简称等）在答案中最早出现的位置，避免别名数组顺序影响位次
    const i = firstIndexOf(lower, terms);
    if (i >= 0) hits.push({ id: c.id, name: c.name, isSelf: false, index: i });
  }
  return hits.sort((a, b) => a.index - b.index);
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function classifyDomain(domain: string, brandSite: string): string {
  const own = brandSite.replace(/^www\./, "");
  if (domain === own || domain.endsWith(`.${own}`)) return "官网";
  if (/gov\.cn$|nmpa|cmde|camdi|org\.cn$/.test(domain)) return "机构";
  if (/baike\.|wikipedia|baidu\.com$/.test(domain) && /baike/.test(domain)) return "百科";
  if (/qcc\.com|qixin\.com|aiqicha|tianyancha|qichacha/.test(domain)) return "企业信息";
  if (/cnki|wanfang|cqvip|sciencedirect|springer/.test(domain)) return "学术";
  if (/jd\.com|tmall|taobao|1688|amazon|pinduoduo/.test(domain)) return "电商";
  if (/zhihu|xiaohongshu|weixin|mp\.weixin|toutiao|douyin|baijiahao|sohu|163\.com|sina|zhidao\.baidu/.test(domain)) return "自媒体";
  return "媒体";
}

export function latestRun(db: DB): Run | null {
  if (!db.runs.length) return null;
  return [...db.runs].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0];
}

interface RunStats {
  run: Run;
  answers: Answer[];
  layers: { brand: LayerStat; product: LayerStat; scene: LayerStat; overall: LayerStat };
  competitors: CompetitorMetric[];
  accuracyAvg: number | null;
  officialExposure: number;
  sourceCount: number;
  index: number | null;
  aivo: AivoView | null;
}

const round1 = (x: number) => Math.round(x * 10) / 10;
const pctOf = (a: number, b: number) => (b ? (a / b) * 100 : 0);
const meanOf = (arr: number[]) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0);

/** V2 位次折算：第 1 位 100，2–3 位 80，4–5 位 60，仅提及 40，未提及 0 */
const rankScoreOf = (mentioned: boolean, rank: number | null): number => {
  if (!mentioned) return 0;
  if (rank === 1) return 100;
  if (rank !== null && rank <= 3) return 80;
  if (rank !== null && rank <= 5) return 60;
  return 40;
};

const DIFF_TERMS = [
  "高新技术企业",
  "国家高新技术",
  "专精特新",
  "科技型中小企业",
  "ISO13485",
  "ISO 13485",
  "自主知识产权",
  "软件著作权",
  "专利",
  "0.1",
  "双通道",
  "闭环",
  "亚低温治疗仪",
  "充气式升温毯",
  "背心式",
  "全胸式",
];
const POS_WORDS = ["领先", "专业", "权威", "优质", "可靠", "稳定", "知名", "龙头", "创新", "认证", "推荐", "优势", "良好", "好评", "实力", "高新技术", "专利", "完善", "高效", "精准", "安全", "值得信赖", "标杆", "认可"];
const NEG_WORDS = ["投诉", "处罚", "罚款", "不合格", "召回", "缺陷", "事故", "纠纷", "诉讼", "失信", "被执行", "虚假", "夸大", "违规", "停产", "注销", "差评", "骗"];
const DISTRACTOR_WORDS = ["工业点胶"];

/** AIVO 评分：V 可见度 25% / F 基础完善度 25% / C 竞争优势 30% / S 舆情健康 20% */
function computeAivo(
  db: DB,
  qs: QuestionResult[],
  answers: Answer[],
  competitors: CompetitorMetric[],
  accuracyAvg: number | null
): AivoView | null {
  const answered = qs.filter((q) => q.answered);
  if (!answered.length) return null;
  // 同一题在多平台各有一条回答
  const byQ = new Map<string, Answer[]>();
  answers.forEach((a) => {
    const arr = byQ.get(a.qid) ?? [];
    arr.push(a);
    byQ.set(a.qid, arr);
  });

  // ── V 可见度 ──
  const mentionedQs = answered.filter((q) => q.mentioned);
  const V1 = pctOf(mentionedQs.length, answered.length);
  const V2 = meanOf(answered.map((q) => rankScoreOf(q.mentioned, q.rank)));

  const byEngine = new Map<string, QuestionResult[]>();
  answered.forEach((q) => {
    const arr = byQ.get(q.id) ?? [];
    for (const eid of new Set(arr.map((a) => a.engineId))) {
      const list = byEngine.get(eid) ?? [];
      list.push(q);
      byEngine.set(eid, list);
    }
  });
  const participated = byEngine.size || 1;
  const mentionPlatforms = Array.from(byEngine.values()).filter((arr) => arr.some((q) => q.mentioned)).length;
  const enabledCount = Math.max(1, db.questions.filter((q) => q.enabled).length);
  const sufficiency = meanOf(Array.from(byEngine.values()).map((arr) => Math.min(1, arr.length / enabledCount)));
  const V3 = pctOf(mentionPlatforms, participated) * sufficiency;

  const authKinds = new Set(["官网", "机构", "百科", "学术", "企业信息", "媒体"]);
  const v4Scores = mentionedQs.map((q) => {
    const list = (byQ.get(q.id) ?? []).filter((a) => !a.error);
    if (!list.length || list.every((a) => !a.citations.length)) return 30; // 无来源保底 30
    return list.some((a) => a.citations.some((c) => authKinds.has(classifyDomain(c.domain, db.brand.site)))) ? 100 : 0;
  });
  const V4 = meanOf(v4Scores);

  const rawV = 0.4 * V1 + 0.3 * V2 + 0.15 * V3 + 0.15 * V4;
  const fold = participated >= 4 ? 1 : Math.round((0.6 + 0.4 * (participated / 8)) * 100) / 100; // 1 平台 → 0.65
  const VdimScore = rawV * fold;

  // ── F 基础完善度 ──
  const audit = db.siteAudit ?? null;
  const groupScore = (g: "F1" | "F2" | "F4"): { score: number; detail: string } => {
    if (!audit) return { score: 0, detail: "尚未执行官网诊断" };
    if (!audit.ok) return { score: 0, detail: audit.error ?? "官网不可访问" };
    const arr = audit.checks.filter((c) => c.group === g);
    if (!arr.length) return { score: 0, detail: "无检查项" };
    const passed = arr.filter((c) => c.pass);
    const failed = arr.filter((c) => !c.pass);
    return {
      score: pctOf(passed.length, arr.length),
      detail: `${passed.length}/${arr.length} 项通过${failed.length ? `；未通过：${failed.map((f) => f.label).join("、")}` : ""}`,
    };
  };
  const F1 = groupScore("F1");
  const F2 = groupScore("F2");
  const F4 = groupScore("F4");

  const citedKinds = new Set<string>();
  for (const a of answers) for (const c of a.citations) citedKinds.add(classifyDomain(c.domain, db.brand.site));
  const social = audit?.meta?.social ?? [];
  const f3Checks: { label: string; pass: boolean; detail?: string }[] = [
    { label: "百科词条", pass: citedKinds.has("百科") },
    { label: "行业媒体报道", pass: citedKinds.has("媒体") },
    { label: "问答/社区讨论", pass: citedKinds.has("自媒体") },
    { label: "官方社媒矩阵", pass: social.length > 0, detail: social.length ? social.join("、") : "官网未挂社媒入口" },
    { label: "第三方评测", pass: citedKinds.has("电商") || citedKinds.has("学术") },
  ];
  const f3Passed = f3Checks.filter((c) => c.pass);
  const f3Failed = f3Checks.filter((c) => !c.pass);
  const F3 = {
    score: pctOf(f3Passed.length, f3Checks.length),
    detail: `${f3Passed.length}/${f3Checks.length} 项存在${f3Failed.length ? `；缺：${f3Failed.map((f) => f.label).join("、")}` : ""}`,
  };

  // ── C 竞争优势 ──
  const openQs = answered.filter((q) => q.type !== "brand");
  const self = competitors.find((c) => c.isSelf);
  const C1 = self ? self.sov * 100 : 0;

  const compPresent = openQs.filter((q) => {
    const list = byQ.get(q.id) ?? [];
    return list.some((a) => detectEntities(a.text, db).some((e) => !e.isSelf));
  });
  const C2 = meanOf(compPresent.map((q) => rankScoreOf(q.mentioned, q.rank)));

  const diffHits = mentionedQs.filter((q) => {
    const list = byQ.get(q.id) ?? [];
    return list.some((a) => DIFF_TERMS.some((t) => hit(a.text, t)));
  });
  const C3 = pctOf(diffHits.length, mentionedQs.length);

  let oppressed = 0;
  for (const q of openQs) {
    const list = byQ.get(q.id) ?? [];
    const isOppressed = list.some((a) => {
      const ents = detectEntities(a.text, db);
      const selfPos = ents.findIndex((e) => e.isSelf);
      const compPos = ents.findIndex((e) => !e.isSelf);
      return compPos >= 0 && (selfPos < 0 || compPos < selfPos);
    });
    if (isOppressed) oppressed++;
  }
  const C4 = openQs.length ? 100 - pctOf(oppressed, openQs.length) : 0;

  // ── S 舆情健康 ──
  let pos = 0;
  let neu = 0;
  let neg = 0;
  let conflicted = 0;
  const brandAliases = db.brand.aliases.map((a) => a.toLowerCase());
  const compAliases = db.competitors.flatMap((c) => c.aliases.map((a) => a.toLowerCase()));
  const negatedHit = (text: string, w: string): boolean => {
    let i = text.indexOf(w);
    while (i >= 0) {
      const pre = text.slice(Math.max(0, i - 6), i);
      if (!/[无未没不零非]/.test(pre)) return true; // “无被执行/未召回”属否定表述，不算负面
      i = text.indexOf(w, i + 1);
    }
    return false;
  };
  for (const q of mentionedQs) {
    const t = (byQ.get(q.id) ?? []).map((a) => a.text).filter(Boolean).join("\n");
    // 剔除只描述竞品的句子，避免把竞品的负面信息算到本品牌头上
    const cleaned = t
      .split(/[。！？\n；;]/)
      .filter((sent) => {
        const lc = sent.toLowerCase();
        const hasBrand = brandAliases.some((al) => lc.includes(al));
        const hasComp = compAliases.some((al) => lc.includes(al));
        return !hasComp || hasBrand;
      })
      .join("。");
    const isNeg = NEG_WORDS.some((w) => negatedHit(cleaned, w));
    const isPos = POS_WORDS.some((w) => cleaned.includes(w));
    if (isNeg) neg++;
    else if (isPos) pos++;
    else neu++;
    if (DISTRACTOR_WORDS.some((w) => t.includes(w))) conflicted++;
  }
  const mN = mentionedQs.length || 1;
  const S1 = (pos * 100 + neu * 50) / mN;
  const S2 = 100 - pctOf(neg, mentionedQs.length);
  const S3 = accuracyAvg ?? 0;
  const S4 = mentionedQs.length ? 100 - pctOf(conflicted, mentionedQs.length) : 0;

  const dimV: AivoDim = {
    code: "V",
    label: "可见度",
    weight: 0.25,
    score: round1(VdimScore),
    rawScore: round1(rawV),
    fold,
    note: fold < 1 ? `平台覆盖度受限：仅参与 ${participated} 个平台，折算系数 ×${fold}` : undefined,
    subs: [
      { code: "V1", label: "品牌提及率", weight: 0.4, score: round1(V1), detail: `${mentionedQs.length}/${answered.length} 题提及本品牌` },
      { code: "V2", label: "首位推荐率", weight: 0.3, score: round1(V2), detail: "按提及位次折算的全样本均值（未提及计 0 分；第1位100 / 2–3位80 / 4–5位60）" },
      { code: "V3", label: "平台覆盖度", weight: 0.15, score: round1(V3), detail: `${mentionPlatforms}/${participated} 个参与平台有提及；样本充足度 ${Math.round(sufficiency * 100)}%` },
      { code: "V4", label: "引用可溯源率", weight: 0.15, score: round1(V4), detail: `${mentionedQs.length} 条提及回答中引用官网/机构/百科/学术/媒体/企业信息源的比例` },
    ],
  };
  const dimF: AivoDim = {
    code: "F",
    label: "基础完善度",
    weight: 0.25,
    score: round1(0.3 * F1.score + 0.25 * F2.score + 0.25 * F3.score + 0.2 * F4.score),
    rawScore: round1(0.3 * F1.score + 0.25 * F2.score + 0.25 * F3.score + 0.2 * F4.score),
    subs: [
      { code: "F1", label: "官网可达与可用", weight: 0.3, score: round1(F1.score), detail: F1.detail },
      { code: "F2", label: "机器可读性", weight: 0.25, score: round1(F2.score), detail: F2.detail },
      { code: "F3", label: "权威信源存在度", weight: 0.25, score: round1(F3.score), detail: F3.detail },
      { code: "F4", label: "内容完备度", weight: 0.2, score: round1(F4.score), detail: F4.detail },
    ],
  };
  const dimC: AivoDim = {
    code: "C",
    label: "竞争优势",
    weight: 0.3,
    score: round1(0.35 * C1 + 0.25 * C2 + 0.25 * C3 + 0.15 * C4),
    rawScore: round1(0.35 * C1 + 0.25 * C2 + 0.25 * C3 + 0.15 * C4),
    subs: [
      { code: "C1", label: "声量份额 SoV", weight: 0.35, score: round1(C1), detail: `品类题口径：本品牌提及 ${self?.mentions ?? 0} 次 / 全部实体 ${competitors.reduce((s, c) => s + c.mentions, 0)} 次` },
      { code: "C2", label: "推荐优先级", weight: 0.25, score: round1(C2), detail: `含竞品的样本 ${compPresent.length} 题，按品牌位次折算` },
      { code: "C3", label: "差异化识别度", weight: 0.25, score: round1(C3), detail: `${mentionedQs.length} 条提及回答中 ${diffHits.length} 条出现资质/型号/卖点等差异化表述` },
      { code: "C4", label: "竞品压制度", weight: 0.15, score: round1(C4), detail: `${openQs.length} 道品类题中 ${oppressed} 道竞品排在品牌前或品牌缺席` },
    ],
  };
  const dimS: AivoDim = {
    code: "S",
    label: "舆情健康",
    weight: 0.2,
    score: round1(0.3 * S1 + 0.3 * S2 + 0.25 * S3 + 0.15 * S4),
    rawScore: round1(0.3 * S1 + 0.3 * S2 + 0.25 * S3 + 0.15 * S4),
    subs: [
      { code: "S1", label: "正向情感占比", weight: 0.3, score: round1(S1), detail: `${mentionedQs.length} 条提及回答：正向 ${pos} / 中性 ${neu} / 负面 ${neg}` },
      { code: "S2", label: "负面议题密度", weight: 0.3, score: round1(S2), detail: neg ? `检出 ${neg} 条含负面词的回答` : "未检出负面议题" },
      { code: "S3", label: "事实准确率", weight: 0.25, score: round1(S3), detail: accuracyAvg === null ? "品牌层无可用校验题" : `品牌层事实准确度 ${accuracyAvg}%` },
      { code: "S4", label: "口径一致性", weight: 0.15, score: round1(S4), detail: conflicted ? `${mentionedQs.length} 条回答中 ${conflicted} 条出现同名实体/近似域名干扰` : "未发现同名实体或近似域名干扰" },
    ],
  };

  const total = round1(0.25 * dimV.score + 0.25 * dimF.score + 0.3 * dimC.score + 0.2 * dimS.score);
  const grade: AivoView["grade"] = total >= 90 ? "优秀" : total >= 75 ? "良好" : total >= 60 ? "及格" : "较差";
  const withCitations = answers.filter((a) => a.citations.length > 0).length;
  const searchedRatio = Math.round(pctOf(withCitations, answered.length));
  const confidence: AivoView["confidence"] = searchedRatio >= 80 ? "高" : searchedRatio >= 50 ? "中" : "低";

  return {
    total,
    grade,
    dims: [dimV, dimF, dimC, dimS],
    confidence,
    searchedRatio,
    recheck: "建议 30 天后复测一次，对比 V1（提及率）与 C1（SoV）判断优化是否生效",
    updatedAt: new Date().toISOString(),
  };
}

const layerOf = (qs: QuestionResult[], t: QType): LayerStat => {
  const arr = qs.filter((q) => q.type === t && q.answered);
  const total = arr.length;
  const h = arr.filter((q) => q.mentioned).length;
  return { total, hit: h, rate: total ? Math.round((h / total) * 1000) / 10 : 0 };
};

function singlePlatformResult(db: DB, a: Answer): { res: PlatformQResult } {
  if (a.error || !a.text) {
    return {
      res: { engineId: a.engineId, answered: false, mentioned: false, rank: null, firstBrand: null, sourceCount: 0, error: a.error },
    };
  }
  // 绝对位次：按回答内全部品牌（本品牌 + 已收录竞品 + 未收录但可识别的品牌）首次出现顺序排序
  const order = buildBrandOrder(a.text, db);
  const selfPos = order.findIndex((e) => e.isSelf);
  return {
    res: {
      engineId: a.engineId,
      answered: true,
      mentioned: selfPos >= 0,
      rank: selfPos >= 0 ? selfPos + 1 : null,
      firstBrand: order[0]?.name ?? null,
      sourceCount: a.citations.length,
    },
  };
}

function buildQuestions(db: DB, answers: Answer[]): QuestionResult[] {
  const grouped = new Map<string, Answer[]>();
  answers.forEach((a) => {
    const arr = grouped.get(a.qid) ?? [];
    arr.push(a);
    grouped.set(a.qid, arr);
  });
  // 按问题方向（品牌认知 → 产品认知 → 场景认知）排序，并给出连续展示序号（不跳号）
  // 品牌题判定：显式标注为品牌题，或问题文本本身已含本品牌词时按品牌题处理，
  // 避免这类回答天然提到本品牌、混入产品/场景层的「无品牌题」后虚高本品牌提及率与声量份额
  return sortQuestionsByDirection(db.questions).map((q, idx) => {
    const seq = idx + 1;
    const type: QType = q.type === "brand" || questionMentionsBrand(q.text, db) ? "brand" : q.type;
    const byPlatform: Record<string, PlatformQResult> = {};
    for (const e of db.engines) {
      byPlatform[e.id] = { engineId: e.id, answered: false, mentioned: false, rank: null, firstBrand: null, sourceCount: 0 };
    }
    let answered = false;
    let bestMentioned: PlatformQResult | null = null;
    let firstAnswered: PlatformQResult | null = null;
    let sourceCount = 0;
    const accs: number[] = [];
    for (const a of grouped.get(q.id) ?? []) {
      const { res } = singlePlatformResult(db, a);
      byPlatform[res.engineId] = res;
      if (!res.answered) continue;
      answered = true;
      if (!firstAnswered) firstAnswered = res;
      if (res.sourceCount > sourceCount) sourceCount = res.sourceCount;
      const acc = type === "brand" ? accuracyOf(q, a.text) : null;
      if (acc !== null) accs.push(acc);
      if (res.mentioned) {
        if (!bestMentioned || (res.rank ?? 99) < (bestMentioned.rank ?? 99)) bestMentioned = res;
      }
    }
    const best = bestMentioned ?? firstAnswered;
    return {
      ...q,
      type,
      seq,
      mentioned: !!bestMentioned,
      rank: bestMentioned?.rank ?? null,
      sourceCount,
      accuracy: accs.length ? Math.round(accs.reduce((s, v) => s + v, 0) / accs.length) : null,
      firstBrand: best?.firstBrand ?? null,
      answered,
      byPlatform,
    };
  });
}

function metricsForScope(
  db: DB,
  brandQs: QuestionResult[],
  openAnswers: Answer[],
  comps: CompetitorSeed[]
): CompetitorMetric[] {
  const base = openAnswers.length || 1;
  const metrics: CompetitorMetric[] = [];
  const allowedCompIds = new Set(comps.map((c) => c.id));
  // 先逐条回答计算「回答内全部品牌顺序」：本组竞品 / 本品牌的名次取其在全部品牌中的绝对位置，
  // 未收录但可识别的品牌同样占据位次（不会因竞品库不全而被忽略）
  const statById = new Map<string, { mentions: number; top: number; rankSum: number }>();
  for (const a of openAnswers) {
    const order = buildBrandOrder(a.text, db);
    order.forEach((e, idx) => {
      if (!e.known || !e.id) return;
      if (e.id !== "self" && !allowedCompIds.has(e.id)) return;
      const cur = statById.get(e.id) ?? { mentions: 0, top: 0, rankSum: 0 };
      cur.mentions += 1;
      if (idx === 0) cur.top += 1;
      cur.rankSum += idx + 1;
      statById.set(e.id, cur);
    });
  }

  const mk = (
    id: string,
    name: string,
    aliases: string[],
    isSelf: boolean,
    origin: "user" | "diagnosis" | "research" = "user",
    note = "",
    productId: string | null = null,
    models?: string[],
    website?: string,
    profileStatus?: "provisional" | "enriched"
  ): CompetitorMetric => {
    const st = statById.get(id) ?? { mentions: 0, top: 0, rankSum: 0 };
    const { mentions, top, rankSum } = st;
    const brandAccs = isSelf ? brandQs.filter((q) => q.type === "brand" && q.accuracy !== null) : [];
    const allAcc = brandAccs.map((q) => q.accuracy!) as number[];
    return {
      id,
      name,
      aliases,
      isSelf,
      origin,
      productId,
      note,
      ...(models?.length ? { models } : {}),
      ...(website ? { website } : {}),
      ...(profileStatus ? { profileStatus } : {}),
      mentionRate: Math.round((mentions / base) * 1000) / 1000,
      topRate: Math.round((top / base) * 1000) / 1000,
      sov: 0,
      avgRank: mentions ? Math.round((rankSum / mentions) * 10) / 10 : 0,
      accuracy: isSelf ? (allAcc.length ? Math.round(allAcc.reduce((s, v) => s + v, 0) / allAcc.length) : null) : null,
      mentions,
    };
  };

  metrics.push(mk("self", `${db.brand.shortName}（本品牌）`, db.brand.aliases, true, "user", ""));
  for (const c of comps) {
    const origin: "user" | "diagnosis" | "research" =
      c.origin === "diagnosis" ? "diagnosis" : c.origin === "research" ? "research" : "user";
    metrics.push(
      mk(c.id, c.name, c.aliases, false, origin, c.note ?? "", c.productId ?? null, c.models, c.website, c.profileStatus)
    );
  }

  // 全量竞品口径：本品牌 + 全部竞品（手动添加与诊断发现合并）共用同一分母
  const allTotal = metrics.reduce((s, m) => s + m.mentions, 0) || 1;
  metrics.forEach((m) => {
    m.sov = Math.round((m.mentions / allTotal) * 1000) / 1000;
  });
  return metrics;
}

/** 全品牌口径（所有无品牌题）的竞品指标，仅用于兼容旧字段 / 词表等 */
function competitorMetrics(db: DB, qs: QuestionResult[], answers: Answer[]): CompetitorMetric[] {
  const openQs = qs.filter((q) => q.type !== "brand" && q.answered);
  const openIds = new Set(openQs.map((q) => q.id));
  const openAnswers = answers.filter((a) => openIds.has(a.qid) && !a.error && a.text?.trim());
  return metricsForScope(db, qs, openAnswers, db.competitors as CompetitorSeed[]);
}

const COV_NORM = (v: unknown) =>
  String(v ?? "")
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\u00a0/g, " ");

/** 竞品识别词（名称 / 别名 / 型号 / 官网），用于信源标题、链接、域名的直接归属 */
function coverageTermsOfCompetitor(c: CompetitorSeed): string[] {
  const set = new Set<string>();
  const push = (raw: unknown) => {
    let t = COV_NORM(raw).trim();
    if (!t || t.length < 2) return;
    if (/^https?:\/\//.test(t)) {
      try {
        const u = new URL(t);
        const host = u.hostname.replace(/^www\./, "").toLowerCase();
        if (host) set.add(host);
      } catch {
        /* ignore */
      }
    }
    set.add(t);
    // 去掉括号说明后的主体名（如「Hillrom（原Hill-Rom）」→「hillrom」）
    const stripped = t.replace(/[（(][^）)]*[）)]/g, " ").replace(/\s+/g, " ").trim();
    if (stripped.length >= 2) set.add(stripped);
    // 括号内补充名（如「飞利浦伟康（Philips Respironics）」→「philips respironics」）
    for (const m of t.matchAll(/[（(]([^）)]+)[）)]/g)) {
      const inner = m[1].trim();
      if (inner.length >= 2) set.add(inner);
    }
    // 斜杠并列写法（如「3M/Solventum」）分别加入
    if (/[/／]/.test(t)) {
      for (const part of t.split(/[/／]/)) {
        const p = part.trim();
        if (p.length >= 2) set.add(p);
      }
    }
  };
  for (const raw of [c.name, ...(c.aliases ?? []), ...(c.models ?? [])]) push(raw);
  if (c.website) push(c.website);
  return Array.from(set).sort((a, b) => b.length - a.length);
}

/** 中标 / 采购 / 合同类记录标题（标题不含品牌时，允许用回答同句的机构锚点 + 品牌词辅助归属） */
const COV_AWARD_TITLE_RE = /中标|成交|采购|招标|合同|议价|谈判|结果公告|结果公示|中选/;
/** 从标题中提取医院 / 机构名称作为锚点（如「玉林市第一人民医院」） */
const COV_ORG_ANCHOR_RE =
  /([\u4e00-\u9fa5]{2,14}?(?:人民医院|中医医院|中心医院|妇幼保健院|附属医院|医院|卫生院|保健院|医学中心|医疗中心|疾控中心|卫生服务中心))/g;

function covOrgAnchors(title: string): string[] {
  const out: string[] = [];
  const re = new RegExp(COV_ORG_ANCHOR_RE.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(title))) {
    if (m[1] && m[1].length >= 4) out.push(COV_NORM(m[1]));
  }
  return Array.from(new Set(out));
}

/**
 * 信源覆盖归属（按信源自身证据判定，不再把整条回答提到的全部竞品连带记入）：
 * 1) 本品牌官网域名 → 只归属本品牌；信源标题 / 链接 / 域名直接包含竞品名称、别名、型号 → 只归属命中的竞品；
 *    信源标题直接包含本品牌事实词 → 归属本品牌（标题同时写多个品牌则各自记入）；
 * 2) 仅本品牌的中标 / 采购 / 合同类记录（标题不含品牌）允许结合引用回答：同一句/同一行同时出现
 *    标题里的医院 / 机构名与本品牌事实词时归属本品牌；这类上下文证据不再用于竞品归属，
 *    且「信息来源 / 参考资料」类汇总行不参与；
 * 3) 其余通用文章、数据平台、检索页等不会因为回答里提到多个品牌而被连带勾选（不记入任何品牌列）。
 */
function coverageOf(db: DB, answers: Answer[], allowedCompIds?: Set<string>): SourceCoverage[] {
  const site = COV_NORM(db.brand.site.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").replace(/^www\./i, ""));
  const isSelfDomain = (domain: string) => {
    const d = COV_NORM(domain).trim().replace(/^www\./, "");
    return !!site && (d === site || d.endsWith(`.${site}`));
  };
  const selfTerms = brandFactTerms(db)
    .map((t) => COV_NORM(t.term).trim())
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length);
  const comps = db.competitors
    .filter((c) => !allowedCompIds || allowedCompIds.has(c.id))
    .map((c) => ({ id: c.id, terms: coverageTermsOfCompetitor(c) }));

  // 引用索引（仅当前统计范围的回答）：用于中标 / 采购记录的上下文归属
  const byUrl = new Map<string, Answer[]>();
  for (const a of answers) {
    if (a.error || !a.text?.trim()) continue;
    for (const c of a.citations ?? []) {
      const u = COV_NORM(String(c.url ?? "").trim());
      if (!u) continue;
      const arr = byUrl.get(u);
      if (arr) {
        if (!arr.includes(a)) arr.push(a);
      } else byUrl.set(u, [a]);
    }
  }
  const segCache = new WeakMap<Answer, string[]>();
  const segsOf = (a: Answer): string[] => {
    let segs = segCache.get(a);
    if (!segs) {
      segs = COV_NORM(a.text ?? "")
        .split(/[\n。；;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      segCache.set(a, segs);
    }
    return segs;
  };

  /** 单条引用的归属判定 */
  const attrCache = new Map<string, { self: boolean; comp: string[] }>();
  const attributeCitation = (title: string, url: string, domain: string) => {
    const key = `${domain}\u0001${url}\u0001${title}`;
    const cached = attrCache.get(key);
    if (cached) return cached;
    const d = COV_NORM(domain).trim().replace(/^www\./, "");
    const titleN = COV_NORM(title);
    const urlN = COV_NORM(url);
    const hay = `${titleN} ${urlN} ${d}`;
    let result: { self: boolean; comp: string[] };
    // 1) 本品牌自有官网域名：只归属本品牌
    if (isSelfDomain(d)) {
      result = { self: true, comp: [] };
    } else {
      // 2) 信源标题 / 链接 / 域名直接包含品牌名、别名、型号、官网等证据
      const selfDirect = selfTerms.some((t) => hay.includes(t));
      const compDirect = comps.filter((c) => c.terms.some((t) => hay.includes(t))).map((c) => c.id);
      if (selfDirect || compDirect.length) {
        result = { self: selfDirect, comp: compDirect };
      } else {
        // 3) 无任何直接品牌信息：仅本品牌的中标 / 采购 / 合同记录结合回答同句的机构锚点归属（竞品不走上下文，避免多勾）
        const anchors = COV_AWARD_TITLE_RE.test(titleN) ? covOrgAnchors(title) : [];
        if (!anchors.length) {
          result = { self: false, comp: [] };
        } else {
          let selfHit = false;
          for (const ca of byUrl.get(urlN) ?? []) {
            for (const seg of segsOf(ca)) {
              // 「主要信息来源：xxx、yyy」这类汇总行同时列多个品牌，不参与归属
              if (/信息来源|数据来源|参考来源|参考资料|资料来源/.test(seg)) continue;
              if (!anchors.some((an) => seg.includes(an))) continue;
              if (!selfHit && selfTerms.some((t) => seg.includes(t))) selfHit = true;
            }
          }
          result = { self: selfHit, comp: [] };
        }
      }
    }
    attrCache.set(key, result);
    return result;
  };

  const cov = new Map<string, SourceCoverage>();
  const touch = (domain: string): SourceCoverage => {
    let cur = cov.get(domain);
    if (!cur) {
      cur = { domain, self: false, comp: {} };
      cov.set(domain, cur);
    }
    return cur;
  };
  for (const a of answers) {
    if (a.error) continue;
    for (const c of a.citations ?? []) {
      const domain = c.domain;
      if (!domain) continue;
      const attr = attributeCitation(String(c.title ?? ""), String(c.url ?? ""), domain);
      if (!attr.self && !attr.comp.length) continue;
      const cur = touch(domain);
      if (attr.self) cur.self = true;
      for (const id of attr.comp) cur.comp[id] = true;
    }
  }
  return Array.from(cov.values())
    .filter((x) => x.self || Object.keys(x.comp).length > 0)
    // 排序权重：品牌自有官网优先露出，其次是覆盖品牌数更多的站点
    .map((x) => ({ ...x, score: (isSelfDomain(x.domain) ? 10 : 0) + (x.self ? 2 : 0) + Object.keys(x.comp).length }))
    .sort((a, b) => b.score - a.score || a.domain.localeCompare(b.domain, "en"))
    .map(({ score, ...rest }) => rest);
}

/**
 * 按产品 / 服务分组：每组只统计绑定该产品/服务的问题与归属于它的竞品，互不混合。
 * answers 可来自单轮次或多轮次合并；多轮时按回答实例（题 × 平台 × 轮）累计。
 */
function competitorGroupsFor(db: DB, qs: QuestionResult[], answers: Answer[]): CompetitorGroup[] {
  const defs: { productId: string | null; productName: string; kind: "product" | "service" | "none" }[] = db.products.map(
    (p) => ({ productId: p.id, productName: p.name || "未命名产品 / 服务", kind: p.kind === "service" ? "service" : "product" })
  );
  // 有未归属竞品时额外给出「未指定产品 / 服务」分组，避免历史数据被丢掉
  if ((db.competitors as CompetitorSeed[]).some((c) => !c.productId)) {
    defs.push({ productId: null, productName: "未指定产品 / 服务", kind: "none" });
  }
  const runById = new Map(db.runs.map((r) => [r.id, r] as const));
  return defs.map((def) => {
    const groupQs = qs.filter((q) => q.type !== "brand" && q.answered && (q.productId ?? null) === def.productId);
    const openIds = new Set(groupQs.map((q) => q.id));
    const groupAnswers = answers.filter((a) => openIds.has(a.qid) && !a.error && a.text?.trim());
    const comps = (db.competitors as CompetitorSeed[]).filter((c) => (c.productId ?? null) === def.productId);
    const metrics = metricsForScope(db, qs, groupAnswers, comps);

    // 统计该组实际纳入的轮次（按时间倒序，含该轮回答数与此轮涉及平台数）
    const roundMap = new Map<string, { runId: string; startedAt: string; answerCount: number; engines: Set<string> }>();
    for (const a of groupAnswers) {
      let cur = roundMap.get(a.runId);
      if (!cur) {
        cur = {
          runId: a.runId,
          startedAt: runById.get(a.runId)?.startedAt ?? "",
          answerCount: 0,
          engines: new Set<string>(),
        };
        roundMap.set(a.runId, cur);
      }
      cur.answerCount++;
      if (a.engineId) cur.engines.add(a.engineId);
    }
    const rounds = Array.from(roundMap.values())
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
      .map((r) => ({
        runId: r.runId,
        startedAt: r.startedAt,
        answerCount: r.answerCount,
        engineCount: r.engines.size,
      }));

    // 全量竞品统一对比：本品牌固定在前，其余竞品默认按当前统计范围内提及次数从高到低排列
    const selfMetric = metrics.filter((m) => m.isSelf);
    const others = metrics
      .filter((m) => !m.isSelf)
      .sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name, "zh-Hans-CN"));
    return {
      ...def,
      questionTotal: groupQs.length,
      answerCount: groupAnswers.length,
      rounds,
      competitors: [...selfMetric, ...others],
      coverage: coverageOf(db, groupAnswers, new Set(comps.map((c) => c.id))),
    };
  });
}

/** 累计口径最多回溯的检测轮次数（近 30 次检测数据） */
const MAX_CUMULATIVE_ROUNDS = 30;

/**
 * 竞品分析的两种统计范围：
 * - latest：本轮（最新一轮）
 * - all：最近 30 个有有效回答的轮次累计（默认，累计数据最多只统计近 30 次检测）
 */
function competitorGroupScopesFor(db: DB): Record<CompetitorScope, CompetitorGroup[]> {
  const runsDesc = [...db.runs].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const validRunIds = new Set<string>();
  for (const a of db.answers) {
    if (!a.error && a.text?.trim()) validRunIds.add(a.runId);
  }
  const answeredRuns = runsDesc.filter((r) => validRunIds.has(r.id));
  const latest = latestRun(db);
  const runIdsOf: Record<CompetitorScope, string[]> = {
    latest: latest ? [latest.id] : [],
    all: answeredRuns.slice(0, MAX_CUMULATIVE_ROUNDS).map((r) => r.id),
  };
  const build = (ids: string[]): CompetitorGroup[] => {
    const idSet = new Set(ids);
    const ans = db.answers.filter((a) => idSet.has(a.runId));
    const qs = buildQuestions(db, ans);
    return competitorGroupsFor(db, qs, ans);
  };
  const out = {} as Record<CompetitorScope, CompetitorGroup[]>;
  (Object.keys(runIdsOf) as CompetitorScope[]).forEach((scope) => {
    out[scope] = build(runIdsOf[scope]);
  });
  return out;
}

/** 若「本轮」走的是最新一轮，返回最新一轮的运行 id；否则返回指定的那一轮 */
function analysisScopesFor(db: DB, anchorRunId: string | null): Record<AnalysisScope, AnalysisScopeView> {
  const runsDesc = [...db.runs].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const validRunIds = new Set<string>();
  for (const a of db.answers) {
    if (!a.error && a.text?.trim()) validRunIds.add(a.runId);
  }
  const latestId = anchorRunId ?? runsDesc[0]?.id ?? null;
  const anchorIdx = latestId ? runsDesc.findIndex((r) => r.id === latestId) : 0;
  const anchorWindow = anchorIdx >= 0 ? runsDesc.slice(anchorIdx) : runsDesc;
  const answeredWindow = anchorWindow.filter((r) => validRunIds.has(r.id));
  const runIdsOf: Record<AnalysisScope, string[]> = {
    latest: latestId && validRunIds.has(latestId) ? [latestId] : [],
    all: answeredWindow.slice(0, MAX_CUMULATIVE_ROUNDS).map((r) => r.id),
  };
  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const topOf = (m: Map<string, number>): { name: string; count: number } | null => {
    let best: { name: string; count: number } | null = null;
    m.forEach((count, name) => {
      if (!best || count > best.count) best = { name, count };
    });
    return best;
  };
  interface Agg {
    answered: number;
    mentioned: number;
    top: number;
    rankSum: number;
    rankCount: number;
    bestRank: number | null;
    brandCount: Map<string, number>;
  }
  const newAgg = (): Agg => ({ answered: 0, mentioned: 0, top: 0, rankSum: 0, rankCount: 0, bestRank: null, brandCount: new Map() });
  const addTo = (agg: Agg, res: PlatformQResult) => {
    if (!res.answered) return;
    agg.answered += 1;
    if (res.mentioned) {
      agg.mentioned += 1;
      if (res.rank === 1) agg.top += 1;
      if (res.rank) {
        agg.rankSum += res.rank;
        agg.rankCount += 1;
        if (agg.bestRank === null || res.rank < agg.bestRank) agg.bestRank = res.rank;
      }
    }
    if (res.firstBrand) agg.brandCount.set(res.firstBrand, (agg.brandCount.get(res.firstBrand) ?? 0) + 1);
  };
  const engineIds = new Set(db.engines.map((e) => e.id));
  const effTypeOf = new Map(db.questions.map((q) => [q.id, q.type === "brand" || questionMentionsBrand(q.text, db) ? ("brand" as QType) : q.type] as const));

  const build = (scope: AnalysisScope, ids: string[]): AnalysisScopeView => {
    const idSet = new Set(ids);
    const ans = db.answers.filter((a) => idSet.has(a.runId) && !a.error && a.text?.trim() && engineIds.has(a.engineId));
    const pAgg = new Map<string, Agg>();
    const qAgg = new Map<string, Agg>();
    const qPlatAgg = new Map<string, Map<string, Agg>>();
    const engineRounds = new Map<string, Set<string>>();
    const accs = new Map<string, number[]>();
    for (const a of ans) {
      const { res } = singlePlatformResult(db, a);
      if (!res.answered) continue;
      let pa = pAgg.get(a.engineId);
      if (!pa) {
        pa = newAgg();
        pAgg.set(a.engineId, pa);
      }
      addTo(pa, res);
      let er = engineRounds.get(a.engineId);
      if (!er) {
        er = new Set();
        engineRounds.set(a.engineId, er);
      }
      er.add(a.runId);
      let qa = qAgg.get(a.qid);
      if (!qa) {
        qa = newAgg();
        qAgg.set(a.qid, qa);
      }
      addTo(qa, res);
      let pm = qPlatAgg.get(a.qid);
      if (!pm) {
        pm = new Map();
        qPlatAgg.set(a.qid, pm);
      }
      let ca = pm.get(a.engineId);
      if (!ca) {
        ca = newAgg();
        pm.set(a.engineId, ca);
      }
      addTo(ca, res);
      if (effTypeOf.get(a.qid) === "brand") {
        const qSeed = db.questions.find((x) => x.id === a.qid);
        const acc = qSeed ? accuracyOf(qSeed, a.text) : null;
        if (acc !== null) {
          const list = accs.get(a.qid) ?? [];
          list.push(acc);
          accs.set(a.qid, list);
        }
      }
    }

    const platforms: Record<string, AnalysisPlatformStat> = {};
    for (const e of db.engines) {
      const pa = pAgg.get(e.id) ?? newAgg();
      const tb = topOf(pa.brandCount);
      platforms[e.id] = {
        id: e.id,
        answered: pa.answered,
        mentioned: pa.mentioned,
        mentionRate: pct(pa.mentioned, pa.answered),
        top: pa.top,
        topRate: pct(pa.top, pa.answered),
        avgRank: pa.rankCount ? round1(pa.rankSum / pa.rankCount) : 0,
        rankCount: pa.rankCount,
        topBrand: tb?.name ?? null,
        topBrandCount: tb?.count ?? 0,
        topBrandRate: pct(tb?.count ?? 0, pa.answered),
        rounds: engineRounds.get(e.id)?.size ?? 0,
      };
    }

    const questions: Record<string, AnalysisQuestionRow> = {};
    for (const q of db.questions) {
      const qa = qAgg.get(q.id);
      const pm = qPlatAgg.get(q.id);
      const tb = qa ? topOf(qa.brandCount) : null;
      const byPlatform: Record<string, AnalysisCell> = {};
      for (const e of db.engines) {
        const ca = pm?.get(e.id);
        const ctb = ca ? topOf(ca.brandCount) : null;
        byPlatform[e.id] = {
          answered: ca?.answered ?? 0,
          mentioned: ca?.mentioned ?? 0,
          avgRank: ca && ca.rankCount ? round1(ca.rankSum / ca.rankCount) : null,
          rankCount: ca?.rankCount ?? 0,
          firstBrand: ctb?.name ?? null,
          firstBrandRate: ca ? pct(ctb?.count ?? 0, ca.answered) : 0,
        };
      }
      const al = accs.get(q.id) ?? [];
      questions[q.id] = {
        mentioned: (qa?.mentioned ?? 0) > 0,
        mentionedCount: qa?.mentioned ?? 0,
        answered: qa?.answered ?? 0,
        avgRank: qa && qa.rankCount ? round1(qa.rankSum / qa.rankCount) : null,
        firstBrand: tb?.name ?? null,
        firstBrandRate: qa ? pct(tb?.count ?? 0, qa.answered) : 0,
        accuracy: al.length ? Math.round(al.reduce((s, v) => s + v, 0) / al.length) : null,
        byPlatform,
      };
    }

    // 题目级汇总：已回填题数、被提及题数、首推题数（任一回帖位次 #1）、题级平均位次（取各题最佳位次）
    let total = 0;
    let hit = 0;
    let topQuestions = 0;
    let mentionedInstances = 0;
    let answerInstances = 0;
    let bestRankSum = 0;
    let bestRankCount = 0;
    const overallBrands = new Map<string, number>();
    for (const a of ans) {
      const { res } = singlePlatformResult(db, a);
      if (res.firstBrand) overallBrands.set(res.firstBrand, (overallBrands.get(res.firstBrand) ?? 0) + 1);
    }
    for (const q of db.questions) {
      const qa = qAgg.get(q.id);
      if (!qa || qa.answered === 0) continue;
      total += 1;
      answerInstances += qa.answered;
      mentionedInstances += qa.mentioned;
      if (qa.mentioned > 0) {
        hit += 1;
        if (qa.bestRank !== null) {
          bestRankSum += qa.bestRank;
          bestRankCount += 1;
          if (qa.bestRank === 1) topQuestions += 1;
        }
      }
    }
    const overallBrand = topOf(overallBrands);
    return {
      scope,
      runIds: ids,
      rounds: ids.length,
      questionCount: total,
      answerCount: answerInstances,
      platforms,
      questions,
      overall: {
        total,
        hit,
        mentioned: mentionedInstances,
        rate: pct(hit, total),
        avgRank: bestRankCount ? round1(bestRankSum / bestRankCount) : 0,
        topQuestions,
        topRate: pct(topQuestions, total),
        topBrand: overallBrand?.name ?? null,
        topBrandRate: pct(overallBrand?.count ?? 0, answerInstances),
      },
    };
  };

  const out = {} as Record<AnalysisScope, AnalysisScopeView>;
  (Object.keys(runIdsOf) as AnalysisScope[]).forEach((scope) => {
    out[scope] = build(scope, runIdsOf[scope]);
  });
  return out;
}

function statsFor(db: DB, run: Run, allAnswers: Answer[]): RunStats {
  const answers = allAnswers.filter((a) => a.runId === run.id);
  const qs = buildQuestions(db, answers);
  const layers = {
    brand: layerOf(qs, "brand"),
    product: layerOf(qs, "product"),
    scene: layerOf(qs, "scene"),
    overall: { total: 0, hit: 0, rate: 0 },
  };
  layers.overall = {
    total: layers.brand.total + layers.product.total + layers.scene.total,
    hit: layers.brand.hit + layers.product.hit + layers.scene.hit,
    rate: 0,
  };
  layers.overall.rate = layers.overall.total
    ? Math.round((layers.overall.hit / layers.overall.total) * 1000) / 10
    : 0;

  const competitors = competitorMetrics(db, qs, answers);
  const accs = qs.filter((q) => q.accuracy !== null).map((q) => q.accuracy!) as number[];
  const accuracyAvg = accs.length ? Math.round(accs.reduce((s, v) => s + v, 0) / accs.length) : null;

  const own = db.brand.site.replace(/^www\./, "");
  let officialExposure = 0;
  const urlSet = new Set<string>();
  for (const a of answers) {
    for (const c of a.citations) {
      urlSet.add(c.url);
      if (c.domain === own || c.domain.endsWith(`.${own}`)) officialExposure++;
    }
  }

  const aivo = computeAivo(db, qs, answers, competitors, accuracyAvg);

  return {
    run,
    answers,
    layers,
    competitors,
    accuracyAvg,
    officialExposure,
    sourceCount: urlSet.size,
    index: aivo?.total ?? null,
    aivo,
  };
}

interface UrlEngineHit {
  hits: number;
  lastHitAt: string;
  runs: Set<string>;
  qids: Set<string>;
}

interface UrlHitAgg {
  byEngine: Map<string, UrlEngineHit>;
  title: string;
  domain: string;
  firstSeen: string;
  lastHitAt: string;
}

/** 从当前有效回答实时汇总每个信源 URL 在各平台的命中次数、最近命中时间、轮次与题目 */
function collectSourceHits(db: DB, allowedIds: Set<string>): Map<string, UrlHitAgg> {
  const map = new Map<string, UrlHitAgg>();
  for (const a of db.answers) {
    if (a.error || !a.text?.trim()) continue;
    if (!allowedIds.has(a.engineId)) continue;
    for (const c of a.citations ?? []) {
      const url = String(c.url ?? "").trim();
      if (!url) continue;
      const domain = String(c.domain ?? "").trim() || domainOf(url);
      let item = map.get(url);
      if (!item) {
        item = {
          byEngine: new Map(),
          title: String(c.title ?? "").trim(),
          domain,
          firstSeen: a.createdAt,
          lastHitAt: "",
        };
        map.set(url, item);
      }
      if (!item.title && c.title) item.title = String(c.title).trim();
      if (!item.domain && domain) item.domain = domain;
      if (a.createdAt && (!item.firstSeen || a.createdAt < item.firstSeen)) item.firstSeen = a.createdAt;
      if (a.createdAt && a.createdAt > item.lastHitAt) item.lastHitAt = a.createdAt;
      let st = item.byEngine.get(a.engineId);
      if (!st) {
        st = { hits: 0, lastHitAt: "", runs: new Set(), qids: new Set() };
        item.byEngine.set(a.engineId, st);
      }
      st.hits += 1;
      if (a.createdAt && a.createdAt > st.lastHitAt) st.lastHitAt = a.createdAt;
      st.runs.add(a.runId);
      st.qids.add(a.qid);
    }
  }
  return map;
}

/** 平台信源偏好：按当前已启用且已配置的平台实时统计信源类型、头部域名与命中本品牌回答的引用占比 */
function platformSourcePrefsFor(db: DB, engines: EngineConfig[]): PlatformSourcePref[] {
  const selfTerms = selfTermsOf(db)
    .map((t) => String(t ?? "").trim().toLowerCase())
    .filter((t) => t.length >= 2);
  return engines.map((e) => {
    const answers = db.answers.filter((a) => a.engineId === e.id && !a.error && !!a.text?.trim());
    const urls = new Set<string>();
    const domains = new Map<string, number>();
    const kinds = new Map<string, number>();
    let citationCount = 0;
    let brandHitCitations = 0;
    let lastHitAt = "";
    for (const a of answers) {
      const lower = String(a.text ?? "").toLowerCase();
      const mentioned = selfTerms.some((t) => lower.includes(t));
      for (const c of a.citations ?? []) {
        const url = String(c.url ?? "").trim();
        const domain = String(c.domain ?? "").trim() || domainOf(url);
        if (!url && !domain) continue;
        citationCount += 1;
        if (url) urls.add(url);
        if (domain) {
          domains.set(domain, (domains.get(domain) ?? 0) + 1);
          const baseKind = classifyDomain(domain, db.brand.site);
          const kind =
            baseKind === "媒体" && competitorOfficialSiteEvidence(db, { title: String(c.title ?? ""), url, domain })
              ? "官网"
              : baseKind;
          kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
        }
        if (mentioned) brandHitCitations += 1;
        if (a.createdAt && a.createdAt > lastHitAt) lastHitAt = a.createdAt;
      }
    }
    const share = (n: number) => (citationCount ? Math.round((n / citationCount) * 1000) / 10 : 0);
    const domainList = Array.from(domains.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const kindList = Array.from(kinds.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const topDomains = domainList.slice(0, 5).map(([domain, hits]) => ({ domain, hits, share: share(hits) }));
    const kindMix = kindList.map(([kind, hits]) => ({ kind, hits, share: share(hits) }));
    const brandHitShare = share(brandHitCitations);
    const summary = !answers.length
      ? "暂无该平台的诊断回答"
      : !citationCount
        ? `${answers.length} 条回答暂未产生引用信源（可能未开启联网检索）`
        : `${kindMix
            .slice(0, 2)
            .map((k) => `${k.kind} ${k.share}%`)
            .join(" / ")}为主${
            topDomains[0] ? ` · 最常引用 ${topDomains[0].domain}（${topDomains[0].share}%）` : ""
          } · 命中本品牌回答的引用占 ${brandHitShare}%`;
    return {
      engineId: e.id,
      name: e.name,
      short: deriveShort(e.name),
      vendor: vendorOf(e),
      model: e.model,
      answerCount: answers.length,
      citationCount,
      uniqueSources: urls.size,
      uniqueDomains: domains.size,
      brandHitCitations,
      brandHitShare,
      lastHitAt,
      topDomains,
      kindMix,
      summary,
    };
  });
}

/**
 * 下发给前端的诊断任务信息：采集失败只保留「失败」状态与平台标识，
 * 不携带具体错误标签 / 报错内容（详情只记录在后台 .data/engine-error.log）。
 */
function publicRun(r: Run): Run {
  const errs = r.engineErrors;
  if (!errs) return r;
  const clean: NonNullable<Run["engineErrors"]> = {};
  for (const [id, info] of Object.entries(errs)) {
    clean[id] = { category: info.category, label: "采集失败", message: "", at: info.at };
  }
  return { ...r, engineErrors: clean, error: r.error ? "平台采集失败，请联系服务商解决" : r.error };
}

export function buildState(dbRaw: DB, requestedRunId?: string | null): StateView {
  // 平台启用开关（同平台互斥，只认生效的启用通道）：停用的平台在分析视图中整体剔除（不显示、不统计、不引用其历史回答）
  const activePlatforms = enabledEngines(dbRaw);
  const allowedIds = new Set(activePlatforms.map((e) => e.id));
  // 本轮发生致命异常并被中止的平台（预算不足 / 配置错误等）：整平台回答一律剔除，不计入任何统计（含部分已成功回答）
  const failedEngineByRun = new Map<string, Set<string>>();
  for (const r of dbRaw.runs) {
    const ids = r.engineErrors ? Object.keys(r.engineErrors) : [];
    if (ids.length) failedEngineByRun.set(r.id, new Set(ids));
  }
  const db: DB = {
    ...dbRaw,
    answers: dbRaw.answers.filter(
      (a) => allowedIds.has(a.engineId) && !failedEngineByRun.get(a.runId)?.has(a.engineId)
    ),
  };
  // 可查看指定历史任务；未指定或找不到时回落到最近一轮
  const latest = latestRun(db);
  const run = (requestedRunId ? db.runs.find((r) => r.id === requestedRunId) : undefined) ?? latest;
  const questions = buildQuestions(db, run ? db.answers.filter((a) => a.runId === run.id) : []);
  const stats = run ? statsFor(db, run, db.answers) : null;
  // 竞品分析按轮次范围分别计算（本轮 / 最近 30 轮累计），默认展示最近 30 轮累计
  const competitorGroupScopes = competitorGroupScopesFor(db);
  const competitorGroups = competitorGroupScopes.all;
  // 可见度分析按轮次范围分别计算（本轮 / 最近 30 轮累计）；查看历史任务时以该轮为锚点
  const analysisScopes = analysisScopesFor(db, run?.id ?? null);

  // 平台信源偏好：按设置中启用且已配置的平台，随时从有效回答的引用实时汇总
  const platformSourcePrefs = platformSourcePrefsFor(db, activePlatforms);

  // 信源资产：归档保留首次收录等元信息；命中次数 / 最近命中日期 / 平台分布按当前启用平台的有效回答实时重算
  const archive = Array.isArray(db.sources) && db.sources.length ? db.sources : rebuildSourcesFromAnswers(db);
  const archiveByUrl = new Map(archive.map((r) => [r.url, r] as const));
  const hitAgg = collectSourceHits(db, allowedIds);
  const ownSite = db.brand.site.replace(/^www\./, "");
  const sources: SourceItem[] = Array.from(hitAgg.entries())
    .map(([url, agg]) => {
      const engineEntries = Array.from(agg.byEngine.entries()).filter(([id]) => allowedIds.has(id));
      if (!engineEntries.length) return null;
      const rec = archiveByUrl.get(url);
      const domain = (rec?.domain ?? "").trim() || agg.domain || domainOf(url);
      if (!domain) return null;
      const title = (rec?.title ?? "").trim() || agg.title || domain;
      // 自动梳理：标题/链接/域名命中品牌事实、中标记录上下文、官方自媒体 → 自身资产；手动修改优先
      const own = resolveSourceOwnership(db, { title, url, domain, manualSelf: rec?.manualSelf });
      // 非自身资产中能判定为竞品官网的，也归类到「官网」类型（在非自身资产下筛选官网时可见）
      const baseKind = rec?.kind || classifyDomain(domain, db.brand.site);
      const kind =
        own.nonSelf && competitorOfficialSiteEvidence(db, { title, url, domain }) ? "官网" : baseKind;
      const platformHits: Record<string, SourcePlatformHit> = {};
      const allQids = new Set<string>();
      const allRuns = new Set<string>();
      let hits = 0;
      let lastHitAt = "";
      for (const [engineId, st] of engineEntries) {
        platformHits[engineId] = {
          hits: st.hits,
          lastHitAt: st.lastHitAt,
          runs: st.runs.size,
          qids: Array.from(st.qids),
        };
        hits += st.hits;
        if (st.lastHitAt > lastHitAt) lastHitAt = st.lastHitAt;
        for (const q of st.qids) allQids.add(q);
        for (const r of st.runs) allRuns.add(r);
      }
      const firstSeen =
        [rec?.firstSeen, agg.firstSeen].filter((x): x is string => !!x).sort()[0] ?? lastHitAt;
      const item: SourceItem = {
        id: `s_${url}`,
        url,
        domain,
        title,
        kind,
        official: rec?.official === true || domain === ownSite || domain.endsWith(`.${ownSite}`),
        hits,
        qids: Array.from(allQids),
        dates: (lastHitAt || firstSeen).slice(0, 10),
        firstSeen,
        lastSeen: lastHitAt,
        runs: allRuns.size,
        engines: engineEntries.map(([id]) => id),
        platformHits,
        nonSelf: own.nonSelf,
        autoSelf: own.autoSelf,
        selfTerms: own.terms,
        selfVia: own.via,
        manualSelf: own.manualSelf,
        engine: engineEntries[0][0],
      };
      return item;
    })
    .filter((s): s is SourceItem => s !== null)
    // 按命中引用次数从高到低排序；次数相同按最近命中时间倒序
    .sort(
      (a, b) =>
        b.hits - a.hits ||
        (a.lastSeen === b.lastSeen ? 0 : (a.lastSeen ?? "") < (b.lastSeen ?? "") ? 1 : -1) ||
        a.title.localeCompare(b.title, "zh-Hans-CN")
    );

  // 趋势：按 run 聚合
  const trend: TrendPoint[] = [];
  const sortedRuns = [...db.runs].sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
  for (const r of sortedRuns) {
    const st = statsFor(db, r, db.answers);
    if (st.answers.length === 0) continue;
    trend.push({
      at: r.startedAt,
      period: fmtCST(r.startedAt).slice(0, 10),
      index: st.index ?? 0,
      mentionRate: st.layers.overall.rate,
      sourceCount: new Set(st.answers.flatMap((a) => a.citations.map((c) => c.url))).size,
      officialExposure: st.officialExposure,
    });
  }

  // 问答快照
  const snapshots: Snapshot[] = [];
  if (run) {
    for (const a of db.answers.filter((x) => x.runId === run.id)) {
      if (a.error) continue;
      const q = questions.find((x) => x.id === a.qid);
      if (!q) continue;
      const eng = db.engines.find((e) => e.id === a.engineId);
      const pres = q.byPlatform[a.engineId];
      const order = buildBrandOrder(a.text, db).map(({ name, isSelf, known, index }) => ({ name, isSelf, known, index }));
      snapshots.push({
        id: a.id,
        qid: a.qid,
        engineId: a.engineId,
        engineName: eng?.name ?? a.engineId,
        seq: q.seq,
        type: q.type,
        question: q.text,
        engine: eng?.name ?? run.model,
        at: fmtCST(a.createdAt),
        mentioned: pres?.mentioned ?? false,
        rank: pres?.rank ?? null,
        brandOrder: order,
        answer: a.text,
        cited: a.citations.map((c) => c.domain),
        citations: a.citations.map((c) => ({ url: c.url, title: c.title, domain: c.domain })),
        accuracy: q.type === "brand" ? accuracyOf(q, a.text) : null,
        productId: q.productId ?? null,
        productName: q.productId
          ? q.productId === BRAND_BIND_ID
            ? `品牌 · ${db.brand.shortName || db.brand.name || "本品牌"}`
            : db.products.find((p) => p.id === q.productId)?.name ?? null
          : null,
      });
    }
    snapshots.sort((a, b) => (a.at < b.at ? 1 : -1));
  }

  // 事实校验表：由结构化知识库实时派生，AI 准确度来自对应的品牌层校验题
  const derived = deriveFacts(db);
  const facts = derived.map((f) => {
    const q = f.checkQid ? questions.find((x) => x.id === f.checkQid) : null;
    return { ...f, aiAcc: q?.answered ? q.accuracy : null };
  });
  const kb = kbStats(derived);

  const answers = run ? db.answers.filter((a) => a.runId === run.id) : [];

  // 信源覆盖差异：按答案级归属（该答案提及了谁，引用就记给谁）
  const coverage = coverageOf(db, answers);

  // 平台配置与最近一轮各平台可见度统计（提及率 / 平均位次 / 首位率）
  const runEngineIds = new Set(run ? run.engineIds ?? [run.engineId] : []);
  const runAnswers = run ? db.answers.filter((a) => a.runId === run.id) : [];
  const enabledQs = db.questions.filter((q) => q.enabled).length;
  // 全部引擎（含停用与同平台的另一条通道）：设置页需要逐行展示开关；分析页只消费 enabled 的平台
  const platforms: PlatformView[] = db.engines.map((eng) => {
    const def = PLATFORM_MAP[eng.id];
    const name = String(eng.name || def?.name || eng.id).trim();
    const model = String(eng.model || def?.defaultModel || "").trim();
    const key = engineKey(db, eng);
    const configured = !!key;
    // 未配置 Key 的平台自动视为关闭启用；已配置平台可手动关闭
    const enabled = configured && eng.enabled !== false;
    const error = run?.engineErrors?.[eng.id] ?? null;
    const inRun =
      enabled && configured && !error && runEngineIds.has(eng.id) && runAnswers.some((a) => a.engineId === eng.id);
    let answered = 0;
    let mentioned = 0;
    let top = 0;
    let rankSum = 0;
    let rankCount = 0;
    const brandCount = new Map<string, number>();
    if (run && inRun) {
      for (const q of questions) {
        const r = q.byPlatform[eng.id];
        if (!r || !r.answered) continue;
        answered++;
        if (r.mentioned) {
          mentioned++;
          if (r.rank === 1) top++;
          if (r.rank) {
            rankSum += r.rank;
            rankCount++;
          }
        }
        if (r.firstBrand) brandCount.set(r.firstBrand, (brandCount.get(r.firstBrand) ?? 0) + 1);
      }
    }
    let topBrand: string | null = null;
    let topBrandN = 0;
    brandCount.forEach((n, name) => {
      if (n > topBrandN) {
        topBrand = name;
        topBrandN = n;
      }
    });
    return {
      id: eng.id,
      name,
      short: String(eng.short || def?.short || deriveShort(name)).trim(),
      protocol: def?.protocol ?? gatewayProtocol(eng) ?? (eng.provider === "ark" ? "Responses API + web_search" : "OpenAI 兼容"),
      provider: eng.provider,
      enabled,
      vendor: vendorOf(eng),
      gateway: gatewayOf(eng),
      model,
      baseUrl:
        eng.baseUrl ||
        def?.baseUrl ||
        (eng.provider === "ark" ? normalizeBaseUrl(db.settings.arkBaseUrl) : gatewayBaseUrl(eng) || ""),
      search: eng.search,
      configured,
      keySource: engineKeySource(db, eng),
      keyMask: maskKey(key),
      inRun,
      error,
      total: enabledQs,
      answered,
      mentioned,
      mentionRate: answered ? Math.round((mentioned / answered) * 1000) / 10 : 0,
      topRate: answered ? Math.round((top / answered) * 1000) / 10 : 0,
      avgRank: rankCount ? Math.round((rankSum / rankCount) * 10) / 10 : 0,
      topBrand,
    };
  });
  const primaryEngine = db.engines.find((e) => e.id === "ark-doubao") ?? db.engines[0] ?? null;
  const primaryKey = primaryEngine ? engineKey(db, primaryEngine) : "";

  const words = Array.from(
    new Set([
      ...db.brand.aliases,
      ...db.products.map((p) => p.name),
      ...db.products.flatMap((p) => p.aliases ?? []),
      ...db.products.flatMap((p) => p.models ?? []),
      ...db.competitors.flatMap((c) => [c.name, ...(c.aliases ?? [])]),
    ])
  );
  const totalTokens = answers.reduce(
    (s, a) => ({
      input: s.input + (a.usage?.input ?? 0),
      output: s.output + (a.usage?.output ?? 0),
      search: s.search + (a.usage?.search ?? 0),
    }),
    { input: 0, output: 0, search: 0 }
  );
  const cost =
    (totalTokens.input * db.settings.priceIn + totalTokens.output * db.settings.priceOut) / 1_000_000;

  return {
    brand: db.brand,
    coverage,
    brandFacts: facts,
    contacts: db.contacts,
    products: db.products.map((p) => ({
      ...p,
      specCount: p.specs?.length ?? 0,
      questionCount: db.questions.filter((q) => q.productId === p.id).length,
    })),
    kbGroups: kb.groups,
    competitors: stats ? stats.competitors : emptyCompetitors(db),
    competitorCandidates: db.competitorCandidates ?? [],
    competitorGroups,
    competitorGroupScopes,
    analysisScopes,
    questions,
    kpi: {
      sources: sources.length,
      questions: db.questions.filter((q) => q.enabled).length,
      officialExposure: stats?.officialExposure ?? 0,
      leads: 0,
      trainingWords: words.length,
      platforms: platforms.filter((p) => p.enabled && p.configured).length,
    },
    trend,
    sources,
    platformSourcePrefs,
    snapshots,
    run: run ? publicRun(run) : null,
    runs: sortedRuns.map(publicRun),
    layers: stats
      ? stats.layers
      : {
          brand: { total: 0, hit: 0, rate: 0 },
          product: { total: 0, hit: 0, rate: 0 },
          scene: { total: 0, hit: 0, rate: 0 },
          overall: { total: 0, hit: 0, rate: 0 },
        },
    index: stats?.index ?? null,
    aivo: stats?.aivo ?? null,
    siteAudit: db.siteAudit ?? null,
    accuracyAvg: stats?.accuracyAvg ?? null,
    kbCompleteness: kb.pct,
    words,
    engine: primaryEngine,
    platforms,
    mergedEngines: [],
    hasKey: !!primaryKey,
    keyMask: maskKey(primaryKey),
    settings: {
      concurrency: db.settings.concurrency,
      temperature: db.settings.temperature,
      samples: db.settings.samples,
      priceIn: db.settings.priceIn,
      priceOut: db.settings.priceOut,
      arkBaseUrl: normalizeBaseUrl(db.settings.arkBaseUrl),
      platformKeys: Object.fromEntries(
        platforms
          .filter((p) => p.provider !== "ark" && p.configured)
          .map((p) => [p.id, p.keyMask])
      ),
      questionEditLocked: db.settings.questionEditLocked === true,
    },
    questionEditLocked: isQuestionEditLocked(db),
    totalTokens,
    cost: Math.round(cost * 100) / 100,
    pending: db.questions.filter((q) => q.enabled && !questions.find((x) => x.id === q.id)?.answered).length,
  };
}

function emptyCompetitors(db: DB): CompetitorMetric[] {
  return [
    { id: "self", name: `${db.brand.shortName}（本品牌）`, aliases: db.brand.aliases, isSelf: true, origin: "user" as const, note: "" },
    ...db.competitors.map((c) => ({
      id: c.id,
      name: c.name,
      aliases: c.aliases,
      isSelf: false,
      origin: (c.origin === "diagnosis" ? "diagnosis" : "user") as "user" | "diagnosis",
      note: c.note ?? "",
    })),
  ].map((m) => ({
    ...m,
    mentionRate: 0,
    topRate: 0,
    sov: 0,
    avgRank: 0,
    accuracy: null,
    mentions: 0,
  }));
}
