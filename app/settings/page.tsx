"use client";

import { useEffect, useRef, useState } from "react";
import PlatformLogo from "@/components/PlatformLogo";
import { useData } from "@/components/DataProvider";
import { Card, Chip, PageHeader, SectionCard, Td, Th } from "@/components/ui";
import { fmtCST } from "@/lib/view";
import ApiTestPanel from "@/components/ApiTestPanel";
import GatewaySection from "@/components/GatewaySection";

const DEFAULT_ARK_BASE = "https://ark.cn-beijing.volces.com/api/plan/v3";

export default function SettingsPage() {
  const { state, refresh, reset, busy } = useData();
  const [cleared, setCleared] = useState<string | null>(null);
  const [lockBusy, setLockBusy] = useState(false);
  /** 顶部提示条（保存 / 互斥关闭说明）与行内「已保存」反馈 */
  const [flash, setFlash] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  /** 单平台采集：待保存的 Key 与模型名（key 为平台 id） */
  const [platKeys, setPlatKeys] = useState<Record<string, string>>({});
  const [platModels, setPlatModels] = useState<Record<string, string>>({});
  const [engBusy, setEngBusy] = useState(false);
  const [concDraft, setConcDraft] = useState("4");

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 5000);
    return () => clearTimeout(t);
  }, [flash]);

  const markSaved = (key: string, text: string) => {
    setSavedKey(key);
    setFlash({ tone: "ok", text });
    setTimeout(() => setSavedKey((cur) => (cur === key ? null : cur)), 2000);
  };

  const disabledNote = (j: { disabled?: { name?: string; model?: string }[] }) =>
    Array.isArray(j.disabled) && j.disabled.length
      ? `同平台互斥：已自动关闭 ${j.disabled
          .map((x) => `${x.name ?? ""}${x.model ? `（${x.model}）` : ""}`)
          .join("、")}`
      : "";

  /** 仅在首次拿到数据时初始化编辑草稿：之后按行保存触发的 refresh 不会冲掉其他行尚未保存的编辑 */
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (!state || hydratedRef.current) return;
    hydratedRef.current = true;
    setConcDraft(String(state.settings.concurrency));
    const ms: Record<string, string> = {};
    for (const p of state.platforms ?? []) {
      if (p.gateway) continue;
      ms[p.id] = p.model;
    }
    setPlatModels(ms);
  }, [state]);

  /** 保存采集并发数（1–8） */
  const saveConcurrency = async () => {
    if (!state) return;
    const raw = Math.round(Number(concDraft));
    const n = Number.isFinite(raw) ? Math.max(1, Math.min(8, raw)) : state.settings.concurrency;
    setConcDraft(String(n));
    if (n === state.settings.concurrency) return;
    try {
      const r = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ concurrency: n }),
      });
      if (!r.ok) {
        setFlash({ tone: "err", text: "并发数保存失败" });
        return;
      }
      await refresh();
      setFlash({ tone: "ok", text: `并发数已保存为 ${n}` });
    } catch (e) {
      setFlash({ tone: "err", text: e instanceof Error ? e.message : String(e) });
    }
  };

  /** 保存单个平台行（模型名 / 新填的 API Key）；新填 Key 自动启用，已配置可手动关闭 */
  const savePlatformRow = async (p: { id: string; name: string }) => {
    const key = (platKeys[p.id] ?? "").trim();
    const model = (platModels[p.id] ?? "").trim();
    if (!key && !model) {
      setFlash({ tone: "err", text: `「${p.name}」没有需要保存的修改，请填写模型名或 API Key` });
      return;
    }
    setEngBusy(true);
    try {
      const body: Record<string, unknown> = {};
      if (key) body.platformKeys = { [p.id]: key };
      if (model) body.engineModels = { [p.id]: model };
      const r = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setFlash({ tone: "err", text: j.error ?? "保存失败" });
        return;
      }
      if (key) setPlatKeys((prev) => ({ ...prev, [p.id]: "" }));
      await refresh();
      const extra = disabledNote(j);
      const autoOn = key && Array.isArray(j.autoEnabled) && j.autoEnabled.includes(p.id);
      markSaved(
        `platform:${p.id}`,
        `已保存「${p.name}」配置${autoOn ? "，并自动启用" : ""}${extra ? `；${extra}` : ""}`
      );
    } catch (e) {
      setFlash({ tone: "err", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setEngBusy(false);
    }
  };

  /** 启用 / 停用某个平台（仅已配置 Key 的平台可手动切换；停用后不参与采集与分析统计） */
  const toggleEngine = async (id: string, next: boolean) => {
    setEngBusy(true);
    try {
      const r = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ engineEnabled: { [id]: next } }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setFlash({ tone: "err", text: j.error ?? "启用状态保存失败" });
        return;
      }
      const extra = disabledNote(j);
      await refresh();
      if (extra) setFlash({ tone: "ok", text: extra });
    } finally {
      setEngBusy(false);
    }
  };

  const clearPlatformKey = async (id: string) => {
    const p = state?.platforms.find((x) => x.id === id);
    if (!window.confirm(`确定清除「${p?.name ?? id}」的 API Key？清除后该平台自动关闭启用并显示为未配置。`)) return;
    const r = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clearPlatforms: [id] }),
    });
    if (!r.ok) {
      setFlash({ tone: "err", text: "清除失败，请重试" });
      return;
    }
    setPlatKeys((prev) => ({ ...prev, [id]: "" }));
    await refresh();
    markSaved(`platform:${id}`, `已清除「${p?.name ?? id}」的 API Key，并自动关闭启用`);
  };

  const clearData = async () => {
    if (!window.confirm("将清空全部采集结果（运行记录、问答快照、信源资产），品牌知识库与问题集基线保留。确定吗？")) return;
    await reset();
    setCleared("采集数据已清空");
    setTimeout(() => setCleared(null), 3000);
  };

  // 问题集基线编辑开关：关闭后前端只读（立即生效）
  const toggleQuestionEdit = async () => {
    if (!state) return;
    const next = !(state.settings.questionEditLocked === true);
    setLockBusy(true);
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionEditLocked: next }),
      });
      await refresh();
    } finally {
      setLockBusy(false);
    }
  };

  if (!state) return <div className="py-24 text-center text-[13px] text-sub">加载中…</div>;

  const editLocked = state.settings.questionEditLocked === true;
  const envLocked = state.questionEditLocked && !editLocked;

  return (
    <div>
      <PageHeader
        title="系统设置"
        desc="采集链路的配置面板。火山方舟、阿里云百炼、百度千帆按「多模型平台」管理：点击平台卡片打开配置，填好 API Key 与模型后保存生效；其余平台按单模型行配置。保存后平台自动打开启用并参与每轮诊断，未配置的平台自动关闭启用、不采集且不在分析页显示；已配置的平台也可以手动关闭。"
      />

      {flash ? (
        <div
          className={`mb-4 rounded-lg border px-4 py-2.5 text-[12px] ${
            flash.tone === "err" ? "border-[#F3C9C4] bg-[#FEF6F5] text-rise" : "border-[#BFE5D2] bg-[#F0FAF5] text-fall"
          }`}
        >
          {flash.text}
        </div>
      ) : null}

      {/* ───── API 调用一键测试 ───── */}
      <ApiTestPanel />

      <div className="grid grid-cols-12 gap-4 resp-12">
        <div className="col-span-8 space-y-4">
          <GatewaySection onFlash={setFlash} />

          <SectionCard
            title="多平台采集"
            sub="其他官方平台的单模型通道：每行末尾点「保存」生效，未配置 API Key 的平台自动关闭启用、不参与采集也不会出现在分析页；保存 Key 后自动打开启用并参与每轮诊断；已配置的平台也可以手动关闭。模型名可按需修改；火山方舟、阿里云百炼、百度千帆的多模型配置在上方「多模型平台」里点击卡片管理"
            right={
              <Chip tone="blue">
                {(state.platforms ?? []).filter((p) => !p.gateway && p.configured).length} / {(state.platforms ?? []).filter((p) => !p.gateway).length} 已配置
              </Chip>
            }
            bodyClass="p-0"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] table-fixed">
                <thead className="bg-[#FAFBFD] border-b border-line">
                  <tr>
                    <Th className="w-[180px]">平台</Th>
                    <Th className="w-[220px]">模型名</Th>
                    <Th>API Key（仅保存在服务端，不回显明文）</Th>
                    <Th className="w-[72px]">状态</Th>
                    <Th className="w-[60px]">启用</Th>
                    <Th className="w-[64px]">操作</Th>
                  </tr>
                </thead>
                <tbody>
                  {(state.platforms ?? [])
                    .filter((p) => !p.gateway)
                    .map((p) => (
                      <tr key={p.id} className="border-b border-line last:border-0 row-hover align-middle">
                        <Td>
                          <div className="flex items-center gap-2">
                            <PlatformLogo vendor={p.vendor} label={p.name} size={20} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[12.5px] text-ink truncate" title={p.name}>{p.name}</span>
                              </div>
                              <div className="text-[10px] text-sub font-num mt-0.5 truncate" title={p.protocol}>{p.protocol}</div>
                            </div>
                          </div>
                        </Td>
                        <Td>
                          <input
                            value={platModels[p.id] ?? ""}
                            onChange={(e) => setPlatModels({ ...platModels, [p.id]: e.target.value })}
                            className="w-full h-8 px-2.5 rounded-lg border border-line text-[12px] font-num outline-none focus:border-brand"
                          />
                        </Td>
                        <Td>
                          <div className="flex items-center gap-2">
                            <input
                              type="password"
                              value={platKeys[p.id] ?? ""}
                              onChange={(e) => setPlatKeys({ ...platKeys, [p.id]: e.target.value })}
                              disabled={p.keySource === "env"}
                              title={p.keySource === "env" ? "Key 来自项目根目录 .env，如需更换请修改 .env 文件" : undefined}
                              placeholder={p.configured ? `当前：${p.keyMask}${p.keySource === "env" ? "（来自 .env）" : ""}（留空不改）` : "粘贴 API Key"}
                              className="flex-1 h-8 px-2.5 rounded-lg border border-line text-[12px] font-num outline-none focus:border-brand disabled:bg-[#F8FAFC] disabled:text-sub"
                            />
                            {p.configured && p.keySource !== "env" ? (
                              <button
                                type="button"
                                onClick={() => void clearPlatformKey(p.id)}
                                className="text-[11px] text-sub hover:text-rise hover:underline shrink-0"
                              >
                                清除
                              </button>
                            ) : null}
                          </div>
                        </Td>
                        <Td>
                          <Chip tone={p.configured ? (p.enabled !== false ? "green" : "amber") : "gray"}>
                            {p.configured ? (p.enabled !== false ? "已配置" : "已停用") : "未配置"}
                          </Chip>
                        </Td>
                        <Td>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={p.configured && p.enabled !== false}
                            aria-label={`${p.name} 启用`}
                            title={
                              !p.configured
                                ? "未配置 API Key，保存配置后自动启用"
                                : p.enabled !== false
                                  ? "点击停用"
                                  : "点击启用"
                            }
                            disabled={engBusy || !p.configured}
                            onClick={() => void toggleEngine(p.id, p.enabled === false)}
                            className={`w-9 h-5 rounded-full relative transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${p.configured && p.enabled !== false ? "bg-brand" : "bg-[#CBD5E1]"}`}
                          >
                            <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${p.configured && p.enabled !== false ? "right-0.5" : "left-0.5"}`} />
                          </button>
                        </Td>
                        <Td>
                          <button
                            type="button"
                            disabled={engBusy}
                            onClick={() => void savePlatformRow(p)}
                            className="text-[11px] text-brand hover:underline disabled:opacity-50"
                          >
                            {savedKey === `platform:${p.id}` ? "已保存" : "保存"}
                          </button>
                        </Td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 border-t border-line text-[10px] text-sub leading-relaxed">
              模型名可填写各平台当前可用的模型 / 接入点 ID。本区已适配官方内置联网的有：ChatGPT（OpenAI Responses API + web_search）、Gemini（generateContent + google_search 接地）、Grok（xAI Responses API + web_search）、DeepSeek（deepseek_web_search·自研搜索）、智谱清言（web_search 工具）、Kimi（$web_search）、腾讯元宝/混元（搜索增强）；讯飞星火、阶跃星辰、MiniMax、百川、零一万物暂未适配，仅基于模型自身知识回答，引用信源可能为空。豆包（方舟 web_search·豆包搜索）、通义千问（百炼 enable_search·夸克搜索）、文心一言（千帆 web_search·百度搜索）已迁至上方「多模型平台」，点击对应平台卡片即可配置 Key 与多个模型。每行末尾「保存」只提交该平台的模型名与 API Key。
              启用规则：未配置 API Key 时自动关闭启用且不可打开；填写 Key 并保存后自动打开启用；已配置的平台可随时手动关闭，清除 Key 后也会自动关闭。
              「启用」开关即时生效且同平台互斥：同一模型平台只允许打开一条通道（打开这条会自动关闭同平台的另一条）；停用后（即使已配 Key）该平台不参与诊断，可见度分析、竞品统计、趋势与信源等分析结果中也不再显示和统计它的数据（历史采集记录保留，重新启用即恢复）。
            </div>
          </SectionCard>
        </div>

        <div className="col-span-4 space-y-4">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div className="sec-title">问题集基线编辑</div>
              <Chip tone={state.questionEditLocked ? "amber" : "green"}>{state.questionEditLocked ? "仅后台可编辑" : "在线可编辑"}</Chip>
            </div>
            <p className="text-[11px] text-sub mt-2 leading-relaxed">
              关闭后前端「问题集基线」变为只读，保存接口同步拒绝修改，题目只由后台数据维护；适合把基线口径冻结、后续仅由运营 / 后台调整。
            </p>
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="text-[12px] text-[#475569]">允许前端在线编辑问题集</span>
              <button
                type="button"
                role="switch"
                aria-checked={!editLocked}
                aria-label="允许前端在线编辑问题集"
                disabled={lockBusy || envLocked}
                onClick={toggleQuestionEdit}
                className={`w-9 h-5 rounded-full relative transition-colors shrink-0 disabled:opacity-50 ${!editLocked ? "bg-brand" : "bg-[#CBD5E1]"}`}
              >
                <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${!editLocked ? "right-0.5" : "left-0.5"}`} />
              </button>
            </div>
            {envLocked ? (
              <p className="text-[10px] text-[#B76E00] mt-2 leading-relaxed">
                当前已由环境变量 BASELINE_EDIT_LOCKED=1 强制锁定，此处开关暂不生效。
              </p>
            ) : null}
            <p className="text-[10px] text-sub mt-2 leading-relaxed">开关即时生效；改动问题集字段不会影响已采集的历史结果，仅改写题干 / 删除题目时对应旧答案作废。</p>
          </Card>

          <Card className="p-5">
            <div className="sec-title">数据管理</div>
            <p className="text-[11px] text-sub mt-2 leading-relaxed">
              当前库中：{state.runs.length} 轮采集、{state.snapshots.length} 条问答快照、{state.kpi.sources} 条信源。
            </p>
            <button onClick={clearData} disabled={busy} className="btn w-full h-9 mt-3 border border-[#F3C9C4] text-rise bg-[#FEF6F5] hover:bg-[#FDECEA] disabled:opacity-60">
              {cleared ?? "清空采集数据"}
            </button>
            <p className="text-[10px] text-sub mt-2 leading-relaxed">
              只清空结果（运行记录 / 快照 / 信源），保留品牌知识库与 41 题基线。
            </p>
          </Card>

          <Card className="p-5">
            <div className="sec-title">采集参数</div>
            <div className="mt-3 space-y-3">
              {[
                ["temperature", String(state.settings.temperature)],
                ["单题超时", "120s"],
                ["结果留存", "全文 + 引用 + 时间戳"],
                ["计费口径", `输入 ¥${state.settings.priceIn}/M · 输出 ¥${state.settings.priceOut}/M`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between text-[12px] gap-3">
                  <span className="text-sub shrink-0">{k}</span>
                  <span className="text-ink font-num text-right">{v}</span>
                </div>
              ))}
              <div className="flex items-center justify-between text-[12px] gap-3">
                <span className="text-sub shrink-0">并发数（1–8）</span>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={concDraft}
                  onChange={(e) => setConcDraft(e.target.value)}
                  onBlur={() => void saveConcurrency()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  }}
                  aria-label="采集并发数"
                  className="w-[76px] h-7 px-2 rounded-lg border border-line text-[12px] font-num text-right text-ink outline-none focus:border-brand"
                />
              </div>
            </div>
            <p className="text-[10px] text-sub mt-2 leading-relaxed">并发数修改后失焦或回车即保存，下一轮诊断生效。</p>
          </Card>

          <Card className="p-5">
            <div className="sec-title">本轮用量</div>
            <div className="mt-3 space-y-2.5 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="text-sub">输入 Token</span>
                <span className="text-ink font-num">{state.totalTokens.input.toLocaleString()}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sub">输出 Token</span>
                <span className="text-ink font-num">{state.totalTokens.output.toLocaleString()}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sub">联网检索次数</span>
                <span className="text-ink font-num">{state.totalTokens.search}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sub">估算成本</span>
                <span className="text-ink font-num">¥{state.cost}</span>
              </div>
            </div>
            <p className="text-[10px] text-sub mt-3 leading-relaxed">
              成本按设置里的单价估算，实际以各模型平台账单为准。
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
