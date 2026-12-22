import { buildBrandOrder, selfTermsOf } from "./brands";
import { cleanNote, deriveAliases, nextCompetitorId, withDerivedAliases } from "./competitors";
import { mutate, readDb } from "./db";
import { activeEngines, engineKey } from "./platform-keys";
import { askArk } from "./providers/ark";
import type { CompetitorSeed, DB } from "./types";

const clean = (s: unknown) => String(s ?? "").trim().replace(/\s+/g, " ");

const GENERIC_NAMES = new Set(
  [
    "医用控温仪", "控温仪", "亚低温治疗仪", "医用控温毯", "升温毯", "充气式升温毯", "控温毯", "降温毯", "冰毯", "冰帽",
    "排痰机", "振动排痰机", "背心式排痰机", "手持式排痰机", "全胸式排痰机", "叩击式排痰机", "医疗器械", "医疗设备",
    "国产品牌", "国际品牌", "进口品牌", "知名品牌", "主流品牌", "其他品牌", "品牌", "厂商", "厂家", "本品牌",
  ].map((x) => x.toLowerCase())
);

const REGION_OR_SUFFIX =
  /^(?:中国)?(?:北京|上海|天津|重庆|广东|广州|深圳|江苏|南京|苏州|浙江|杭州|宁波|安徽|合肥|山东|济南|青岛|河南|郑州|河北|石家庄|湖北|武汉|湖南|长沙|四川|成都|福建|福州|厦门|江西|南昌|陕西|西安|辽宁|沈阳|大连|吉林|长春|黑龙江|哈尔滨|云南|昆明|贵州|贵阳|广西|南宁|山西|太原|内蒙古|新疆|甘肃|海南|银川|西藏|珠海|佛山|东莞|中山|惠州|汕头|江门|肇庆|湛江)|(?:医疗|科技|生物|电子|实业|仪器|器械|医药|医学|药业|集团|股份|厂|公司)$/i;

interface ResearchItem {
  name: string;
  aliases: string[];
  models: string[];
  website: string;
  note: string;
  confidence: "high" | "medium";
}

function normKey(s: string): string {
  return clean(s)
    .toLowerCase()
    .replace(/[（(][^）)]*[）)]/g, "")
    .replace(/[\s·・.\-—]/g, "");
}

function parseItems(text: string): unknown[] {
  const cleaned = String(text ?? "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start >= 0 && end > start) {
    try {
      const arr = JSON.parse(cleaned.slice(start, end + 1));
      if (Array.isArray(arr)) return arr;
    } catch {
      /* 继续尝试整体解析 */
    }
  }
  try {
    const obj = JSON.parse(cleaned);
    if (Array.isArray(obj)) return obj;
    if (Array.isArray(obj?.competitors)) return obj.competitors;
    if (Array.isArray(obj?.items)) return obj.items;
  } catch {
    /* ignore */
  }
  return [];
}

function normalizeItems(raw: unknown[], db: DB): ResearchItem[] {
  const selfTerms = selfTermsOf(db).map(normKey).filter((x) => x.length >= 2);
  const out: ResearchItem[] = [];
  const taken = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const name = clean(o.name);
    if (name.length < 2 || name.length > 30) continue;
    const nk = normKey(name);
    if (!nk || taken.has(nk)) continue;
    if (GENERIC_NAMES.has(name.toLowerCase())) continue;
    if (selfTerms.some((t) => nk === t || nk.includes(t) || t.includes(nk))) continue;
    if (/(有限责任公司|股份有限公司|有限公司)$/.test(name)) {
      // 企业全称可用；其他长句不接收
    } else if (name.length > 14) continue;
    const aliasValid = (x: string): boolean => {
      const v = clean(x);
      if (v.length < 2 || v.length > 24) return false;
      if (v.toLowerCase() === name.toLowerCase()) return false;
      if (GENERIC_NAMES.has(v.toLowerCase())) return false;
      const vk = normKey(v);
      if (!vk || selfTerms.some((t) => vk === t || vk.includes(t) || t.includes(vk))) return false;
      // 过短的纯英文缩写（如 BD）容易误命中正文，不作为识别词
      if (/^[A-Za-z0-9]{2,3}$/.test(v)) return false;
      if (/^\d+$/.test(v)) return false;
      return true;
    };
    const aliasesRaw = Array.isArray(o.aliases) ? o.aliases.map((x) => clean(x)).filter(aliasValid) : [];
    const aliases = Array.from(
      new Set([...aliasesRaw, ...deriveAliases(name)].map((x) => x.trim()).filter(aliasValid))
    ).slice(0, 8);
    const models = Array.isArray(o.models)
      ? Array.from(new Set(o.models.map((x) => clean(x)).filter((x) => x.length >= 1 && x.length <= 40))).slice(0, 6)
      : [];
    const website = clean(o.website).slice(0, 120);
    const note = cleanNote(o.note).slice(0, 300);
    const confidence: "high" | "medium" = o.confidence === "medium" ? "medium" : "high";
    // 至少要有品牌名；名称短且无地域/行业特征、又不带企业后缀的当作低置信度丢弃
    const hasEnglish = /[A-Za-z]/.test(name);
    const hasChinese = /[\u4e00-\u9fa5]/.test(name);
    const isLegal = /(有限责任公司|股份有限公司|有限公司)$/.test(name);
    const shortOk = hasChinese && name.length <= 3;
    if (!isLegal && hasChinese && !hasEnglish && name.length > 3 && !REGION_OR_SUFFIX.test(name)) continue;
    if (!hasChinese && !hasEnglish) continue;
    taken.add(nk);
    out.push({ name, aliases, models, website, note, confidence });
    if (out.length >= 24) break;
  }
  // high 优先
  out.sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === "high" ? -1 : 1));
  return out;
}

function existingSummary(comps: CompetitorSeed[]): string {
  return comps
    .slice(0, 24)
    .map((c) => {
      const parts = [c.name];
      if (c.aliases?.length) parts.push(`简称:${c.aliases.slice(0, 5).join("/")}`);
      if (c.models?.length) parts.push(`型号:${c.models.slice(0, 4).join("/")}`);
      return parts.join(" ");
    })
    .join("\n")
    .slice(0, 2600);
}

function previousUnknownCandidates(db: DB, runId: string, productId: string): { name: string; count: number }[] {
  const prev = db.runs
    .filter((r) => r.id !== runId && (r.status === "done" || r.status === "aborted"))
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0];
  if (!prev) return [];
  const qids = new Set(db.questions.filter((q) => (q.productId ?? null) === (productId ?? null)).map((q) => q.id));
  if (!qids.size) return [];
  const count = new Map<string, { name: string; count: number }>();
  for (const a of db.answers) {
    if (a.runId !== prev.id || a.error || !a.text || !qids.has(a.qid)) continue;
    const order = buildBrandOrder(a.text, db);
    for (const e of order) {
      if (e.known) continue;
      const k = normKey(e.name);
      if (!k) continue;
      const cur = count.get(k) ?? { name: e.name, count: 0 };
      cur.count += 1;
      if (e.name.length > cur.name.length) cur.name = e.name;
      count.set(k, cur);
    }
  }
  return Array.from(count.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);
}

function buildPrompt(
  db: DB,
  product: { id: string; name: string; kind: string },
  existing: CompetitorSeed[],
  unknowns: { name: string; count: number }[]
): string {
  const productModels = Array.from(
    new Set(
      db.questions
        .filter((q) => q.productId === product.id)
        .slice(0, 6)
        .map((q) => q.text)
    )
  ).slice(0, 4);
  const brandInfo = [
    `本品牌：${db.brand.name || db.brand.shortName}（简称：${db.brand.shortName}；别名：${(db.brand.aliases ?? []).slice(0, 6).join("、")}）`,
    `官网：${db.brand.site || "未填"}`,
    `产品/服务：${product.name}（${product.kind === "service" ? "服务" : "产品"}）`,
    productModels.length ? `相关问题示例：${productModels.join("；")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const unknownText = unknowns.length
    ? unknowns.map((u) => `${u.name}（上轮出现 ${u.count} 次）`).join("、").slice(0, 600)
    : "无";
  return [
    "你是医疗器械 / 医疗设备行业的竞品调研助手。请在正式诊断采样前，针对下面的产品/服务做一次竞品品牌调研，完善「竞品词典」。",
    "",
    brandInfo,
    "",
    "已录入的竞品（可能有信息缺失，需要补全简称 / 代表型号 / 官网 / 备注）：",
    existingSummary(existing) || "暂无",
    "",
    `上一轮 AI 回答中出现但竞品库尚未收录的品牌候选：${unknownText}`,
    "",
    "请联网检索并整理该产品/服务在中国市场的主要竞品品牌 / 厂商（含国产与进口品牌、常被 AI 问答一起比较的厂商），输出 JSON 数组，每项：",
    '{"name":"企业或品牌完整常用名（2-30字，优先企业全称）","aliases":["回答中可能出现的简称/英文名/曾用名，1-5个"],"models":["代表产品型号或系列，0-6个"],"website":"官网域名（无则空字符串）","note":"30-80字定位/主打产品/价格带/优势，不编造","confidence":"high或medium"}',
    "",
    "严格要求：",
    "1. 不得包含本品牌及其别名；不要把产品品类词（如医用控温仪、升温毯、排痰机）、医院、媒体平台、网站名当作品牌；",
    "2. 既包含新发现的竞品，也可输出已录入竞品以补全缺失字段；已有信息不要改写编造；",
    "3. 重点覆盖上一轮未收录候选，以及招投标 / 临床常见主流品牌；最多 14 项，按重要性排序；",
    "4. 只输出 JSON 数组，不要任何解释或 Markdown。",
  ].join("\n");
}

export interface ResearchRunResult {
  ok: boolean;
  note: string;
}

/**
 * 诊断前竞品调研（每轮采集开始前执行，失败不阻塞诊断）：
 * - 对每个本轮涉及的产品/服务，调用支持联网检索的已启用方舟模型，补充/完善竞品词典；
 * - 新发现的竞品先标记为「初步（待完善）」，之后每轮诊断都会继续补全简称 / 型号 / 备注；
 * - 用户手动维护的备注不被覆盖；已移除的竞品不会重新加回。
 */
export async function researchForRun(runId: string, productIds?: (string | null)[]): Promise<ResearchRunResult> {
  const db = await readDb();
  const run = db.runs.find((r) => r.id === runId);
  if (!run) return { ok: false, note: "" };

  // 本轮涉及的产品 / 服务（传入 qids 时只调研本轮涉及产品；否则按全部启用题目）
  const scopePids = productIds
    ? productIds
    : db.questions.filter((q) => q.enabled).map((q) => q.productId);
  const pids = Array.from(new Set(scopePids.filter((p): p is string => !!p && db.products.some((x) => x.id === p))));
  if (!pids.length) return { ok: false, note: "竞品调研跳过：没有绑定产品/服务的启用题目" };

  const engines = activeEngines(db);
  const eng = engines.find((e) => e.provider === "ark" && e.search !== false);
  if (!eng) {
    const note = "竞品调研跳过：未启用支持联网检索的火山方舟模型（位次仍按回答中全部品牌首次出现顺序计算）";
    await mutate((d) => {
      const logs = { ...(d.researchLogs ?? {}) };
      const now = new Date().toISOString();
      for (const pid of pids) logs[pid] = { at: now, status: "failed", added: 0, updated: 0, note };
      d.researchLogs = logs;
    });
    return { ok: false, note };
  }
  const key = engineKey(db, eng);
  if (!key) return { ok: false, note: "竞品调研跳过：方舟 API Key 未配置" };

  const tasks = pids.map(async (pid) => {
    const product = db.products.find((p) => p.id === pid)!;
    const existing = db.competitors.filter((c) => (c.productId ?? null) === pid);
    const unknowns = previousUnknownCandidates(db, runId, pid);
    const prompt = buildPrompt(db, { id: product.id, name: product.name, kind: product.kind }, existing, unknowns);
    try {
      const r = await askArk({
        apiKey: key,
        baseUrl: db.settings.arkBaseUrl,
        model: eng.model,
        question: prompt,
        search: true,
        temperature: 0.1,
        timeoutMs: 90000,
        maxOutputTokens: 16384,
      });
      const parsed = parseItems(r.text);
      const items = normalizeItems(parsed, db);
      console.warn("[research-debug]", pid, "rawLen", r.text.length, "parsed", parsed.length, "items", items.length, "head", r.text.slice(0, 260));
      return { pid, items, error: null as string | null };
    } catch (e) {
      return { pid, items: [] as ResearchItem[], error: e instanceof Error ? e.message : String(e) };
    }
  });
  const results = await Promise.all(tasks);

  const merged = await mutate((d) => {
    const now = new Date().toISOString();
    const logs = { ...(d.researchLogs ?? {}) };
    const dismissed = new Set((d.dismissedCompetitors ?? []).map((x) => normKey(x)));
    let addedTotal = 0;
    let updatedTotal = 0;
    const failedNotes: string[] = [];

    for (const res of results) {
      if (res.error) {
        logs[res.pid] = { at: now, status: "failed", added: 0, updated: 0, note: res.error.slice(0, 180) };
        const pname = d.products.find((p) => p.id === res.pid)?.name ?? res.pid;
        failedNotes.push(`${pname}：${res.error.slice(0, 80)}`);
        continue;
      }
      let added = 0;
      let updated = 0;
      const existing = d.competitors.filter((c) => (c.productId ?? null) === res.pid);
      for (const it of res.items) {
        const ckeys = [it.name, ...it.aliases].map(normKey).filter((x) => x.length >= 2);
        if (dismissed.has(normKey(it.name)) || ckeys.some((k) => dismissed.has(k))) continue;
        const hit = existing.find((c) => {
          const hkeys = [c.name, ...(c.aliases ?? []), ...deriveAliases(c.name)].map(normKey).filter((x) => x.length >= 2);
          return ckeys.some((ck) => hkeys.some((hk) => ck === hk || (ck.length >= 3 && hk.length >= 3 && (ck.includes(hk) || hk.includes(ck)))));
        });
        if (hit) {
          let changed = false;
          // 已有竞品不追加调研给的简称，避免把「黑马」这类通用词误当识别词；
          // 仅补全型号 / 官网 / 备注（不覆盖用户已填备注）

          const models = Array.from(new Set([...(hit.models ?? []), ...it.models])).slice(0, 8);
          if (models.length > (hit.models?.length ?? 0)) {
            hit.models = models;
            changed = true;
          }
          if (!hit.website && it.website) {
            hit.website = it.website;
            changed = true;
          }
          if (!hit.note && it.note) {
            hit.note = it.note;
            changed = true;
          } else if (hit.origin !== "user" && hit.profileStatus === "provisional" && it.note && it.note.length > (hit.note?.length ?? 0) + 10) {
            hit.note = it.note;
            changed = true;
          }
          if (changed) {
            updated++;
            if (hit.profileStatus === "provisional" && hit.models?.length && hit.aliases?.length && hit.note) {
              hit.profileStatus = "enriched";
            }
          }
          continue;
        }
        if (added >= 8) continue;
        const item: CompetitorSeed = {
          id: nextCompetitorId(d.competitors),
          name: it.name,
          aliases: withDerivedAliases(it.name, it.aliases),
          note: it.note,
          models: it.models.length ? it.models : undefined,
          website: it.website || undefined,
          origin: "research",
          productId: res.pid,
          profileStatus: "provisional",
          discoveredAt: now,
          discoveredRunId: runId,
        };
        d.competitors.push(item);
        existing.push(item);
        added++;
      }
      logs[res.pid] = { at: now, status: "ok", added, updated };
      addedTotal += added;
      updatedTotal += updated;
    }
    d.researchLogs = logs;
    return { addedTotal, updatedTotal, failedNotes };
  });

  const parts: string[] = [];
  if (merged.failedNotes.length === results.length) {
    parts.push(`竞品调研未完成：${merged.failedNotes.join("；")}`);
    parts.push("本轮已继续诊断，位次仍按回答内全部品牌首次出现顺序计算（含未收录品牌）");
    return { ok: false, note: parts.join("；") };
  }
  if (merged.addedTotal || merged.updatedTotal) {
    parts.push(`竞品调研完成：新增 ${merged.addedTotal} 个、完善 ${merged.updatedTotal} 个竞品信息`);
  } else {
    parts.push("竞品调研完成：本轮无需新增竞品，词典已是最新");
  }
  if (merged.failedNotes.length) parts.push(`部分产品调研未完成：${merged.failedNotes.join("；")}`);
  if (merged.addedTotal) parts.push("新调研竞品标记为「待完善」，后续诊断会自动补全简称/型号/备注");
  return { ok: merged.failedNotes.length === 0, note: parts.join("；") };
}
