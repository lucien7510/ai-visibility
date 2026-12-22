import fs from "fs/promises";
import path from "path";
import { emptyDb, specsByProduct } from "./seed";
import { normalizeAliases, normalizeBrandAssets, normalizeCustomerCases, normalizeHonors, normalizeModels, normalizePatents, normalizeSocial } from "./kb";
import { normalizeQuestionsForDb } from "./questions";
import { inferCompetitorProductId, normalizeCompetitors } from "./competitors";
import { mergeEngines, PLATFORM_MAP } from "./platforms";
import { normalizeEngineEnabled } from "./platform-keys";
import { normalizeSources, rebuildSourcesFromAnswers } from "./sources";
import { classifyFatalError, truncateError } from "./errors";
import type { ContactItem, DB, Product } from "./types";

const DIR = path.join(process.cwd(), ".data");
const FILE = path.join(DIR, "db.json");

let chain: Promise<unknown> = Promise.resolve();

interface LegacyFact {
  key?: string;
  value?: string;
  status?: string;
}

/**
 * 把旧版（v1）数据升级到 v2：
 * 品牌档案补全新增字段；旧 brandFacts 中的电话迁到 contacts；
 * 旧产品的参数从 specsByProduct 并入 product.specs；资质从模板常量迁到 db.certs。
 */
function migrate(raw: Record<string, unknown>): DB {
  const seed = emptyDb();
  const rawVersion = Number(raw.version ?? 0);
  const rawBrand = (raw.brand ?? {}) as Record<string, unknown>;

  let contacts: ContactItem[];
  if (Array.isArray(raw.contacts)) {
    contacts = raw.contacts as ContactItem[];
  } else {
    // 旧版：从 brandFacts 里把电话搬过来
    const legacy = (Array.isArray(raw.brandFacts) ? raw.brandFacts : []) as LegacyFact[];
    const found: ContactItem[] = [];
    legacy.forEach((f, i) => {
      const k = String(f.key ?? "");
      const v = String(f.value ?? "").trim();
      if (/电话|手机|邮箱|微信/.test(k) && v && !/待补录|待补充/.test(v)) {
        found.push({ id: `c${i + 1}`, label: k, value: v, note: "" });
      }
    });
    contacts = found.length ? found : seed.contacts;
  }

  let products: Product[];
  // 空数组是合法状态（用户删光了产品/服务），不能回填种子数据
  if (Array.isArray(raw.products)) {
    products = (raw.products as Partial<Product>[]).map((p) => {
      const base = seed.products.find((s) => s.id === p.id);
      const specs =
        Array.isArray(p.specs) && p.specs.length
          ? p.specs
          : base?.specs ?? (p.id && specsByProduct[p.id] ? specsByProduct[p.id] : []);
      // v4：单个 model / category → 多个规格型号 models
      const rawP = p as Partial<Product> & { model?: unknown; category?: unknown };
      const models =
        rawP.models !== undefined
          ? normalizeModels(rawP.models)
          : rawP.model
            ? normalizeModels(rawP.model)
            : base?.models
              ? [...base.models]
              : [];
      return {
        id: String(p.id ?? base?.id ?? `p_${Math.random().toString(36).slice(2, 8)}`),
        kind: p.kind === "service" ? "service" : "product",
        name: String(p.name ?? base?.name ?? ""),
        // 别名（多个用逗号分隔）；旧数据没有该字段时置空
        aliases: normalizeAliases(p.aliases ?? base?.aliases ?? []),
        models,
        summary: String(p.summary ?? base?.summary ?? ""),
        details: String(p.details ?? base?.details ?? ""),
        specs: specs.map((s) => ({ key: String(s.key ?? ""), value: String(s.value ?? "") })),
        certNo: String(p.certNo ?? ""),
        certStatus: p.certStatus === "confirmed" ? "confirmed" : "pending",
        status: p.status === "draft" ? "draft" : "active",
        highlights: Array.isArray(p.highlights) ? p.highlights.map(String) : base?.highlights ?? [],
        images: Array.isArray(p.images) ? p.images : [],
        brochures: Array.isArray(p.brochures) ? p.brochures : [],
      };
    });
  } else {
    products = seed.products;
  }

  const brand = {
    ...seed.brand,
    ...rawBrand,
    assets: normalizeBrandAssets(rawBrand.assets ?? []),
    aliases: Array.isArray(rawBrand.aliases) ? (rawBrand.aliases as string[]) : seed.brand.aliases,
    // v3：客户案例 / 知识产权 / 荣誉资质 改为结构化条目，旧的纯文本按行迁移
    customers: normalizeCustomerCases(rawBrand.customers ?? []),
    patents: normalizePatents(rawBrand.patents ?? []),
    honors: normalizeHonors(rawBrand.honors ?? []),
    // v4：官方社媒改为结构化账号（平台 / 账号名 / 主页地址），旧的文本数组按「平台：账号」迁移
    social: normalizeSocial(rawBrand.social ?? []),
    keywords: Array.isArray(rawBrand.keywords) ? (rawBrand.keywords as string[]) : seed.brand.keywords,
  };

  // v4：取消独立的「资质文件」大类（db.certs），旧数据里的 certs 不再读取
  const rest = { ...raw };
  delete rest.certs;
  // 已下线的「问题集诊断」字段清理
  delete rest.questionDiagnosis;

  const out = {
    ...seed,
    ...rest,
    version: 17,
    brand,
    contacts,
    products,
    // v6：竞品区分来源（用户设定的对标竞品 / 诊断识别出的其他竞品）并支持备注；旧数据默认对标竞品
    competitors: Array.isArray(raw.competitors)
      ? normalizeCompetitors(raw.competitors)
      : normalizeCompetitors(seed.competitors),
    dismissedCompetitors: Array.isArray(raw.dismissedCompetitors)
      ? Array.from(new Set(raw.dismissedCompetitors.map((x) => String(x ?? "").trim().toLowerCase()).filter(Boolean)))
      : [],
    // v5：问题集基线补齐 选题类型 / 目标人群及场景 字段，兼容旧版字段缺失
    questions: normalizeQuestionsForDb(
      Array.isArray(raw.questions) && raw.questions.length ? raw.questions : seed.questions,
      products.map((p) => p.id)
    ),
    // v9：采集平台再扩展 6 家（智谱清言 / 讯飞星火 / 阶跃星辰 / MiniMax 海螺 / 百川 / 零一万物），mergeEngines 自动补齐新平台
    engines: mergeEngines(raw.engines),
    runs: (raw.runs as DB["runs"]) ?? [],
    answers: (raw.answers as DB["answers"]) ?? [],
    settings: { ...seed.settings, ...((raw.settings as Record<string, unknown>) ?? {}) },
  } as DB;
  // v10：竞品按产品 / 服务归属（productId）。旧数据按最近回答里问题绑定的产品 / 服务自动归属，归属不到的置空
  for (const c of out.competitors) {
    if (c.productId && !out.products.some((p) => p.id === c.productId)) c.productId = null;
    if (!c.productId && rawVersion < 10) {
      c.productId = inferCompetitorProductId(c, out.products, out.questions, out.answers);
    }
  }
  // v8：信源资产归档（跨轮累计，按 URL 去重）；旧库没有归档时从历史回答重建
  out.sources = Array.isArray(raw.sources) ? normalizeSources(raw.sources) : rebuildSourcesFromAnswers(out);
  // v14：诊断前竞品调研记录（按产品/服务），竞品支持调研来源、代表型号 / 官网 / 完善度字段
  out.researchLogs =
    raw.researchLogs && typeof raw.researchLogs === "object" && !Array.isArray(raw.researchLogs)
      ? (raw.researchLogs as DB["researchLogs"])
      : {};
  // v15：竞品洞察候选池（疑似竞品）：兼容旧库初始化为空数组，保留已有候选
  out.competitorCandidates = Array.isArray(raw.competitorCandidates)
    ? (raw.competitorCandidates as DB["competitorCandidates"])
    : [];
  // 快照公开分享链接（token → 快照 id）
  out.shareLinks = Array.isArray(raw.shareLinks)
    ? (raw.shareLinks as DB["shareLinks"])
    : [];
  // v17：官方 API 联网搜索适配（DeepSeek / 百炼千帆 / 智谱 / Kimi / 混元）：
  // - 已适配内置联网的平台打开联网开关（非方舟平台无手动开关，按平台能力统一启用）
  // - 仍是旧默认模型名的，切换为官方推荐且支持联网的模型名
  const legacyModelFix: Record<string, string> = {
    deepseek: "deepseek-chat",
    kimi: "kimi-latest",
    wenxin: "ernie-4.5-turbo-128k",
  };
  for (const e of out.engines) {
    if (e.provider === "ark") continue;
    const def = PLATFORM_MAP[e.id];
    if (!def) continue;
    if (def.searchMode !== "none") e.search = true;
    if (legacyModelFix[e.id] && e.model === legacyModelFix[e.id]) e.model = def.defaultModel;
  }
  // v12：启用状态与配置联动——未配置 API Key 的平台自动关闭启用（配置后由保存接口自动打开，已配置可手动关闭）
  normalizeEngineEnabled(out);
  // v13：兼容旧采集记录——旧逻辑遇到预算不足 / 配置错误仍逐题重试并记满错误，补记为平台级异常（整平台本轮不计入统计）；
  // 另把因服务中断长时间停留在 running 的任务标记为已中止，避免前端一直显示采集中
  for (const r of out.runs) {
    if (!r.engineErrors) {
      const byEngine = new Map<string, DB["answers"]>();
      for (const a of out.answers) {
        if (a.runId !== r.id) continue;
        const arr = byEngine.get(a.engineId) ?? [];
        arr.push(a);
        byEngine.set(a.engineId, arr);
      }
      byEngine.forEach((arr, engineId) => {
        if (!arr.length || !arr.every((a) => !!a.error)) return;
        const hit = classifyFatalError(arr[0].error ?? "");
        if (!hit) return;
        r.engineErrors = {
          ...(r.engineErrors ?? {}),
          [engineId]: {
            category: hit.category,
            label: hit.label,
            message: truncateError(arr[0].error),
            at: arr[0].createdAt || r.startedAt,
          },
        };
      });
    }
    if (r.status === "running" && Date.now() - new Date(r.startedAt).getTime() > 10 * 60 * 1000) {
      r.status = "aborted";
      r.finishedAt = r.finishedAt ?? new Date().toISOString();
      r.skipped = Math.max(0, r.total - r.done);
      r.error = r.error ?? "诊断进程中断，任务未完成；请重新发起诊断。";
    }
  }
  return out;
}

export async function readDb(): Promise<DB> {
  let rawText: string | null = null;
  try {
    rawText = await fs.readFile(FILE, "utf8");
  } catch {
    rawText = null;
  }
  if (rawText === null) {
    const db = emptyDb();
    await fs.mkdir(DIR, { recursive: true });
    await fs.writeFile(FILE, JSON.stringify(db, null, 2), "utf8");
    return db;
  }
  const raw = JSON.parse(rawText) as Record<string, unknown>;
  const wasLegacy =
    raw.version !== 17 || !Array.isArray(raw.contacts) || !Array.isArray(raw.sources) || "questionDiagnosis" in raw;
  const db = migrate(raw);
  // 迁移只发生一次；写回失败不影响读取（下次再迁移）
  if (wasLegacy) {
    try {
      await writeDb(db);
    } catch {
      /* ignore */
    }
  }
  return db;
}

export async function writeDb(db: DB): Promise<void> {
  await fs.mkdir(DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), "utf8");
  await fs.rename(tmp, FILE);
}

/** 串行化读改写，避免并发写入互相覆盖 */
export function mutate<T>(fn: (db: DB) => T | Promise<T>): Promise<T> {
  const next = chain.then(async () => {
    const db = await readDb();
    const res = await fn(db);
    await writeDb(db);
    return res;
  });
  chain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}
