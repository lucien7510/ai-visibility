import type { FactRow, KbGroupStat } from "./kb";
import type {
  Answer,
  Brand,
  ContactItem,
  CompetitorCandidate,
  CompetitorSeed,
  DB,
  EngineConfig,
  EngineErrorInfo,
  Product,
  QType,
  QuestionSeed,
  Run,
  SiteAudit,
} from "./types";

/** 同一题在单个平台上的结果 */
export interface PlatformQResult {
  engineId: string;
  answered: boolean;
  mentioned: boolean;
  rank: number | null;
  /** 该平台上排在最前的品牌（本品牌或竞品） */
  firstBrand: string | null;
  sourceCount: number;
  error?: string;
}

export interface QuestionResult extends QuestionSeed {
  /** 展示序号：按问题方向排序后从 1 连续编号（不跳号） */
  seq: number;
  mentioned: boolean;
  rank: number | null;
  sourceCount: number;
  accuracy: number | null;
  /** 首推品牌：该题回答中最先出现的品牌（本品牌或竞品） */
  firstBrand: string | null;
  answered: boolean;
  /** 分平台结果：key 为平台 id（含未配置平台，answered=false） */
  byPlatform: Record<string, PlatformQResult>;
}

export interface CompetitorMetric {
  id: string;
  name: string;
  aliases: string[];
  isSelf: boolean;
  /** 来源：user=用户设定；diagnosis=诊断回答识别；research=诊断前竞品调研补充 */
  origin?: "user" | "diagnosis" | "research";
  /** 所属产品 / 服务 id；null 表示未指定 */
  productId?: string | null;
  /** 竞品备注（定位、主打产品、优劣势等） */
  note?: string;
  /** 调研补全的代表型号 / 官网 */
  models?: string[];
  website?: string;
  profileStatus?: "provisional" | "enriched";
  mentionRate: number;
  topRate: number;
  sov: number;
  avgRank: number;
  accuracy: number | null;
  mentions: number;
}

/** 竞品分析统计范围：latest=本轮；all=最近 30 轮累计（默认，最多回溯 30 个有效轮次） */
export type CompetitorScope = "latest" | "all";

/** 可见度分析统计范围：latest=本轮；all=最近 30 轮累计（默认） */
export type AnalysisScope = "latest" | "all";

/** 可见度分析：单平台在某统计范围内的聚合统计（按回答实例 = 题 × 平台 × 轮累计） */
export interface AnalysisPlatformStat {
  id: string;
  /** 有效回答实例数 */
  answered: number;
  /** 累计提及次数 */
  mentioned: number;
  /** 提及率（0–100） */
  mentionRate: number;
  /** 本品牌位次 #1 的次数（首位推荐） */
  top: number;
  /** 首位推荐率（0–100） */
  topRate: number;
  /** 平均位次（仅统计被提及的回答实例） */
  avgRank: number;
  rankCount: number;
  /** 首推品牌（出现次数最多）及其首推率（0–100） */
  topBrand: string | null;
  topBrandCount: number;
  topBrandRate: number;
  /** 纳入统计的轮次数 */
  rounds: number;
}

/** 可见度分析：某道题在某平台上的聚合结果 */
export interface AnalysisCell {
  answered: number;
  mentioned: number;
  avgRank: number | null;
  rankCount: number;
  firstBrand: string | null;
  firstBrandRate: number;
}

/** 可见度分析：某道题在统计范围内的聚合结果 */
export interface AnalysisQuestionRow {
  mentioned: boolean;
  mentionedCount: number;
  answered: number;
  avgRank: number | null;
  firstBrand: string | null;
  firstBrandRate: number;
  accuracy: number | null;
  byPlatform: Record<string, AnalysisCell>;
}

/** 可见度分析某统计范围下的全部聚合数据 */
export interface AnalysisScopeView {
  scope: AnalysisScope;
  /** 纳入统计的轮次（按时间倒序） */
  runIds: string[];
  rounds: number;
  /** 纳入统计的题数（至少有一条有效回答） */
  questionCount: number;
  /** 有效回答实例数（题 × 平台 × 轮） */
  answerCount: number;
  platforms: Record<string, AnalysisPlatformStat>;
  questions: Record<string, AnalysisQuestionRow>;
  overall: {
    total: number;
    hit: number;
    mentioned: number;
    rate: number;
    avgRank: number;
    topQuestions: number;
    topRate: number;
    topBrand: string | null;
    topBrandRate: number;
  };
}

/** 竞品分组里纳入统计的轮次概要 */
export interface CompetitorRoundInfo {
  runId: string;
  startedAt: string;
  /** 该轮在该产品/服务下纳入的无品牌回答数 */
  answerCount: number;
  /** 该轮贡献回答的平台数 */
  engineCount: number;
}

/** 按产品 / 服务分组的竞品对比数据（每个产品/服务单独一组，互不混合） */
export interface CompetitorGroup {
  productId: string | null;
  productName: string;
  kind: "product" | "service" | "none";
  /** 该分组下已回填的无品牌题数（按题去重，跨轮次 / 平台合并） */
  questionTotal: number;
  /** 有效回答实例数（题 × 平台 × 轮次），提及率等指标的分母 */
  answerCount: number;
  /** 纳入统计的轮次（按时间倒序） */
  rounds: CompetitorRoundInfo[];
  /** 本品牌 + 该产品/服务下的全部竞品（手动添加 + 诊断发现），统一口径对比 */
  competitors: CompetitorMetric[];
  /** 该产品/服务下的信源覆盖差异 */
  coverage: SourceCoverage[];
}

/** 单个平台对某条信源的命中（引用）统计 */
export interface SourcePlatformHit {
  /** 该平台引用该信源的次数 */
  hits: number;
  /** 该平台最近命中（引用）时间（ISO） */
  lastHitAt: string;
  /** 该平台引用该信源的诊断轮次数 */
  runs: number;
  /** 该平台引用该信源的题目 id（去重） */
  qids: string[];
}

/** 平台信源偏好：按当前已启用且已配置的平台实时汇总的信源引用特征 */
export interface PlatformSourcePref {
  engineId: string;
  name: string;
  short: string;
  vendor: string;
  model: string;
  /** 该平台参与统计的回答数（非异常且有正文） */
  answerCount: number;
  /** 引用命中总次数（回答内引用条目数） */
  citationCount: number;
  /** 去重信源 URL 数 */
  uniqueSources: number;
  /** 去重域名数 */
  uniqueDomains: number;
  /** 来自命中本品牌回答的引用次数占总引用的比例（0–100，保留 1 位小数） */
  brandHitCitations: number;
  brandHitShare: number;
  /** 最近一次引用命中时间（ISO） */
  lastHitAt: string;
  /** 最常引用的域名（前 5） */
  topDomains: { domain: string; hits: number; share: number }[];
  /** 信源类型偏好（按引用次数降序） */
  kindMix: { kind: string; hits: number; share: number }[];
  /** 自动汇总的一句话偏好说明 */
  summary: string;
}

export interface SourceItem {
  id: string;
  url: string;
  domain: string;
  title: string;
  kind: string;
  official: boolean;
  hits: number;
  qids: string[];
  dates: string;
  engine: string;
  /** 首次收录 / 最近命中（引用）时间（ISO） */
  firstSeen?: string;
  lastSeen?: string;
  /** 被引用的诊断轮次数（全部已启用平台合计） */
  runs?: number;
  /** 引用过该信源且当前生效的平台 id 列表 */
  engines?: string[];
  /** 各平台分别的命中次数、最近命中时间、轮次与题目（仅当前启用且已配置的平台） */
  platformHits?: Record<string, SourcePlatformHit>;
  /** 最终归属：是否非自身资产（自动判定 + 手动修正后的结果） */
  nonSelf?: boolean;
  /** 自动判定：信源本身（标题 / 链接 / 域名，或中标采购记录内容）包含本品牌事实 */
  autoSelf?: boolean;
  /** 自动判定命中依据词 */
  selfTerms?: string[];
  /** 自动判定依据（如：标题命中品牌词、中标记录内容命中等） */
  selfVia?: string;
  /** 手动修改归属：true=自身资产，false=非自身资产；未设置表示按自动判定 */
  manualSelf?: boolean;
}

export interface Snapshot {
  id: string;
  qid: string;
  /** 平台 id 与平台名称 */
  engineId?: string;
  engineName?: string;
  /** 展示序号（与问题集基线一致） */
  seq: number;
  type: QType;
  question: string;
  engine: string;
  at: string;
  mentioned: boolean;
  rank: number | null;
  /** 位次判定依据：回答内识别出的品牌首次出现顺序（含未收录品牌） */
  brandOrder?: { name: string; isSelf: boolean; known: boolean; index: number }[];
  answer: string;
  cited: string[];
  citations: { url: string; title: string; domain: string }[];
  accuracy: number | null;
  /** 题目绑定的产品 / 服务 id（null 或未设置表示未绑定），用于快照按产品 / 服务筛选 */
  productId?: string | null;
  /** 产品 / 服务名称（未绑定为 null） */
  productName?: string | null;
}

export interface AivoSub {
  code: string;
  label: string;
  weight: number;
  score: number;
  detail: string;
}

export interface AivoDim {
  code: "V" | "F" | "C" | "S";
  label: string;
  weight: number;
  /** 计入总分的维度分（V 已乘平台覆盖度折算系数） */
  score: number;
  rawScore: number;
  fold?: number;
  note?: string;
  subs: AivoSub[];
}

export interface AivoView {
  total: number;
  grade: "优秀" | "良好" | "及格" | "较差";
  dims: AivoDim[];
  confidence: "高" | "中" | "低";
  searchedRatio: number;
  recheck: string;
  updatedAt: string;
}

export interface LayerStat {
  total: number;
  hit: number;
  rate: number;
}

export interface TrendPoint {
  /** 诊断开始时间（ISO，用于跨年/同日多轮的坐标与提示） */
  at: string;
  /** 诊断日期（CST，YYYY-MM-DD） */
  period: string;
  index: number;
  mentionRate: number;
  sourceCount: number;
  officialExposure: number;
}

/** 平台配置 + 最近一轮的平台可见度统计 */
export interface PlatformView {
  id: string;
  name: string;
  short: string;
  protocol: string;
  provider: "ark" | "openai";
  /** 后端开关：停用后不参与采集、不在分析页显示与统计（历史数据保留但不引用） */
  enabled: boolean;
  /** 模型平台规范 id（如 doubao / deepseek / zhipu），用于展示平台 logo 与同平台互斥判断 */
  vendor: string;
  /** 所属多模型平台（火山方舟 / 阿里云百炼 / 百度千帆）；其余平台为 null */
  gateway: "ark" | "bailian" | "qianfan" | null;
  model: string;
  baseUrl: string;
  search: boolean;
  /** 是否已配置 API Key */
  configured: boolean;
  /** Key 来源：项目 .env 文件 / 系统设置；未配置为 null */
  keySource: "env" | "db" | null;
  keyMask: string;
  /** 是否正常参与了最近一轮采集（异常中止的平台为 false，不计入统计） */
  inRun: boolean;
  /** 最近一轮该平台的致命异常（预算不足 / 配置错误等）；异常平台仍展示在列表中但不计入统计 */
  error: EngineErrorInfo | null;
  /** 最近一轮数据 */
  total: number;
  answered: number;
  mentioned: number;
  /** 提及率（0–100，保留 1 位小数；按已回填题数计） */
  mentionRate: number;
  /** 首位推荐率（0–100） */
  topRate: number;
  /** 平均位次（仅统计被提及的题；0 表示暂无；未提及不计入，需与 mentionRate 一起解读） */
  avgRank: number;
  /** 该平台提及题中最靠前的首推品牌出现次数（取出现最多的品牌名） */
  topBrand: string | null;
}

export interface SourceCoverage {
  domain: string;
  self: boolean;
  comp: Record<string, boolean>;
}

export interface MergedEngineView {
  id: string;
  name: string;
  short: string;
  model: string;
  provider: "ark" | "openai";
  /** 所属模型平台规范 id 与展示名 */
  vendor: string;
  vendorName: string;
  /** 实际生效（参与采集与统计）的那条引擎 */
  mergedInto: string;
  mergedIntoName: string;
  mergedIntoModel: string;
}

export interface StateView {
  coverage: SourceCoverage[];
  brand: Brand;
  brandFacts: (FactRow & { aiAcc: number | null })[];
  products: (Product & { specCount: number; questionCount: number })[];
  contacts: ContactItem[];
  kbGroups: KbGroupStat[];
  competitors: CompetitorMetric[];
  /** 竞品洞察：疑似竞品候选池（按产品 / 服务归属，用户查看筛选后一键添加） */
  competitorCandidates: CompetitorCandidate[];
  /** 竞品按产品 / 服务分组（默认最近 30 轮累计，与 competitorGroupScopes.all 相同） */
  competitorGroups: CompetitorGroup[];
  /** 竞品分析两种统计范围：本轮 / 最近 30 轮累计 */
  competitorGroupScopes: Record<CompetitorScope, CompetitorGroup[]>;
  /** 可见度分析两种统计范围：本轮 / 最近 30 轮累计 */
  analysisScopes: Record<AnalysisScope, AnalysisScopeView>;
  questions: QuestionResult[];
  kpi: {
    sources: number;
    questions: number;
    officialExposure: number;
    leads: number;
    trainingWords: number;
    platforms: number;
  };
  trend: TrendPoint[];
  sources: SourceItem[];
  /** 按设置的平台（启用且已配置）汇总的信源偏好，随诊断实时重算 */
  platformSourcePrefs: PlatformSourcePref[];
  snapshots: Snapshot[];
  run: Run | null;
  runs: Run[];
  layers: { brand: LayerStat; product: LayerStat; scene: LayerStat; overall: LayerStat };
  index: number | null;
  aivo: AivoView | null;
  siteAudit: SiteAudit | null;
  accuracyAvg: number | null;
  kbCompleteness: number;
  words: string[];
  engine: EngineConfig | null;
  /** 全部平台（含未配置）及最近一轮的平台可见度统计；同平台跨接入方式重复的引擎已合并，只保留生效的一条 */
  platforms: PlatformView[];
  /** 因同平台去重被合并的重复引擎（如方舟托管的 DeepSeek 与官方 DeepSeek 同时存在时，未入选的那条） */
  mergedEngines: MergedEngineView[];
  hasKey: boolean;
  keyMask: string;
  settings: {
    concurrency: number;
    temperature: number;
    samples: number;
    priceIn: number;
    priceOut: number;
    arkBaseUrl: string;
    /** 其他平台 Key 掩码（key 为平台 id） */
    platformKeys?: Record<string, string>;
    questionEditLocked: boolean;
  };
  /** 生效值：设置开关或环境变量 BASELINE_EDIT_LOCKED=1 任一开启即 true */
  questionEditLocked: boolean;
  totalTokens: { input: number; output: number; search: number };
  cost: number;
  pending: number;
}

export function outputText(a: Answer | undefined): string {
  return a?.text ?? "";
}

/** 把服务端 ISO 时间（UTC）转成北京时间展示 */
export function fmtCST(iso: string, withYear = true): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const s = new Date(d.getTime() + 8 * 3600 * 1000).toISOString();
  return withYear ? s.slice(0, 10) + " " + s.slice(11, 16) : s.slice(5, 10) + " " + s.slice(11, 16);
}
