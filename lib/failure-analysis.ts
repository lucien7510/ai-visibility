import fs from "node:fs";
import path from "node:path";
import { classifyFatalError } from "./errors";
import { isEngineConfigured } from "./platform-keys";
import type { DB, EngineConfig, Run } from "./types";

export type FailureCategory = "quota" | "auth" | "model" | "endpoint" | "config" | "transient" | "unknown";

export interface FailureEvent {
  runId: string;
  runAt: string;
  at: string;
  engineId: string;
  engineName: string;
  model: string;
  qid?: string;
  category: FailureCategory;
  label: string;
  message: string;
  advice: string;
  fatal: boolean;
}

export interface FailureCategoryStat {
  category: FailureCategory;
  label: string;
  count: number;
  platforms: string[];
  advice: string;
}

export interface FailurePlatformStat {
  engineId: string;
  engineName: string;
  model: string;
  configured: boolean;
  enabled: boolean;
  count: number;
  affectedRuns: number;
  categories: FailureCategory[];
  latest: FailureEvent;
}

export interface FailureAnalysis {
  generatedAt: string;
  runsAnalyzed: number;
  windowFrom?: string;
  windowTo?: string;
  latestRun: {
    id: string;
    startedAt: string;
    finishedAt?: string;
    status: string;
    total: number;
    done: number;
    failed: number;
    skipped: number;
    expectedPlatforms: number;
    failedPlatforms: { id: string; name: string; label: string }[];
    health: "ok" | "partial" | "all_failed" | "transient" | "none";
    healthLabel: string;
  } | null;
  summary: string;
  totalFailures: number;
  failedRuns: number;
  categories: FailureCategoryStat[];
  platforms: FailurePlatformStat[];
  latestFailures: FailureEvent[];
  recentFailures: FailureEvent[];
  advice: { tone: "err" | "warn" | "info"; title: string; text: string }[];
  log: { file: string; exists: boolean; entries: number; updatedAt?: string };
}

const CATEGORY_LABEL: Record<FailureCategory, string> = {
  quota: "预算 / 额度不足",
  auth: "API Key / 鉴权配置错误",
  model: "模型 / 请求参数错误",
  endpoint: "接口地址 / 网络不可达",
  config: "配置不完整",
  transient: "单题临时异常（超时 / 限流 / 5xx）",
  unknown: "其他未知错误",
};

/** 按类别 + 具体报错内容生成可执行建议 */
export function adviceFor(category: FailureCategory, message: string): string {
  const msg = (message ?? "").toLowerCase();
  switch (category) {
    case "quota":
      if (/agent plan|afp|overdraft|透支/.test(msg)) {
        return "火山方舟 Agent Plan 配额已用尽：请到火山引擎控制台购买额外配额或开启透支（Overdraft），或换用有余额的 API Key / 普通方舟地址后重试。";
      }
      if (/billing|payment|欠费|余额|arrearage/.test(msg)) {
        return "账户余额不足或已欠费：请到对应平台控制台充值 / 结清欠费，确认额度恢复后重新发起诊断。";
      }
      return "平台额度 / 预算已用尽：请到对应平台控制台充值或购买额度，或更换有余额的 API Key 后重新发起诊断。";
    case "auth":
      if (/sk-sp-|coding\s*plan|coding_plan|token\s*plan/.test(msg)) {
        return "这是编程订阅套餐的专属 API Key / 地址（sk-sp- 开头，仅限编程工具交互式使用，官方禁止用于后端 / 自动化调用）：请改用按量付费 API Key —— 阿里云百炼用 sk- 开头的按量付费 Key 配 dashscope.aliyuncs.com（新加坡为 dashscope-intl.aliyuncs.com）；百度千帆用 bce-v3/ALTAK-… 开头的新版 Key 配 https://qianfan.baidubce.com/v2。";
      }
      if (/qianfan|千帆|ernie|文心|bce-v3|access_token/.test(msg)) {
        return "百度千帆鉴权失败：请确认 ① 使用千帆新版 API Key（通常以 bce-v3/ALTAK-… 开头，直接 Bearer 传递）；旧版 AK/SK 换取的 access_token 只适用于旧接口，不能用于 v2；② 未误填 Coding Plan 专属 Key；③ Base URL 为 https://qianfan.baidubce.com/v2。";
      }
      if (/bailian|dashscope|qwen|百炼|通义/.test(msg)) {
        return "阿里云百炼鉴权失败：请确认 ① 使用按量付费 API Key（sk- 开头，不是 sk-sp- 订阅套餐 Key）；② Key 与 Base URL 地域配套（北京 dashscope.aliyuncs.com / 新加坡 dashscope-intl.aliyuncs.com，各地域 Key 独立不通用）；③ 业务空间专属域名只接受该空间的 Key。";
      }
      return "鉴权失败：核对 API Key 是否有效、是否与当前 Base URL / 协议匹配（Agent Plan Key 与普通方舟 Key 不通用；百炼 / 千帆的编程订阅套餐 Key 不可用于后端调用；部分平台 Key 有有效期），必要时在下方重新粘贴保存。";
    case "model":
      if (/modelnotopen|not activated|未开通/.test(msg)) {
        return "模型未开通：普通方舟请到火山方舟控制台「开通管理」开通该模型，或改填接入点 ID（ep-xxxx）；Agent Plan 订阅请改用套餐内支持的模型。";
      }
      if (/qianfan|千帆|ernie|文心/.test(msg)) {
        return "百度千帆模型或参数错误：核对模型名（如 ernie-5.1 等，以千帆控制台当前可用的模型为准），并确认 Base URL 为通用地址 https://qianfan.baidubce.com/v2（Coding Plan 专属地址 …/v2/coding 不可用于本项目）。";
      }
      if (/bailian|dashscope|qwen|百炼|通义/.test(msg)) {
        return "阿里云百炼模型或参数错误：核对模型名（如 qwen-plus / qwen-max，以百炼控制台当前可用的模型为准）以及该地域是否提供该模型，并确认 Base URL 为该地域的按量付费兼容模式地址。";
      }
      return "模型或请求参数错误：核对模型名 / 接入点 ID 是否拼写正确、是否与当前 Key 类型匹配（如 ep-xxxx 或 doubao-…），或按平台控制台当前可用的模型名重新填写后重试。";
    case "endpoint":
      return "接口地址 / 网络不可达：检查 Base URL（Agent Plan 用 …/api/plan/v3，普通方舟用 …/api/v3）、服务器网络 / 代理、DNS 与证书是否正常。";
    case "config":
      return "配置不完整：检查该平台是否已保存有效的 API Key 与模型名，未配置的平台会被自动关闭。";
    case "transient":
      return "单题临时异常（超时 / 限流 / 服务端 5xx）：通常稍后重试即可恢复；频繁出现时可在下方降低并发数，或联系服务商确认接口状态。";
    default:
      return "未能自动归类：请查看原始报错信息；如持续出现，请联系服务商排查。";
  }
}

function transientLabel(msg: string): { category: FailureCategory; label: string } {
  const fatal = classifyFatalError(msg);
  if (fatal) return { category: fatal.category, label: fatal.label };
  if (/timeout|timed out|超时|ETIMEDOUT|AbortError|aborted/i.test(msg)) {
    return { category: "transient", label: "请求超时" };
  }
  if (/rate.?limit|too many requests|429|限流|频率/i.test(msg)) {
    return { category: "transient", label: "限流 / 频率超限" };
  }
  if (/\b5\d\d\b|server error|service unavailable|bad gateway|gateway timeout/i.test(msg)) {
    return { category: "transient", label: "服务端异常（5xx）" };
  }
  return { category: "transient", label: CATEGORY_LABEL.transient };
}

interface LogEntry {
  at?: string;
  runId?: string;
  engineId?: string;
  engineName?: string;
  model?: string;
  qid?: string;
  category?: string;
  label?: string;
  message?: string;
}

function readLogFile(): { info: FailureAnalysis["log"]; entries: LogEntry[] } {
  const file = path.join(process.cwd(), ".data", "engine-error.log");
  const info: FailureAnalysis["log"] = { file: ".data/engine-error.log", exists: false, entries: 0 };
  try {
    if (!fs.existsSync(file)) return { info, entries: [] };
    const stat = fs.statSync(file);
    const text = fs.readFileSync(file, "utf8");
    const entries: LogEntry[] = [];
    for (const line of text.split(/\r?\n/)) {
      const s = line.trim();
      if (!s) continue;
      try {
        entries.push(JSON.parse(s) as LogEntry);
      } catch {
        /* 跳过损坏行 */
      }
    }
    info.exists = true;
    info.entries = entries.length;
    info.updatedAt = stat.mtime.toISOString();
    return { info, entries };
  } catch {
    return { info, entries: [] };
  }
}

function engineInfo(db: DB, id: string): EngineConfig | undefined {
  return db.engines.find((e) => e.id === id);
}

/** 分析最近若干轮的采集失败（含平台级致命失败与单题临时失败），输出归类、平台分布与处理建议 */
export function analyzeFailures(db: DB, opts: { limitRuns?: number } = {}): FailureAnalysis {
  const limitRuns = opts.limitRuns ?? 20;
  const log = readLogFile();

  // 最近一轮日志里的触发题号（runId|engineId → qid）
  const qidByRunEngine = new Map<string, string>();
  for (const e of log.entries) {
    if (e.runId && e.engineId && e.qid) qidByRunEngine.set(`${e.runId}|${e.engineId}`, e.qid);
  }

  const runs = [...(db.runs ?? [])]
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0))
    .slice(0, limitRuns);
  const latestRunRaw: Run | null = runs[0] ?? null;

  const events: FailureEvent[] = [];
  const answersByRun = new Map<string, typeof db.answers>();
  for (const a of db.answers ?? []) {
    const arr = answersByRun.get(a.runId) ?? [];
    arr.push(a);
    answersByRun.set(a.runId, arr);
  }

  for (const run of runs) {
    const runAnswers = answersByRun.get(run.id) ?? [];
    const failedEngines = run.engineErrors ?? {};
    const failedIds = new Set(Object.keys(failedEngines));

    for (const [engineId, info] of Object.entries(failedEngines)) {
      const cfg = engineInfo(db, engineId);
      const logHit = [...log.entries].reverse().find((e) => e.runId === run.id && e.engineId === engineId);
      const errAnswer = runAnswers.find((a) => a.engineId === engineId && a.error);
      const qid =
        qidByRunEngine.get(`${run.id}|${engineId}`) ??
        logHit?.qid ??
        errAnswer?.qid ??
        undefined;
      events.push({
        runId: run.id,
        runAt: run.startedAt,
        at: info.at,
        engineId,
        engineName: cfg?.name ?? logHit?.engineName ?? engineId,
        model: cfg?.model ?? logHit?.model ?? run.model,
        qid,
        category: info.category,
        label: info.label || CATEGORY_LABEL[info.category] || CATEGORY_LABEL.unknown,
        message: info.message || "（无详细报错信息）",
        advice: adviceFor(info.category, info.message || ""),
        fatal: true,
      });
    }

    // 单题临时异常（未触发平台中止）：同一题同一平台的失败答案
    const seenTransient = new Set<string>();
    for (const a of runAnswers) {
      if (!a.error) continue;
      if (failedIds.has(a.engineId) && a.qid === qidByRunEngine.get(`${run.id}|${a.engineId}`)) continue;
      if (failedIds.has(a.engineId)) continue; // 平台级失败已记录
      const key = `${a.engineId}|${a.qid}|${a.error}`;
      if (seenTransient.has(key)) continue;
      seenTransient.add(key);
      const t = transientLabel(a.error);
      events.push({
        runId: run.id,
        runAt: run.startedAt,
        at: a.createdAt,
        engineId: a.engineId,
        engineName: engineInfo(db, a.engineId)?.name ?? a.engineId,
        model: a.model ?? engineInfo(db, a.engineId)?.model ?? run.model,
        qid: a.qid,
        category: t.category,
        label: t.label,
        message: a.error,
        advice: adviceFor(t.category, a.error),
        fatal: false,
      });
    }
  }

  events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

  // 类别汇总
  const catMap = new Map<FailureCategory, { count: number; platforms: Set<string> }>();
  for (const e of events) {
    const cur = catMap.get(e.category) ?? { count: 0, platforms: new Set<string>() };
    cur.count += 1;
    cur.platforms.add(e.engineName);
    catMap.set(e.category, cur);
  }
  const categories: FailureCategoryStat[] = Array.from(catMap.entries())
    .map(([category, v]) => ({
      category,
      label: CATEGORY_LABEL[category],
      count: v.count,
      platforms: Array.from(v.platforms),
      advice: adviceFor(category, events.find((e) => e.category === category)?.message ?? ""),
    }))
    .sort((a, b) => b.count - a.count);

  // 平台汇总
  const platMap = new Map<string, { events: FailureEvent[]; runs: Set<string> }>();
  for (const e of events) {
    const cur = platMap.get(e.engineId) ?? { events: [], runs: new Set<string>() };
    cur.events.push(e);
    cur.runs.add(e.runId);
    platMap.set(e.engineId, cur);
  }
  const platforms: FailurePlatformStat[] = Array.from(platMap.entries())
    .map(([engineId, v]) => {
      const cfg = engineInfo(db, engineId);
      const latest = v.events[0];
      const configured = cfg ? isEngineConfigured(db, cfg) : false;
      return {
        engineId,
        engineName: cfg?.name ?? latest.engineName,
        model: cfg?.model ?? latest.model,
        configured,
        enabled: configured && cfg?.enabled !== false,
        count: v.events.length,
        affectedRuns: v.runs.size,
        categories: Array.from(new Set(v.events.map((e) => e.category))),
        latest,
      };
    })
    .sort((a, b) => (a.latest.at < b.latest.at ? 1 : a.latest.at > b.latest.at ? -1 : 0));

  const latestFailures = latestRunRaw ? events.filter((e) => e.runId === latestRunRaw.id) : [];
  const failedRunIds = new Set(events.map((e) => e.runId));

  let latestRun: FailureAnalysis["latestRun"] = null;
  if (latestRunRaw) {
    const expected = latestRunRaw.engineIds?.length ?? 1;
    const errMap = latestRunRaw.engineErrors ?? {};
    const failedPlatforms = Object.entries(errMap).map(([id, info]) => ({
      id,
      name: engineInfo(db, id)?.name ?? id,
      label: info.label || CATEGORY_LABEL[info.category] || CATEGORY_LABEL.unknown,
    }));
    let health: NonNullable<FailureAnalysis["latestRun"]>["health"];
    let healthLabel: string;
    if (!failedPlatforms.length && !latestFailures.length) {
      health = "ok";
      healthLabel = "采集正常";
    } else if (failedPlatforms.length >= expected && expected > 0) {
      health = "all_failed";
      healthLabel = "全部平台失败";
    } else if (failedPlatforms.length > 0) {
      health = "partial";
      healthLabel = "部分平台失败";
    } else {
      health = "transient";
      healthLabel = "个别题目临时失败";
    }
    latestRun = {
      id: latestRunRaw.id,
      startedAt: latestRunRaw.startedAt,
      finishedAt: latestRunRaw.finishedAt,
      status: latestRunRaw.status,
      total: latestRunRaw.total,
      done: latestRunRaw.done,
      failed: latestRunRaw.failed,
      skipped: latestRunRaw.skipped ?? 0,
      expectedPlatforms: expected,
      failedPlatforms,
      health,
      healthLabel,
    };
  }

  const totalFailures = events.length;
  const failedRuns = failedRunIds.size;
  let summary: string;
  if (!latestRunRaw) {
    summary = "暂无采集记录，完成一轮诊断后会在这里汇总采集失败原因。";
  } else if (!totalFailures) {
    summary = `最近 ${runs.length} 轮采集未发现失败记录，最近一轮（${latestRunRaw.id}）采集正常。`;
  } else {
    const top = categories
      .slice(0, 2)
      .map((c) => `${c.label}（${c.count} 次）`)
      .join("、");
    summary = `最近 ${runs.length} 轮中有 ${failedRuns} 轮出现采集异常，共 ${totalFailures} 次；最近一轮（${latestRunRaw.id}）${latestRun?.healthLabel ?? ""}，主因是 ${top}。`;
  }

  const advice = categories.slice(0, 5).map((c) => ({
    tone: (c.category === "transient" ? "info" : c.category === "unknown" ? "warn" : "err") as
      | "err"
      | "warn"
      | "info",
    title: `${c.label} · ${c.count} 次（${c.platforms.join("、")}）`,
    text: c.advice,
  }));

  return {
    generatedAt: new Date().toISOString(),
    runsAnalyzed: runs.length,
    windowFrom: runs.length ? runs[runs.length - 1].startedAt : undefined,
    windowTo: runs.length ? runs[0].startedAt : undefined,
    latestRun,
    summary,
    totalFailures,
    failedRuns,
    categories,
    platforms,
    latestFailures,
    recentFailures: events.slice(0, 30),
    advice,
    log: log.info,
  };
}
