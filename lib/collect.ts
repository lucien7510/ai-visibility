import { mutate, readDb } from "./db";
import { processPostDiagnosisInsights } from "./candidates";
import { activeEngines, engineKey } from "./platform-keys";
import { recordAnswerSources } from "./sources";
import { logEngineErrors } from "./errorLog";
import { callEngineModel } from "./model-call";
import { classifyFatalError, truncateError } from "./errors";
import type { Answer, EngineConfig, EngineErrorInfo, QuestionSeed, Run } from "./types";

const stamp = (d = new Date()) => d.toISOString();

/** 按平台协议调用对应模型（含官方内置联网搜索），返回正文与引用 */
async function askEngine(
  engine: EngineConfig,
  key: string,
  question: string,
  temperature: number,
  arkBaseUrl?: string,
  signal?: AbortSignal
) {
  const call = () =>
    callEngineModel(engine, key, question, { search: engine.search, temperature, arkBaseUrl, signal });

  // 思考模型偶发把输出预算耗尽导致正文为空，空正文重试一次（与一键测试逻辑一致）
  try {
    return await call();
  } catch (e) {
    if (signal?.aborted) throw e;
    if (!String((e as Error)?.message ?? e).includes("模型返回为空")) throw e;
    return await call();
  }
}

export async function startRun(opts?: { qids?: string[] }): Promise<Run> {
  const db = await readDb();
  const engines = activeEngines(db);
  if (!engines.length) {
    throw new Error("没有已配置 API Key 的采集平台，请先到「系统设置」填写至少一个平台的 API Key");
  }

  const stale = db.runs.find(
    (r) => r.status === "running" && Date.now() - new Date(r.startedAt).getTime() < 10 * 60 * 1000
  );
  if (stale) throw new Error(`已有采集任务在运行：${stale.id}`);

  const qs = db.questions.filter((q) => q.enabled).filter((q) => !opts?.qids || opts.qids.includes(q.id));
  if (!qs.length) throw new Error("没有可采集的题目");

  const now = new Date();
  const run: Run = {
    id: `RUN-${now.toISOString().replace(/[-:T]/g, "").slice(0, 14)}`,
    engineId: engines[0].id,
    engineIds: engines.map((e) => e.id),
    model: engines.length === 1 ? engines[0].model : `${engines.length} 个平台`,
    total: qs.length * engines.length,
    done: 0,
    failed: 0,
    status: "running",
    startedAt: stamp(now),
  };

  await mutate((d) => {
    d.runs.push(run);
  });

  const tasks = engines.map((e) => ({ engine: e, key: engineKey(db, e) }));
  void execute(
    run,
    qs,
    tasks,
    db.settings.concurrency,
    db.settings.temperature,
    db.settings.arkBaseUrl
  );
  return run;
}

async function execute(
  run: Run,
  qs: QuestionSeed[],
  tasks: { engine: EngineConfig; key: string }[],
  concurrency: number,
  temperature: number,
  arkBaseUrl?: string
) {
  // 直接进入采集（竞品识别改为诊断结束后汇总到「竞品洞察」，初次体检才自动加入）
  // 交错排题（逐题轮询各平台），避免同一平台的题目扎堆并发导致异常时浪费请求
  const queue: { q: QuestionSeed; engine: EngineConfig; key: string }[] = [];
  for (const q of qs) for (const t of tasks) queue.push({ q, engine: t.engine, key: t.key });
  const workers = Math.max(1, Math.min(concurrency || 3, 8));

  /** 已判定致命异常（预算不足 / 配置错误等）并停止后续题目的平台 */
  const halted = new Map<string, EngineErrorInfo>();
  const controllers = new Map<string, AbortController>();
  for (const t of tasks) controllers.set(t.engine.id, new AbortController());
  const engineName = new Map(tasks.map((t) => [t.engine.id, t.engine.name] as const));

  const worker = async () => {
    while (true) {
      const item = queue.shift();
      if (!item) break;
      const { q, engine, key } = item;
      // 该平台已中止：直接跳过剩余题目，不再发起请求（最终计入 skipped）
      if (halted.has(engine.id)) continue;
      const answerId = `${run.id}-${engine.id}-${q.id}`;
      let answer: Answer;
      try {
        const r = await askEngine(engine, key, q.text, temperature, arkBaseUrl, controllers.get(engine.id)?.signal);
        // 在途请求返回时平台已因其它请求的致命异常被中止：丢弃结果，整平台本轮不计入统计
        if (halted.has(engine.id)) continue;
        answer = {
          id: answerId,
          runId: run.id,
          qid: q.id,
          engineId: engine.id,
          model: engine.model,
          text: r.text,
          citations: r.citations,
          latencyMs: r.latencyMs,
          usage: r.usage,
          createdAt: stamp(),
        };
        await mutate((d) => {
          if (!d.runs.some((x) => x.id === run.id)) return;
          d.answers = d.answers.filter((a) => !(a.runId === run.id && a.qid === q.id && a.engineId === engine.id));
          d.answers.push(answer);
          // 信源资产累计：按 URL 去重，已有信源只增加引用次数
          recordAnswerSources(d, answer);
          const rr = d.runs.find((x) => x.id === run.id);
          if (rr) rr.done += 1;
        });
      } catch (e) {
        // 已中止平台的在途请求被取消 / 并发失败：不重复记错
        if (halted.has(engine.id)) continue;
        const msg = truncateError(e);
        const fatal = classifyFatalError(msg);
        if (fatal) {
          const info: EngineErrorInfo = {
            category: fatal.category,
            label: fatal.label,
            message: msg,
            at: stamp(),
          };
          // 采集失败详情只写后台日志（前端仅提示失败平台 + 联系服务商）
          logEngineErrors([
            {
              at: info.at,
              runId: run.id,
              engineId: engine.id,
              engineName: engine.name,
              model: engine.model,
              qid: q.id,
              category: info.category,
              label: info.label,
              message: info.message,
            },
          ]);
          halted.set(engine.id, info);
          try {
            controllers.get(engine.id)?.abort();
          } catch {
            /* ignore */
          }
          // 只保留触发中止的这一条错误记录，剩余题目不再请求
          answer = {
            id: answerId,
            runId: run.id,
            qid: q.id,
            engineId: engine.id,
            model: engine.model,
            text: "",
            citations: [],
            latencyMs: 0,
            usage: { input: 0, output: 0, search: 0 },
            error: `${info.label}：${msg}`,
            createdAt: stamp(),
          };
          await mutate((d) => {
            if (!d.runs.some((x) => x.id === run.id)) return;
            d.answers = d.answers.filter((a) => !(a.runId === run.id && a.qid === q.id && a.engineId === engine.id));
            d.answers.push(answer);
            const rr = d.runs.find((x) => x.id === run.id);
            if (rr) {
              rr.done += 1;
              rr.failed += 1;
              rr.engineErrors = { ...(rr.engineErrors ?? {}), [engine.id]: info };
            }
          });
          continue;
        }
        // 非致命错误（超时 / 限流 / 单题服务异常）：记录本题失败，继续后续题目
        answer = {
          id: answerId,
          runId: run.id,
          qid: q.id,
          engineId: engine.id,
          model: engine.model,
          text: "",
          citations: [],
          latencyMs: 0,
          usage: { input: 0, output: 0, search: 0 },
          error: msg,
          createdAt: stamp(),
        };
        await mutate((d) => {
          if (!d.runs.some((x) => x.id === run.id)) return;
          d.answers = d.answers.filter((a) => !(a.runId === run.id && a.qid === q.id && a.engineId === engine.id));
          d.answers.push(answer);
          const rr = d.runs.find((x) => x.id === run.id);
          if (rr) {
            rr.done += 1;
            rr.failed += 1;
          }
        });
      }
    }
  };

  await Promise.all(Array.from({ length: workers }, () => worker()));

  await mutate((d) => {
    const rr = d.runs.find((x) => x.id === run.id);
    if (!rr) return;
    // 被中止平台尚未执行的题目：计入 skipped，并把进度补满，避免界面一直显示未完成
    const skipped = Math.max(0, rr.total - rr.done);
    if (skipped > 0) {
      rr.skipped = skipped;
      rr.done += skipped;
    }
    rr.status = "done";
    rr.stage = undefined;
    rr.finishedAt = stamp();
    const errs = rr.engineErrors ?? {};
    const errIds = Object.keys(errs);
    if (errIds.length) {
      const detail = errIds
        .map((id) => `${engineName.get(id) ?? id}：${errs[id].label}（${errs[id].message}）`)
        .join("；");
      const allFailed = tasks.every((t) => !!errs[t.engine.id]);
      rr.error = `${allFailed ? "全部平台诊断失败" : "部分平台诊断异常"}：${detail}。已及时停止异常平台的后续题目，异常平台本轮不计入统计；请到「系统设置」检查 API Key / 模型 / 接口地址或账户额度后重试。`;
    } else if (rr.failed === rr.total) {
      rr.error = "全部题目采集失败，请检查 Key / 模型名 / 额度";
    } else {
      rr.error = undefined;
    }
  });

  // 诊断结束：仅在存在健康平台完成采集时，汇总疑似竞品到「竞品洞察」（初次体检自动识别竞品；其余只提醒、由用户一键添加）
  const hasHealthyEngine = tasks.some((t) => !halted.has(t.engine.id));
  if (hasHealthyEngine) {
    try {
      await processPostDiagnosisInsights(run.id);
    } catch {
      /* 汇总失败不影响诊断结果，可在竞品分析页点「自动识别」手动触发 */
    }
  }
}
