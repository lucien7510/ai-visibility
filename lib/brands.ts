import { deriveAliases } from "./competitors";
import type { DB } from "./types";

/** 回答中识别出的一个品牌实体（用于绝对位次计算） */
export interface BrandOrderItem {
  /** 已收录实体时：self 或竞品 id；未收录品牌为空 */
  id?: string;
  name: string;
  isSelf: boolean;
  /** 是否命中已知实体（本品牌 / 竞品库） */
  known: boolean;
  /** 首次出现位置（字符下标） */
  index: number;
  /** 识别来源，便于排查位次依据 */
  source: "known" | "table" | "heading" | "list" | "company" | "bold" | "listAfterLabel";
}

/** 本品牌识别词：手动别名 + 全称 / 简称自动推导 */
export function selfTermsOf(db: DB): string[] {
  const out = new Set<string>();
  const add = (s: string | undefined) => {
    const v = String(s ?? "").trim().toLowerCase();
    if (v.length >= 2) out.add(v);
  };
  for (const s of [db.brand.shortName, db.brand.name, ...(db.brand.aliases ?? [])]) {
    add(s);
    for (const t of deriveAliases(s)) add(t);
  }
  return Array.from(out);
}

export function firstIndexOf(lowerText: string, terms: string[]): number {
  let best = -1;
  for (const term of terms) {
    const t = String(term ?? "").trim().toLowerCase();
    if (!t) continue;
    const i = lowerText.indexOf(t);
    if (i >= 0 && (best < 0 || i < best)) best = i;
  }
  return best;
}

const cleanMd = (s: string) =>
  String(s ?? "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

const stripTrailingParen = (s: string) =>
  s.replace(/\s*[（(][^（）()]{0,36}[）)]\s*$/, "").trim();

const CHINESE_GENERIC = new Set(
  [
    "国产品牌", "国际品牌", "进口品牌", "知名品牌", "主流品牌", "常见品牌", "推荐品牌", "其他品牌", "主要品牌", "代表品牌",
    "品牌", "厂商", "厂家", "企业", "公司", "产品", "设备", "系统", "方案", "医院", "科室", "临床", "市场", "行业",
    "榜单", "排行榜", "排名", "选购建议", "注意事项", "总结", "结论", "核心结论", "综合推荐", "市场格局", "竞争格局",
    "主要品牌及代表产品", "核心结构与工作原理", "操作与人力需求", "适用场景与灵活性", "消毒与交叉感染风险", "成本与便携性",
    "公司基本情况", "主营业务", "主营产品", "核心产品", "产品特点", "品牌介绍", "品牌概况", "品牌核心信息", "基本信息",
    "国际知名品牌", "国产品牌", "国产厂商", "高精度档", "中精度档", "医用控温仪", "控温仪", "亚低温治疗仪",
    "医用控温毯", "控温毯", "降温毯", "升温毯", "充气式升温毯", "冰毯", "冰帽", "排痰机", "振动排痰机",
    "背心式排痰机", "手持式排痰机", "全胸式排痰机", "叩击式排痰机", "医疗器械", "医疗设备", "医疗仪器", "医疗科技",
    "生物科技", "医疗", "科技", "仪器", "电子", "实业", "集团", "股份",
  ].map((x) => x.toLowerCase())
);

const BAD_SHORT_WORDS =
  /(的|了|是|在|有|推荐|关注|建议|适合|支持|包括|例如|比如|其中|此外|同时|以及|还有|场景|医院|科室|临床|治疗|效果|使用|操作|需求|成本|预算|方案|方法|指南|对比|区别|排行|排行榜|市场|行业|趋势|情况|问题|方面|维度|指标|标准|规定|要求|原理|结构|技术|系统|产品|企业|公司|品牌|厂商|厂家|设备|国产|进口|国际|国内|知名|主流|常见|主要|核心|综合|部分|其他|以上|以下|高低|中端|高端|低端|家用|基层|三甲|新生儿|成人|儿童|呼吸|监护|型号|参数|特点|优势|适用|资质|认证|售后|价格|精度|模式|功能|时间|地址|资本|规模|人数|状态|范围|电话|邮箱|官网|股东|法人|代表|代码|专利|荣誉|简介|概况|背景|定位|业务|主营|姓名|日期|编号|类型|名称|内容|项目|备注|说明|注意|事项|格局|份额|数据|榜单|成熟|相当|已经|可重点|这几家|优先看|适用于|用于|通过|属于|具备|提供|采用|拥有|获得|取得|位于|成立|专注|致力|主打|布局|覆盖|检查|核对|查看|了解|选择|选购|考虑|判断|比较|衡量|评估|影响|决定|取决|提醒|档|价|信息|规划|策略|怎么|如何|为什么|哪些|哪个|哪家|是否|值得|选购|技巧|攻略|避坑|误区|科普|盘点|汇总|前十|十大|首选|哪个好|如何选|怎么选|有哪些|是什么|怎么样|好不好|能不能|要不要|前言|引言|导语|概述|目录|参考|声明|免责)/;

const LEGAL_SUFFIX = /(?:股份有限公司|有限责任公司|有限公司)$/;
const LEGAL_RE = /([\u4e00-\u9fa5A-Za-z0-9·（）()\s]{2,28}?(?:股份有限公司|有限责任公司|有限公司))/g;

const EN_GENERIC = new Set(
  [
    "the",
    "and",
    "for",
    "with",
    "icu",
    "ccu",
    "nicu",
    "hfcwo",
    "copd",
    "emc",
    "iso",
    "fda",
    "ce",
    "nmpa",
    "pid",
    "pdf",
    "app",
    "ai",
    "usb",
    "http",
    "https",
    "html",
    "www",
  ].map((x) => x.toLowerCase())
);

function cleanLeadingLabel(s: string): string {
  let t = s
    .replace(/^[\s\-–—•·*>]+/, "")
    .replace(/^[（(]?[一二三四五六七八九十百0-9]+[）)、.．]\s*/, "")
    .replace(/^(?:综合推荐|推荐|可关注|可以关注|优先关注|优先考虑|重点关注|关注|选择|建议|例如|比如|包括|如|代表品牌|其他品牌|主要品牌|常见品牌|品牌|厂商|厂家|企业|公司|名称)\s*[：:]\s*/, "")
    .replace(/^[“”"'《》【】[\]]+/, "")
    .replace(/[“”"'《》【】[\]]+$/, "")
    .replace(/[：:，,。.;；!！?？]+$/, "")
    .trim();
  return t;
}

function stripLeadingFiller(s: string): string {
  let t = s.trim();
  for (let i = 0; i < 4; i++) {
    const next = t.replace(
      /^(?:根据|据|公开信息|公开资料|公开渠道|资料|信息|显示|查询|整理|统计|其中|例如|比如|包括|推荐|可关注|优先关注|优先考虑|重点关注|关注|选择|考虑|以及|还有|目前|国内|国外|国产|进口|国际|知名|主流|头部|大型|中小型|小型|该|这家|一家|上述|相关|本|某)+/,
      ""
    );
    if (next === t) break;
    t = next;
  }
  // 「专注于...研发的某某科技有限公司」→ 保留最后一个「的」之后的公司名（企业名本身不含「的」）
  const lastDe = t.lastIndexOf("的");
  if (lastDe >= 0 && lastDe < t.length - 3) t = t.slice(lastDe + 1);
  return t.trim();
}

function isGenericChinese(s: string): boolean {
  const low = s.toLowerCase();
  if (CHINESE_GENERIC.has(low)) return true;
  if (/(医用控温仪|控温仪|治疗仪|排痰机|升温毯|降温毯|控温毯|冰毯|冰帽|监护仪|呼吸机|输注泵|注射泵|雾化器)/.test(s)) return true;
  return false;
}

function isLegalCompanyName(s: string): boolean {
  if (!LEGAL_SUFFIX.test(s)) return false;
  if (s.length < 4 || s.length > 30) return false;
  const prefix = s.replace(LEGAL_SUFFIX, "");
  if (prefix.length < 2) return false;
  if (
    /(?:的|了|是|在|有|推荐|关注|建议|选择|优先|包括|例如|比如|其中|根据|公开|信息|显示|资料|一家|这家|该|本|国内|国产|主流|常见|主要|核心|综合|最|较|非常|特别|尤其|相对|比较|通过|适合|专注|致力|主打|布局|覆盖|提供|生产|研发|销售|代理|经销|医院|科室|临床|患者)/.test(
      prefix
    )
  ) {
    return false;
  }
  return true;
}

function isPlausibleBrand(raw: string): boolean {
  let s = cleanLeadingLabel(raw);
  s = stripTrailingParen(s);
  if (!s) return false;
  if (s.length < 2 || s.length > 30) return false;
  if (/[：:，,。；;！!？?\n\r、]/.test(s)) return false;
  if (isLegalCompanyName(s)) return true;
  if (isGenericChinese(s)) return false;
  if (/[\u4e00-\u9fa5]/.test(s)) {
    if (s.length > 14) return false;
    if (!/^[\u4e00-\u9fa5·A-Za-z0-9]+$/.test(s)) return false;
    if (/\d/.test(s)) return false;
    if (BAD_SHORT_WORDS.test(s)) return false;
    return true;
  }
  // 英文品牌 / 产品品牌名：排除型号（含数字）与通用缩写
  if (/^[A-Za-z][A-Za-z0-9&.\-®™ ]{1,24}$/.test(s)) {
    if (/\d/.test(s)) return false;
    if (EN_GENERIC.has(s.toLowerCase())) return false;
    if (/^[A-Z]{2,6}$/.test(s)) return false;
    return true;
  }
  return false;
}

/** 从表格品牌单元格 / 标题 / 列表项中取出候选品牌名 */
function candidateName(raw: string): string {
  let s = cleanMd(raw);
  s = cleanLeadingLabel(s);
  s = stripTrailingParen(s);
  // 去掉品牌名前后残留的说明（如「某某品牌｜本品牌」「某某品牌（型号）」）
  s = s.split(/[|｜/／]/)[0].trim();
  s = s.replace(/^["“”'‘’]+|["“”'‘’]+$/g, "").trim();
  return s;
}

const REGION_HEAD =
  /^(?:中国)?(?:北京|上海|天津|重庆|广东|广州|深圳|江苏|南京|苏州|无锡|常州|徐州|南通|扬州|浙江|杭州|宁波|温州|嘉兴|绍兴|金华|台州|安徽|合肥|芜湖|山东|济南|青岛|烟台|潍坊|临沂|河南|郑州|洛阳|新乡|焦作|许昌|河北|石家庄|唐山|保定|廊坊|湖北|武汉|宜昌|襄阳|湖南|长沙|株洲|四川|成都|绵阳|德阳|福建|福州|厦门|泉州|江西|南昌|赣州|陕西|西安|咸阳|辽宁|沈阳|大连|吉林|长春|黑龙江|哈尔滨|云南|昆明|贵州|贵阳|广西|南宁|柳州|桂林|山西|太原|内蒙古|呼和浩特|新疆|乌鲁木齐|甘肃|兰州|海南|海口|宁夏|银川|青海|西宁|西藏|拉萨|珠海|佛山|东莞|中山|惠州|汕头|江门|肇庆|湛江|茂名|揭阳|潮州|清远|阳江|韶关|河源|梅州|汕尾|云浮|莆田|漳州|龙岩|三明|南平|宁德|景德镇|萍乡|九江|上饶|抚州|宜春|吉安|新余|鹰潭|昆山|张家港|常熟|太仓|江阴|宜兴)(?:市|省|区|县)?/;

const BRAND_INDUSTRY_SUFFIX =
  /(?:医疗|医疗设备|医疗仪器|医用设备|科技|生物|电子|实业|仪器|器械|医药|医学|药业|集团|股份|厂|公司|健康)$/;

/** 未知品牌候选从严判定：企业全称 / 英文品牌 / 2–3 字短品牌 / 带地域前缀或行业后缀的中文品牌名 */
function isLikelyBrandName(name: string): boolean {
  if (!isPlausibleBrand(name)) return false;
  if (isLegalCompanyName(name)) return true;
  if (!/[\u4e00-\u9fa5]/.test(name)) return true;
  if (name.length <= 3) return true;
  if (REGION_HEAD.test(name)) return true;
  if (BRAND_INDUSTRY_SUFFIX.test(name)) return true;
  return false;
}

interface RawCandidate {
  name: string;
  index: number;
  source: BrandOrderItem["source"];
}

const TABLE_BRAND_HEADER = /(品牌|厂商|厂家|企业|公司|品牌\/型号|品牌\/厂商|厂家名称|品牌名称|厂商名称)/;

function extractUnknownCandidates(text: string): RawCandidate[] {
  const out: RawCandidate[] = [];
  const push = (name: string, index: number, source: BrandOrderItem["source"]) => {
    const n = candidateName(name);
    if (!n || !isLikelyBrandName(n)) return;
    out.push({ name: n, index: Math.max(0, index), source });
  };

  const lines = text.split("\n");
  const lineOffsets: number[] = [];
  let off = 0;
  for (const line of lines) {
    lineOffsets.push(off);
    off += line.length + 1;
  }

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    // 1) Markdown 表格：仅取表头含品牌/厂商/厂家列的数据行（高置信）
    if (trimmed.includes("|")) {
      const blockStart = i;
      let j = i;
      while (j < lines.length && lines[j].trim().includes("|")) j++;
      const block = lines.slice(blockStart, j);
      i = j - 1;
      if (block.length >= 2) {
        const splitRow = (line: string) =>
          line
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((c) => c.trim());
        const header = splitRow(block[0]);
        let brandCol = -1;
        for (let c = 0; c < header.length; c++) {
          if (TABLE_BRAND_HEADER.test(cleanMd(header[c]))) {
            brandCol = c;
            break;
          }
        }
        if (brandCol >= 0) {
          for (let r = 1; r < block.length; r++) {
            const rowLine = block[r];
            const cells = splitRow(rowLine);
            if (!cells.length || cells.every((c) => /^\s*:?-{2,}/.test(c))) continue;
            const cell = cells[brandCol];
            if (!cell) continue;
            const rawName = candidateName(cell.split(/<br\s*\/?>/i)[0]);
            if (!rawName) continue;
            const lineOff = lineOffsets[blockStart + r] ?? 0;
            const idxInLine = rowLine.indexOf(cell);
            push(rawName, lineOff + Math.max(0, idxInLine), "table");
          }
        }
      }
      continue;
    }

    // 2) 标题 / 编号条目：只接受「独立成行的品牌条目」，不做字段值猜测
    const isHeading = /^\s{0,3}#{1,6}\s+/.test(raw);
    const isList = /^\s*(?:[-*+]\s+|\d+[.)、]\s*)/.test(raw);
    if (!isHeading && !isList) continue;

    const body = raw.replace(/^\s{0,3}(?:#{1,6}\s+|[-*+]\s+|\d+[.)、]\s*)/, "").trim();
    // 带冒号的多为「字段：值」「小节：说明」「综合推荐：某公司」，公司全称由全文企业名正则处理，列表由「可关注：」正则处理
    if (/[：:]/.test(body)) continue;
    // 含句读的说明句、场景句不是品牌条目
    if (/[，,。；;！!？?、]/.test(body)) continue;

    const cleanBody = cleanMd(body);
    let nm = candidateName(cleanBody);
    if (!nm) continue;

    if (isList) {
      // 列表项仅接受以加粗品牌名开头的条目（如「- **广州宝瑞**」），普通说明 bullet 不算品牌
      const boldHead = /^\*\*([^*]+)\*\*/.exec(body);
      if (!boldHead) continue;
      nm = candidateName(boldHead[1]);
    }
    if (!nm || !isPlausibleBrand(nm)) continue;
    const lineOff = lineOffsets[i];
    push(nm, lineOff + Math.max(0, raw.indexOf(nm.slice(0, 2))), isHeading ? "heading" : "list");
  }

  // 3) 全文中的企业全称（有限责任公司 / 股份有限公司 / 有限公司）
  LEGAL_RE.lastIndex = 0;
  let lm: RegExpExecArray | null;
  while ((lm = LEGAL_RE.exec(text))) {
    let s = cleanMd(lm[1]);
    s = s.replace(/^[\s\-–—•·*>：:，,。；;]+/, "");
    s = stripLeadingFiller(s);
    if (isLegalCompanyName(s)) {
      const idx = text.indexOf(s, Math.max(0, lm.index - 2));
      push(s, idx >= 0 ? idx : lm.index, "company");
    }
  }

  // 4) 正文中的「可关注：A、B、C」式品牌列表（仅列出短品牌名，不取字段值）
  const listLabelRe =
    /(?:可关注|可以关注|优先关注|推荐|包括|例如|比如|代表品牌|其他品牌|主要品牌|常见品牌|国产厂商包括)[：:][ \t]*([^\n。；;\-*•]{2,100})/g;
  let gm: RegExpExecArray | null;
  while ((gm = listLabelRe.exec(text))) {
    const tail = gm[1];
    // 含句读/句式的不当作品牌列表
    if (/[的是在有为与和及等吗呢]/.test(tail)) continue;
    const base = gm.index + gm[0].length - tail.length;
    let cursor = 0;
    for (const part of tail.split(/[、，,]/)) {
      const inside = part.split(/[（(]/)[0].trim();
      const pos = tail.indexOf(part, cursor);
      cursor = pos >= 0 ? pos + part.length : cursor;
      const nm = candidateName(inside);
      if (nm && isPlausibleBrand(nm)) push(nm, base + Math.max(0, pos), "listAfterLabel");
    }
  }

  return out;
}

function normKey(s: string): string {
  return cleanMd(s)
    .toLowerCase()
    .replace(/[（(][^）)]*[）)]/g, "")
    .replace(/[\s·・.\-—]/g, "");
}

export function buildBrandOrder(text: string, db: DB): BrandOrderItem[] {
  const raw = String(text ?? "");
  if (!raw.trim()) return [];
  const lower = raw.toLowerCase();

  // 1) 已知实体：本品牌 + 全部竞品库（跨产品组，位次是回答内所有品牌的绝对先后）
  const known: BrandOrderItem[] = [];
  const selfTerms = selfTermsOf(db);
  const selfIdx = firstIndexOf(lower, selfTerms);
  if (selfIdx >= 0) {
    known.push({ id: "self", name: db.brand.shortName, isSelf: true, known: true, index: selfIdx, source: "known" });
  }
  for (const c of db.competitors) {
    const terms = c.aliases?.length ? c.aliases : deriveAliases(c.name);
    const i = firstIndexOf(lower, terms);
    if (i >= 0) {
      known.push({ id: c.id, name: c.name, isSelf: false, known: true, index: i, source: "known" });
    }
  }
  known.sort((a, b) => a.index - b.index);

  // 2) 未知品牌候选
  const rawUnknown = extractUnknownCandidates(raw);
  // 过滤与本品牌 / 竞品库识别词重叠的候选（包括全称包含简称的情况）
  const knownTerms = Array.from(
    new Set([
      ...selfTerms,
      ...db.competitors.flatMap((c) => {
        const al = c.aliases?.length ? c.aliases : deriveAliases(c.name);
        return [c.name, ...al].map((x) => String(x ?? "").trim().toLowerCase()).filter((x) => x.length >= 2);
      }),
    ])
  );
  const overlapsKnown = (name: string): boolean => {
    const k = normKey(name);
    if (!k) return true;
    return knownTerms.some((t) => {
      const nk = normKey(t);
      if (!nk) return false;
      return k === nk || (k.length >= 2 && nk.length >= 2 && (k.includes(nk) || nk.includes(k)));
    });
  };

  interface Clustered {
    name: string;
    key: string;
    index: number;
    source: BrandOrderItem["source"];
  }
  const clusters: Clustered[] = [];
  const sortedUnknown = rawUnknown
    .filter((x) => !overlapsKnown(x.name))
    .sort((a, b) => a.index - b.index || b.name.length - a.name.length);
  for (const u of sortedUnknown) {
    const k = normKey(u.name);
    if (!k || k.length < 2) continue;
    // 与已有未收录候选同名 / 互相包含（如「柏达」与「长春市柏达医疗设备有限责任公司」）归为同一品牌
    const hit = clusters.find((c) => c.key === k || (c.key.length >= 2 && k.length >= 2 && (c.key.includes(k) || k.includes(c.key))));
    if (hit) {
      hit.index = Math.min(hit.index, u.index);
      // 取更完整（更长）的名称展示
      if (u.name.length > hit.name.length) {
        hit.name = u.name;
        hit.key = normKey(u.name);
      }
      continue;
    }
    clusters.push({ name: u.name, key: k, index: u.index, source: u.source });
  }

  const unknownItems: BrandOrderItem[] = clusters.map((c) => ({
    name: c.name,
    isSelf: false,
    known: false,
    index: c.index,
    source: c.source,
  }));

  return [...known, ...unknownItems].sort((a, b) => a.index - b.index || (a.known === b.known ? 0 : a.known ? -1 : 1));
}
