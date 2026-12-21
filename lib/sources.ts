import { classifyDomain, domainOf } from "./analyze";
import type { Answer, DB, SourceAssetRecord } from "./types";

const cleanUrl = (u: unknown) => String(u ?? "").trim();

/** 文本归一化：统一大小写、各种破折号与不换行空格，避免型号写法差异导致漏判 */
function normMatch(v: unknown): string {
  return String(v ?? "")
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\u00a0/g, " ");
}

/** 品牌事实词：用于自动判定信源是否提及本品牌（品牌名 / 别名 / 官网域名 / 产品型号 / 信用代码） */
export interface BrandFactTerm {
  term: string;
  kind: "brand" | "alias" | "domain" | "model" | "code";
  label: string;
}

const REGION_PREFIX = /^(?:内蒙古|黑龙江|安徽|北京|上海|天津|重庆|河北|山西|辽宁|吉林|江苏|浙江|福建|江西|山东|河南|湖北|湖南|广东|广西|海南|四川|贵州|云南|西藏|陕西|甘肃|青海|宁夏|新疆)/;
const ORG_SUFFIX = /(?:科技|医疗|生物|医药|器械|设备|仪器|电子|实业|健康|集团|股份|有限|责任|公司)/g;

function brandCoreOf(raw: string): string {
  return raw.trim().replace(REGION_PREFIX, "").replace(ORG_SUFFIX, "").trim();
}

export function brandFactTerms(db: DB): BrandFactTerm[] {
  const b = db.brand;
  const raw: BrandFactTerm[] = [];
  const push = (value: unknown, kind: BrandFactTerm["kind"], label: string) => {
    const term = normMatch(value).trim();
    if (term.length < 2) return;
    raw.push({ term, kind, label });
  };
  push(b.name, "brand", "品牌名");
  push(b.shortName, "brand", "品牌名");
  push(b.enName, "alias", "英文名");
  for (const a of b.aliases ?? []) push(a, "alias", "品牌别名");
  // 去掉地域前缀与行业 / 公司后缀后的品牌核心词，便于识别正文中的简称
  for (const src of [b.shortName, ...(b.aliases ?? []), b.name]) {
    const core = brandCoreOf(normMatch(src));
    if (core.length >= 2 && core !== normMatch(src)) push(core, "alias", "品牌核心词");
  }
  const site = String(b.site ?? "").trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").replace(/^www\./i, "").toLowerCase();
  if (site) push(site, "domain", "官网域名");
  push(b.creditCode, "code", "统一社会信用代码");
  for (const p of db.products ?? []) {
    for (const m of p.models ?? []) push(m, "model", "产品型号");
  }
  const seen = new Set<string>();
  const out: BrandFactTerm[] = [];
  for (const t of raw) {
    if (seen.has(t.term)) continue;
    seen.add(t.term);
    out.push(t);
  }
  // 长词优先，避免短别名先命中而漏报更精确的品牌名
  return out.sort((a, b2) => b2.term.length - a.term.length);
}

export interface SourceClassification {
  autoSelf: boolean;
  terms: string[];
  via: string;
}

/** 中标 / 采购记录类标题关键词 */
const AWARD_TITLE_RE = /中标|成交|采购|招标|合同|议价|谈判|结果公告|结果公示|中选/;
/** 从标题中提取医院 / 机构名称作为锚点（如「玉林市第一人民医院」「宿州市立医院」） */
const ORG_ANCHOR_RE =
  /([\u4e00-\u9fa5]{2,14}?(?:人民医院|中医医院|中心医院|妇幼保健院|附属医院|医院|卫生院|保健院|医学中心|医疗中心|疾控中心|卫生服务中心))/g;

function orgAnchorsOf(title: string): string[] {
  const out: string[] = [];
  const re = new RegExp(ORG_ANCHOR_RE.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(title))) {
    if (m[1] && m[1].length >= 4) out.push(m[1]);
  }
  return Array.from(new Set(out));
}

const ANSWER_SEGMENTS = new WeakMap<Answer, string[]>();
function answerSegments(a: Answer): string[] {
  const hit = ANSWER_SEGMENTS.get(a);
  if (hit) return hit;
  const segs = normMatch(a.text ?? "")
    .split(/[\n。；;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  ANSWER_SEGMENTS.set(a, segs);
  return segs;
}

const CITATION_INDEX = new WeakMap<Answer[], Map<string, Answer[]>>();
function citingAnswers(db: DB, url: string): Answer[] {
  const list = Array.isArray(db.answers) ? db.answers : [];
  const target = cleanUrl(url);
  if (!target) return [];
  let index = CITATION_INDEX.get(list);
  if (!index) {
    index = new Map<string, Answer[]>();
    for (const a of list) {
      if (a.error || !a.text?.trim()) continue;
      for (const c of a.citations ?? []) {
        const u = cleanUrl(c.url);
        if (!u) continue;
        const arr = index.get(u);
        if (arr) {
          if (!arr.includes(a)) arr.push(a);
        } else {
          index.set(u, [a]);
        }
      }
    }
    CITATION_INDEX.set(list, index);
  }
  return index.get(target) ?? [];
}

/** 已知竞品名称 / 别名：标题里明确写了竞品的中标公告 / 市场报告不应判为自身中标记录 */
function competitorTermsOf(db: DB): string[] {
  const set = new Set<string>();
  for (const c of db.competitors ?? []) {
    for (const raw of [c.name, ...(c.aliases ?? [])]) {
      const term = normMatch(raw).trim();
      if (term.length >= 2) set.add(term);
    }
  }
  return Array.from(set);
}

/**
 * 中标 / 采购记录类信源：标题本身常只写「某医院采购合同 / 中标公告」，不含品牌名，但引用它的回答会写明
 * 该医院采购的是本品牌（或型号）。此时若同一行 / 同一句同时出现标题里的机构名与品牌事实词，也判为自身资产。
 * 为避免把竞品的中标公告误判为自身，标题写明竞品名称的、或找不到机构锚点的不参与该判定。
 */
function contextAwardEvidence(db: DB, rec: Pick<SourceAssetRecord, "title" | "url">): { term: string; via: string } | null {
  const title = normMatch(rec.title);
  if (!AWARD_TITLE_RE.test(title)) return null;
  if (competitorTermsOf(db).some((t) => title.includes(t))) return null;
  const anchors = orgAnchorsOf(title);
  if (!anchors.length) return null;
  const terms = brandFactTerms(db);
  for (const a of citingAnswers(db, rec.url)) {
    for (const seg of answerSegments(a)) {
      const anchor = anchors.find((x) => seg.includes(x));
      if (!anchor) continue;
      const hit = terms.find((t) => seg.includes(t.term));
      if (hit) {
        return {
          term: hit.term,
          via: `引用该信源的回答对应「${anchor}」中标 / 采购记录并命中「${hit.term}」`,
        };
      }
    }
  }
  return null;
}

/** 品牌官方社媒登记项（品牌知识库 brand.social） */
export interface OfficialSocialAccount {
  platformKey: string | null;
  platformLabel: string;
  account: string;
  url: string;
}

/** 自媒体 / 内容账号平台（官方账号发布的文章、视频、动态） */
interface SelfMediaPlatform {
  key: string;
  label: string;
  domain: RegExp;
  /** 回答正文里指向该平台的称谓 */
  word: RegExp;
}

const SELF_MEDIA_PLATFORMS: SelfMediaPlatform[] = [
  { key: "weixin", label: "微信公众号", domain: /(?:^|\.)(?:mp\.)?weixin\.qq\.com$/, word: /公众号|微信|视频号/ },
  { key: "zhihu", label: "知乎", domain: /(?:^|\.)zhihu\.com$/, word: /知乎/ },
  { key: "toutiao", label: "今日头条", domain: /(?:^|\.)(?:toutiao\.com|toutiaocdn\.com|toutiaoimg\.com)$/, word: /头条|今日头条/ },
  { key: "baijiahao", label: "百家号", domain: /(?:^|\.)baijiahao\.baidu\.com$/, word: /百家号|百家/ },
  { key: "douyin", label: "抖音", domain: /(?:^|\.)(?:douyin\.com|iesdouyin\.com)$/, word: /抖音/ },
  { key: "xiaohongshu", label: "小红书", domain: /(?:^|\.)(?:xiaohongshu\.com|xhslink\.com)$/, word: /小红书/ },
  { key: "weibo", label: "微博", domain: /(?:^|\.)(?:weibo\.com|weibo\.cn)$/, word: /微博/ },
  { key: "bilibili", label: "哔哩哔哩", domain: /(?:^|\.)(?:bilibili\.com|b23\.tv)$/, word: /哔哩|b站|bilibili/ },
  { key: "kuaishou", label: "快手", domain: /(?:^|\.)kuaishou\.com$/, word: /快手/ },
  { key: "jianshu", label: "简书", domain: /(?:^|\.)jianshu\.com$/, word: /简书/ },
  { key: "sohu", label: "搜狐号", domain: /(?:^|\.)sohu\.com$/, word: /搜狐号|搜狐/ },
  { key: "163", label: "网易号", domain: /(?:^|\.)(?:163\.com|126\.com)$/, word: /网易号|网易/ },
  { key: "sina", label: "新浪看点", domain: /(?:^|\.)sina\.(?:com\.cn|cn|com)$/, word: /新浪看点|新浪号|新浪/ },
];

function selfMediaPlatformOf(domain: string): SelfMediaPlatform | null {
  const d = normMatch(domain).trim().replace(/^www\./, "");
  if (!d) return null;
  return SELF_MEDIA_PLATFORMS.find((p) => p.domain.test(d)) ?? null;
}

/** 品牌在知识库中登记的官方社媒账号（平台、账号名、主页地址） */
function officialSocialAccounts(db: DB): OfficialSocialAccount[] {
  const out: OfficialSocialAccount[] = [];
  for (const raw of db.brand.social ?? []) {
    const platformLabel = String(raw.platform ?? "").trim();
    const account = normMatch(raw.account).trim();
    const url = cleanUrl(raw.url);
    if (account.length < 2 && !url) continue;
    const platformText = normMatch(platformLabel);
    const platform = SELF_MEDIA_PLATFORMS.find((p) => p.word.test(platformText) || platformText.includes(p.label.toLowerCase())) ?? null;
    out.push({ platformKey: platform?.key ?? null, platformLabel: platformLabel || platform?.label || "自媒体", account, url });
  }
  return out;
}

/** 两个链接是否指向同一官方账号主页（要求登记地址带路径，避免把整个平台域名当成品牌官方账号） */
function sameAccountHome(target: string, home: string): boolean {
  try {
    const t = new URL(target);
    const h = new URL(home);
    const th = t.hostname.replace(/^www\./i, "").toLowerCase();
    const hh = h.hostname.replace(/^www\./i, "").toLowerCase();
    if (th !== hh) return false;
    const tp = t.pathname.replace(/\/+$/, "");
    const hp = h.pathname.replace(/\/+$/, "");
    if (!hp) return tp === "";
    return tp === hp || tp.startsWith(`${hp}/`);
  } catch {
    return false;
  }
}

/** 回答正文里对官方身份的明确表述（单纯的「公众号」「头条号」只说明平台，不构成官方身份证据） */
const OFFICIAL_SOCIAL_WORDING_RE = /官方|官微|官博|官号|企业号|蓝v/;

/**
 * 品牌官方自媒体信源判定：
 * 仅当信源本身来自官方自媒体账号时计入自身资产，且必须有明确归属证据：
 * 1) 信源链接与品牌知识库登记的官方社媒主页一致（带账号路径）；
 * 2) 信源标题 / 链接直接包含登记的官方账号名；
 * 3) 引用该信源的 AI 回答在同一句里明确写明是「本品牌官方 + 对应平台的账号 / 公众号 / 号」，
 *    且同句不涉及已知竞品（避免把竞品的官方账号误算为自身）。
 */
function officialSelfMediaEvidence(
  db: DB,
  rec: Pick<SourceAssetRecord, "title" | "url" | "domain">
): { term: string; via: string } | null {
  const domain = normMatch(String(rec.domain ?? "").trim().replace(/^www\./, ""));
  const platform = selfMediaPlatformOf(domain);
  if (!platform) return null;
  const titleText = normMatch(rec.title);
  const urlText = (() => {
    try {
      return normMatch(decodeURIComponent(String(rec.url ?? "")));
    } catch {
      return normMatch(rec.url);
    }
  })();
  const url = cleanUrl(rec.url);
  const socials = officialSocialAccounts(db);

  // 1) 与登记的官方社媒主页链接一致
  for (const s of socials) {
    if (!s.url) continue;
    if (s.platformKey && s.platformKey !== platform.key) continue;
    if (url && sameAccountHome(url, s.url)) {
      return {
        term: s.account || s.platformLabel,
        via: `链接对应品牌登记的官方${platform.label}${s.account ? `「${s.account}」` : "主页"}`,
      };
    }
  }

  // 2) 信源标题 / 链接含登记的官方账号名
  for (const s of socials) {
    if (s.account.length < 2) continue;
    if (s.platformKey && s.platformKey !== platform.key) continue;
    if (titleText.includes(s.account) || urlText.includes(s.account)) {
      return {
        term: s.account,
        via: `标题 / 链接含品牌登记的官方${platform.label}账号「${s.account}」`,
      };
    }
  }

  // 3) 引用该信源的回答明确标明为品牌官方自媒体账号
  const comps = competitorTermsOf(db);
  const facts = brandFactTerms(db);
  for (const a of citingAnswers(db, url)) {
    for (const seg of answerSegments(a)) {
      if (comps.some((t) => t.length >= 2 && (seg.includes(t) || titleText.includes(t)))) continue;
      const officialWord = OFFICIAL_SOCIAL_WORDING_RE.test(seg);
      const platformWord = platform.word.test(seg);
      // 明确写明品牌登记的官方账号名
      const accountHit = socials.find((s) => {
        if (s.account.length < 2 || !seg.includes(s.account)) return false;
        if (s.platformKey && s.platformKey !== platform.key) return false;
        return true;
      });
      if (accountHit && (officialWord || platformWord)) {
        return {
          term: accountHit.account,
          via: `引用该信源的回答标明为品牌官方${platform.label}账号「${accountHit.account}」`,
        };
      }
      // 必须同时出现官方身份表述 + 对应平台 + 品牌事实词，避免把第三方自媒体介绍本品牌误算为官方账号
      if (!officialWord || !platformWord) continue;
      const hit = facts.find((t) => t.term.length >= 2 && seg.includes(t.term));
      if (hit) {
        return {
          term: hit.term,
          via: `引用该信源的回答标明为品牌官方${platform.label}并命中「${hit.term}」`,
        };
      }
    }
  }
  return null;
}

/** 第三方平台 / 目录站 / 媒体平台：即使标题出现竞品公司名，也不能算竞品官网 */
const THIRD_PARTY_HOST_RE =
  /(?:qcc|qixin|aiqicha|tianyancha|qichacha|qichamao|shuidi|11315|yaozh|vedeng|maydeal|11467|pharmnet|huanlab|aobosenyl|jmmedical|suning|39\.net|cninfo|szse|10jqka|eastmoney|hexun|sohu|sina|163\.com|zhihu|weixin|toutiao|douyin|xiaohongshu|weibo|bilibili|baidu|jd\.com|tmall|taobao|1688|amazon|pinduoduo|chem17|bio-equip|ybzhan|hbzhan|makepolo|dxy\.cn|medsci)/i;
/** 中文公司主体全称（用于识别「标题写的是竞品公司主体」的官网页面） */
const COMPANY_SEQ_RE = /[\u4e00-\u9fa5A-Za-z0-9（）()·]{2,24}?(?:股份有限公司|有限责任公司|有限公司|集团)/g;
const OFFICIAL_TITLE_RE = /官网|官方网站|官方网址|官网首页/;

/**
 * 非自身资产中的「竞品官网」判定（信息足够时）：返回命中的竞品名称，否则 null。
 * 仅对来源自身证据成立的情况生效，不算第三方转载 / 经销商 / 数据平台页面：
 * 1) 信源域名本身包含竞品的英文品牌词（如 comen.com、smartvest.com、afflovest.com、hillrom.com）；
 * 2) 信源标题明确写「XX官网 / 官方网站」且含竞品名称或别名；
 * 3) 信源标题里的公司主体全称（如「苏州好博医疗器械股份有限公司」「宁波戴维医疗器械股份有限公司」）
 *    直接包含竞品名称或别名，说明页面归属该竞品公司官网，而不是第三方媒体或代理商页面。
 * 第三方平台 / 企业信息 / 百科 / 电商 / 自媒体域名不参与判定。
 */
export function competitorOfficialSiteEvidence(
  db: DB,
  rec: Pick<SourceAssetRecord, "title" | "url" | "domain">
): string | null {
  const domain = normMatch(rec.domain).trim().replace(/^www\./, "");
  if (!domain) return null;
  if (THIRD_PARTY_HOST_RE.test(domain) || /\.(?:gov|edu|org)\.cn$/i.test(domain)) return null;
  // 只在基础归类为「媒体」（即非官网 / 机构 / 百科 / 企业信息 / 学术 / 电商 / 自媒体）的来源里判断
  if (classifyDomain(domain, db.brand.site) !== "媒体") return null;

  const comps = db.competitors ?? [];
  const hostParts = domain.split(/[.-]/);

  // 1) 域名直接含竞品英文品牌词
  for (const c of comps) {
    for (const raw of [c.name, ...(c.aliases ?? [])]) {
      const tokens = String(raw ?? "").match(/[A-Za-z][A-Za-z0-9]{3,}/g) ?? [];
      for (const token of tokens) {
        const t = token.toLowerCase();
        if (hostParts.some((p) => p === t || (t.length >= 5 && p.includes(t)))) return c.name;
      }
    }
  }

  // 2) 标题写明官网 / 公司主体全称含竞品品牌
  const title = normMatch(rec.title);
  if (!title) return null;
  const companySeqs = title.match(COMPANY_SEQ_RE) ?? [];
  for (const c of comps) {
    const terms = [c.name, ...(c.aliases ?? [])]
      .map((x) => normMatch(x).trim())
      .filter((t) => t.length >= 2);
    const hit = terms.find((t) => title.includes(t));
    if (!hit) continue;
    if (OFFICIAL_TITLE_RE.test(title)) return c.name;
    if (companySeqs.some((seq) => seq.includes(hit))) return c.name;
  }
  return null;
}

/**
 * 自动判定信源归属（自身资产）：只有信源本身包含本品牌事实信息时才计入：
 * 1) 信源标题 / 链接 / 域名提及品牌知识库中属于本品牌的品牌事实（品牌名、简称、别名、型号、官网域名等）；
 * 2) 中标 / 采购 / 合同类信源标题不含品牌时，其对应记录内容经引用回答明确写为该机构与品牌事实（同句/同行）关联的，
 *    视为信源本身包含本品牌事实（如某医院采购合同 / 中标公告写明采购本品牌或型号）。
 * 3) 品牌官方自媒体：信源来自品牌官方自媒体账号（登记过主页 / 账号名命中，或引用回答明确标明为本品牌官方公众号 / 头条号等）。
 * 仅在 AI 回答正文里与本品牌顺带同时出现、但信源本身与本品牌无关的网页，不算自身资产。
 * 未命中任何信源自身证据的判为非自身资产。
 */
export function classifySource(
  db: DB,
  rec: Pick<SourceAssetRecord, "title" | "url" | "domain">
): SourceClassification {
  const site = normMatch(String(db.brand.site ?? "").trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").replace(/^www\./i, ""));
  const domain = normMatch(String(rec.domain ?? "").trim().replace(/^www\./, ""));
  const titleText = normMatch(rec.title);
  const urlText = (() => {
    try {
      return normMatch(decodeURIComponent(String(rec.url ?? "")));
    } catch {
      return normMatch(rec.url);
    }
  })();
  const terms: string[] = [];
  const viaParts: string[] = [];
  if (site && (domain === site || domain.endsWith(`.${site}`))) {
    terms.push(site);
    viaParts.push("自有官网域名");
  }

  // 按词长倒序匹配：命中长词后，其包含的短词不再重复计入，避免同义重复
  for (const t of brandFactTerms(db)) {
    if (terms.some((kept) => kept.includes(t.term))) continue;
    if (t.kind === "domain") {
      // 域名类词只匹配域名/链接，避免标题里出现域名残片误命中
      if (domain.includes(t.term)) {
        terms.push(t.term);
        viaParts.push(`官网域名「${t.term}」`);
      } else if (urlText.includes(t.term)) {
        terms.push(t.term);
        viaParts.push(`官网链接「${t.term}」`);
      }
      continue;
    }
    if (titleText.includes(t.term)) {
      terms.push(t.term);
      viaParts.push(`标题命中「${t.term}」`);
    } else if (urlText.includes(t.term)) {
      terms.push(t.term);
      viaParts.push(`链接命中「${t.term}」`);
    } else if (domain.includes(t.term)) {
      terms.push(t.term);
      viaParts.push(`域名命中「${t.term}」`);
    }
  }

  // 标题 / 链接 / 域名均未直接命中时，再看中标 / 采购类信源对应记录内容是否写明本品牌事实
  if (!terms.length) {
    const ctx = contextAwardEvidence(db, rec);
    if (ctx) {
      terms.push(ctx.term);
      viaParts.push(ctx.via);
    }
  }

  // 品牌官方自媒体账号发布的信源同样属于自身资产
  if (!terms.length) {
    const sm = officialSelfMediaEvidence(db, rec);
    if (sm) {
      terms.push(sm.term);
      viaParts.push(sm.via);
    }
  }

  return {
    autoSelf: terms.length > 0,
    terms,
    via: viaParts.slice(0, 3).join("、"),
  };
}

/** 综合自动判定与手动修改，得到最终归属 */
export function resolveSourceOwnership(
  db: DB,
  rec: Pick<SourceAssetRecord, "title" | "url" | "domain" | "manualSelf">
): SourceClassification & { manualSelf?: boolean; nonSelf: boolean } {
  const cls = classifySource(db, rec);
  const manual = typeof rec.manualSelf === "boolean";
  return {
    ...cls,
    manualSelf: manual ? rec.manualSelf : undefined,
    nonSelf: manual ? !rec.manualSelf : !cls.autoSelf,
  };
}

export function normalizeSourceAsset(raw: unknown): SourceAssetRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<SourceAssetRecord> & { nonSelf?: boolean };
  const url = cleanUrl(r.url);
  const domain = String(r.domain ?? "").trim() || domainOf(url);
  if (!url || !domain) return null;
  const firstSeen = String(r.firstSeen ?? r.lastSeen ?? new Date().toISOString());
  const lastSeen = String(r.lastSeen ?? firstSeen);
  const out: SourceAssetRecord = {
    url,
    domain,
    title: String(r.title ?? "").trim() || domain,
    kind: String(r.kind ?? "").trim() || "媒体",
    official: r.official === true,
    hits: Math.max(1, Number(r.hits ?? 1) || 1),
    firstSeen,
    lastSeen,
    qids: Array.isArray(r.qids) ? Array.from(new Set(r.qids.map(String))) : [],
    runs: Array.isArray(r.runs) ? Array.from(new Set(r.runs.map(String))) : [],
    engines: Array.isArray(r.engines) ? Array.from(new Set(r.engines.map(String))) : [],
  };
  if (typeof r.manualSelf === "boolean") out.manualSelf = r.manualSelf;
  // 兼容旧版：旧的「非自身资产」手动标注迁移为手动归属
  else if (r.nonSelf === true) out.manualSelf = false;
  return out;
}

export function normalizeSources(raw: unknown): SourceAssetRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: SourceAssetRecord[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const rec = normalizeSourceAsset(item);
    if (!rec || seen.has(rec.url)) continue;
    seen.add(rec.url);
    out.push(rec);
  }
  return out;
}

/**
 * 把一条回答的引用并入信源资产归档：
 * - 按 URL 去重；已存在的信源不新增记录，只累加引用次数并更新最近引用时间
 * - 新信源以当前回答时间作为首次收录时间，追加到归档末尾
 */
export function recordAnswerSources(db: DB, answer: Answer): void {
  const cites = Array.isArray(answer.citations) ? answer.citations : [];
  if (!cites.length) return;
  if (!Array.isArray(db.sources)) db.sources = [];
  const site = db.brand.site.replace(/^www\./, "");
  for (const c of cites) {
    const url = cleanUrl(c.url);
    if (!url) continue;
    const domain = String(c.domain ?? "").trim() || domainOf(url);
    if (!domain) continue;
    const existing = db.sources.find((r) => r.url === url);
    if (existing) {
      existing.hits += 1;
      if (answer.createdAt && answer.createdAt > existing.lastSeen) existing.lastSeen = answer.createdAt;
      if (answer.createdAt && answer.createdAt < existing.firstSeen) existing.firstSeen = answer.createdAt;
      if (!existing.qids.includes(answer.qid)) existing.qids.push(answer.qid);
      if (answer.runId && !existing.runs.includes(answer.runId)) existing.runs.push(answer.runId);
      if (answer.engineId && !existing.engines.includes(answer.engineId)) existing.engines.push(answer.engineId);
      if ((!existing.title || existing.title === existing.domain) && c.title) existing.title = c.title;
      continue;
    }
    db.sources.push({
      url,
      domain,
      title: String(c.title ?? "").trim() || domain,
      kind: classifyDomain(domain, site),
      official: domain === site || domain.endsWith(`.${site}`),
      hits: 1,
      firstSeen: answer.createdAt,
      lastSeen: answer.createdAt,
      qids: [answer.qid],
      runs: answer.runId ? [answer.runId] : [],
      engines: answer.engineId ? [answer.engineId] : [],
    });
  }
}

/** 从历史回答重建信源归档（用于旧库迁移）；保留已有记录上的手动归属修改 */
export function rebuildSourcesFromAnswers(db: DB): SourceAssetRecord[] {
  const marks = new Map<string, boolean>();
  for (const r of db.sources ?? []) {
    if (typeof r.manualSelf === "boolean") marks.set(r.url, r.manualSelf);
  }
  const hits = new Map<string, number>();
  // 保留旧累计次数，避免重建时丢失
  for (const r of db.sources ?? []) hits.set(r.url, r.hits);
  db.sources = [];
  const answers = [...db.answers].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  for (const a of answers) recordAnswerSources(db, a);
  for (const r of db.sources) {
    const old = hits.get(r.url);
    if (old && old > r.hits) r.hits = old;
    if (marks.has(r.url)) r.manualSelf = marks.get(r.url);
  }
  return db.sources;
}
