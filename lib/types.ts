export type QType = "brand" | "product" | "scene";

export interface Brand {
  /** 品牌 logo：图片 URL 或上传后的 data URL（data:image/...） */
  logo?: string;
  /** 品牌媒体资产：图片 / 画册 / 视频，可自定义分类 */
  assets?: BrandAsset[];
  /** 公司全称（工商登记名称） */
  name: string;
  /** 品牌简称 */
  shortName: string;
  /** 英文名称 / 英文品牌名 */
  enName?: string;
  /** AI 常见叫法、别名（用于实体识别） */
  aliases: string[];
  /** 官网地址（域名或 URL） */
  site: string;
  /** 所属行业 */
  industry: string;
  /** 所在地区 */
  region: string;
  /** 成立时间（YYYY 或 YYYY-MM） */
  founded: string;
  /** 一句话介绍 */
  intro: string;
  /** 品牌详细介绍 */
  description?: string;
  // ── 工商与地址 ──
  creditCode?: string;
  legalRep?: string;
  regCapital?: string;
  companyType?: string;
  regAddress?: string;
  mailAddress?: string;
  postalCode?: string;
  bizScope?: string;
  // ── 扩展信息 ──
  employees?: string;
  stockCode?: string;
  /** 客户案例：客户名称 + 使用的产品类型（服务业/产品） */
  customers?: CustomerCase[];
  /** 专利 / 知识产权：名称 + 专利号或证书号 */
  patents?: PatentItem[];
  /** 荣誉资质：名称 + 证书号 + 有效期等 */
  honors?: HonorItem[];
  /** 官方社媒：平台名称 + 社媒账号名 + 主页地址（选填） */
  social?: SocialAccount[];
  keywords?: string[];
  /** 最近一次保存时间（ISO） */
  updatedAt?: string;
}

/** 客户案例：细分到客户使用的产品类型 */
export interface CustomerCase {
  id: string;
  /** 客户名称（医院 / 企业等） */
  customer: string;
  /** 使用的产品类型或产品（如 医用控温仪 / 升温毯） */
  product: string;
  note?: string;
}

/** 专利 / 知识产权 */
export interface PatentItem {
  id: string;
  /** 专利或知识产权名称 */
  name: string;
  /** 专利号 / 证书号 */
  no: string;
  /** 类型：发明专利 / 实用新型 / 外观设计 / 软件著作权 / 商标 等 */
  type?: string;
  note?: string;
  /** 关联的产品 / 服务 id；未设置（undefined）时按名称、别名、型号自动匹配 */
  productIds?: string[];
}

/** 荣誉资质 */
export interface HonorItem {
  id: string;
  /** 荣誉名称 */
  name: string;
  /** 证书号 */
  no: string;
  issuer?: string;
  /** YYYY-MM-DD 或「长期」；空字符串表示待补录 */
  validUntil: string;
  note?: string;
  /** 关联的产品 / 服务 id；未设置（undefined）时按名称、别名、型号自动匹配 */
  productIds?: string[];
}

/** 联系方式：可多条，如 销售电话 / 售后电话 / 客服热线 */
export interface ContactItem {
  id: string;
  label: string;
  value: string;
  note?: string;
}

/** 官方社媒账号：平台名称 + 账号名 + 主页地址（可填） */
export interface SocialAccount {
  id: string;
  /** 平台名称，如 微信公众号 / 抖音 / 小红书 */
  platform: string;
  /** 社媒账号名 */
  account: string;
  /** 主页地址（选填） */
  url: string;
}

export interface SpecRow {
  key: string;
  value: string;
}

/** 附件：产品图片 / 彩页 / 品牌媒体资产等上传文件 */
export interface ProductAsset {
  id: string;
  /** 原始文件名 */
  name: string;
  /** 访问地址（本站 /api/files/...） */
  url: string;
  /** 文件大小（字节） */
  size: number;
  mime?: string;
  uploadedAt: string;
}

/** 媒体资产类型：图片 / 画册资料 / 视频 */
export type MediaKind = "image" | "brochure" | "video";

/** 品牌基础信息层的媒体资产：支持自定义分类 */
export interface BrandAsset extends ProductAsset {
  kind: MediaKind;
  /** 自定义分类（如 产品图 / 资质证书 / 宣传视频），可为空 */
  category: string;
}

/** 产品 / 服务 */
export interface Product {
  id: string;
  kind: "product" | "service";
  name: string;
  /** 别名：AI 或用户可能使用的其他叫法（多个用逗号分隔） */
  aliases: string[];
  /** 规格型号：同一个产品可以有多种 */
  models: string[];
  summary?: string;
  details?: string;
  specs: SpecRow[];
  /** 许可编号 */
  certNo?: string;
  certStatus: "confirmed" | "pending";
  status: "active" | "draft";
  highlights: string[];
  /** 产品图片（受限大小） */
  images?: ProductAsset[];
  /** 产品彩页 / 资料（PDF 等） */
  brochures?: ProductAsset[];
}

/** 旧版字段（仅用于从 v1 数据迁移，新逻辑不再读写） */
export interface BrandFact {
  key: string;
  value: string;
  status: "confirmed" | "pending";
  src: string;
  checkQid?: string;
  note?: string;
}

export interface CompetitorSeed {
  id: string;
  name: string;
  /** 内部识别词：自动从竞品名称推导（诊断识别时补充回答里出现的简称），前端不提供别名编辑 */
  aliases: string[];
  /** 备注：定位、主打产品、价格带、优劣势等更详细信息 */
  note?: string;
  /** 来源：user = 用户自行设定；diagnosis = 诊断回答中识别；research = 诊断前竞品调研补充 */
  origin?: "user" | "diagnosis" | "research";
  /** 所属产品 / 服务 id；null/缺省表示未指定（按产品/服务分别对标，不混在一起） */
  productId?: string | null;
  /** 代表产品型号 / 系列（调研补全，用于回答匹配与卡片备注） */
  models?: string[];
  /** 官网域名（调研补全） */
  website?: string;
  /** 信息完整度：provisional 初步（后续诊断调研自动完善）；enriched 已完善 / 人工确认 */
  profileStatus?: "provisional" | "enriched";
  /** 诊断识别 / 调研补充时间与所属采集批次 */
  discoveredAt?: string;
  discoveredRunId?: string;
}

export interface QuestionSeed {
  /** 序号（稳定标识，答案与事实校验按此关联） */
  id: string;
  /** 问题方向：品牌认知 / 产品认知 / 场景认知 */
  type: QType;
  /** GEO 场景问题（题干） */
  text: string;
  /** 绑定对象：产品/服务 id，或 "__brand__" 表示绑定本品牌；null 表示不绑定 */
  productId: string | null;
  weight: number;
  enabled: boolean;
  /** 品牌层事实校验规则 */
  expect?: { include?: string[]; exclude?: string[] };
  /** 选题类型（下拉枚举，见 lib/questions.ts TOPIC_TYPES） */
  topicType?: string;
  /** 目标人群及场景 */
  audience?: string;
}

export interface EngineConfig {
  id: string;
  name: string;
  /** 窄列 / 表头用短名（自定义方舟模型时按名称派生，可被改名覆盖） */
  short?: string;
  provider: "ark" | "openai";
  /** 多模型平台归属（同一平台 Key 下挂多个模型）；方舟由 provider=ark 推断，其余平台缺省按平台目录推断 */
  gateway?: "bailian" | "qianfan";
  model: string;
  /** OpenAI 兼容平台的接口地址；火山方舟走 settings.arkBaseUrl */
  baseUrl?: string;
  search: boolean;
  enabled: boolean;
}

export interface Citation {
  url: string;
  title: string;
  domain: string;
}

export interface Answer {
  id: string;
  runId: string;
  qid: string;
  engineId: string;
  model: string;
  text: string;
  citations: Citation[];
  latencyMs: number;
  usage: { input: number; output: number; search: number };
  error?: string;
  createdAt: string;
}

/** 诊断致命异常分类：预算/额度不足、Key 鉴权、模型、接口地址/网络、其它请求配置 */
export type EngineErrorCategory = "quota" | "auth" | "model" | "endpoint" | "config";

/** 诊断中被及时中止的平台异常记录（该平台本轮不参与统计，但仍在平台列表中显示） */
export interface EngineErrorInfo {
  category: EngineErrorCategory;
  /** 简短中文标签，如「预算/额度不足」「API Key 配置错误」 */
  label: string;
  /** 具体错误信息（已截断，便于前端提示） */
  message: string;
  /** 发生时间（ISO） */
  at: string;
}

export interface Run {
  id: string;
  engineId: string;
  /** 本轮参与采集的平台（多平台）；旧数据可能没有该字段，按 engineId 单平台处理 */
  engineIds?: string[];
  model: string;
  total: number;
  done: number;
  failed: number;
  /** 因平台异常被中止、未再请求的后续题目数 */
  skipped?: number;
  /** 进行中阶段：先做竞品调研（完善竞品词典），再采集回答 */
  stage?: "researching" | "collecting";
  /** 竞品调研摘要（新增/完善数量或跳过原因），仅作提示不影响采集 */
  researchNote?: string;
  /** 本轮发生致命异常并被中止的平台：engineId → 异常信息（这些平台不计入本轮统计） */
  engineErrors?: Record<string, EngineErrorInfo>;
  status: "running" | "done" | "failed" | "aborted";
  startedAt: string;
  finishedAt?: string;
  error?: string;
}

/** 信源资产归档：按 URL 去重、跨轮累计；每次被引用只增加 hits */
export interface SourceAssetRecord {
  url: string;
  domain: string;
  title: string;
  kind: string;
  official: boolean;
  /** 累计被引用次数 */
  hits: number;
  /** 首次 / 最近被引用的时间（ISO） */
  firstSeen: string;
  lastSeen: string;
  /** 被哪些题目引用过（去重） */
  qids: string[];
  /** 被哪些诊断轮次引用过 */
  runs: string[];
  /** 由哪些平台引用过 */
  engines: string[];
  /** 手动修改归属：true=自身资产，false=非自身资产；未设置时按自动判定（信源是否提及品牌事实） */
  manualSelf?: boolean;
}

export interface SiteAuditCheck {
  key: string;
  group: "F1" | "F2" | "F4";
  label: string;
  pass: boolean;
  detail?: string;
}

/** 官网诊断结果：用于 AIVO 的 F1/F2/F4 计分与页面展示 */
export interface SiteAudit {
  url: string;
  checkedAt: string;
  ok: boolean;
  status?: number;
  error?: string;
  checks: SiteAuditCheck[];
  groups: Record<"F1" | "F2" | "F4", { pass: number; total: number }>;
  meta?: { title?: string; description?: string; jsonLd?: number; social?: string[] };
}

/** 竞品洞察 / 疑似竞品：诊断后从回答中发现的候选品牌，由用户查看筛选后一键添加为竞品 */
export interface CompetitorCandidate {
  id: string;
  name: string;
  /** AI 识别补充的简称 / 别名（回答匹配用） */
  aliases?: string[];
  note?: string;
  models?: string[];
  website?: string;
  /** 归属产品 / 服务；null 表示未指定（不参与按产品洞察展示） */
  productId: string | null;
  /** 各统计范围下的出现次数（按命中回答条数计；recent3 为旧口径遗留字段，不再写入） */
  counts?: { latest?: number; recent3?: number; all?: number };
  /** 默认展示次数（最近 30 轮口径，缺省时回退） */
  count: number;
  source?: "local" | "auto";
  lastRunId?: string;
  firstSeenAt?: string;
  lastSeenAt?: string;
}

export interface ShareLink {
  /** 对外分享用的随机短标识（/s/<token>） */
  token: string;
  /** 对应的快照 id（即回答 id） */
  snapshotId: string;
  createdAt: string;
}

export interface DB {
  version: number;
  brand: Brand;
  contacts: ContactItem[];
  products: Product[];
  competitors: CompetitorSeed[];
  /** 竞品洞察：每次诊断后汇总的疑似竞品候选池（用户一键添加后移出） */
  competitorCandidates?: CompetitorCandidate[];
  /** 各产品/服务的竞品调研记录（productId → 最近调研时间与结果） */
  researchLogs?: Record<string, { at: string; status: "ok" | "failed"; added: number; updated: number; note?: string }>;
  /** 用户已移除的竞品名称（小写）：诊断自动识别时不再重新加回，手动重新添加后解除 */
  dismissedCompetitors?: string[];
  /** 信源资产归档（跨轮累计，不清空） */
  sources?: SourceAssetRecord[];
  /** 快照公开分享链接：token → 快照（回答）id */
  shareLinks?: ShareLink[];
  questions: QuestionSeed[];
  engines: EngineConfig[];
  runs: Run[];
  answers: Answer[];
  siteAudit?: SiteAudit;
  settings: {
    concurrency: number;
    temperature: number;
    samples: number;
    priceIn: number;
    priceOut: number;
    arkApiKey?: string;
    arkBaseUrl?: string;
    /** 其他平台的 API Key（key 为平台 id，如 deepseek / qwen / kimi） */
    platformKeys?: Record<string, string>;
    /** 问题集基线仅允许后台编辑（前端只读） */
    questionEditLocked?: boolean;
  };
}
