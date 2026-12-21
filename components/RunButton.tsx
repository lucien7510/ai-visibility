"use client";

import { useEffect, useState } from "react";
import { useData } from "./DataProvider";

export default function RunButton({
  qids,
  label = "发起诊断",
  className = "btn-primary h-8",
  showProgress = false,
}: {
  qids?: string[];
  label?: string;
  className?: string;
  showProgress?: boolean;
}) {
  const { state, diagnose, busy } = useData();
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const run = state?.run;
  const running = run?.status === "running";

  useEffect(() => {
    if (!err) return;
    const t = setTimeout(() => setErr(null), 9000);
    return () => clearTimeout(t);
  }, [err]);

  const start = async () => {
    setOpen(false);
    setErr(null);
    const r = await diagnose(qids);
    if (!r.ok) setErr(r.error ?? "启动失败");
  };

  const site = state?.brand.site;
  const active = (state?.platforms ?? []).filter((p) => p.configured && p.enabled !== false);
  const qCount = qids ? qids.length : state?.kpi.questions ?? 0;
  const platforms = active.length;

  return (
    <div className="relative inline-flex">
      <button
        onClick={() => { setErr(null); setOpen((v) => !v); }}
        disabled={busy || running}
        className={`${className} disabled:opacity-60`}
      >
        {running ? (
          <>
            <span className="w-3 h-3 rounded-full border-2 border-white/40 border-t-white animate-spin" />
            {run?.stage === "researching"
              ? "竞品调研中…"
              : showProgress
                ? `诊断中 ${run?.done ?? 0}/${run?.total ?? 0}`
                : "诊断中"}
          </>
        ) : (
          <>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            {label}
          </>
        )}
      </button>

      {open ? (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-10 z-40 w-[336px] card p-4 shadow-xl text-left">
            <div className="text-[13px] font-medium text-ink">本次诊断将执行</div>
            <div className="mt-3 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 w-4 h-4 rounded-full bg-brand-soft text-brand text-[10px] flex items-center justify-center shrink-0">1</span>
                <div>
                  <div className="text-[12px] text-ink font-medium">官网诊断{site ? "" : "（未配置，跳过）"}</div>
                  <div className="text-[11px] text-sub mt-0.5 leading-relaxed">
                    {site ? `${site} · 可达性 / 机器可读性 / 内容完备度检查，计入 AIVO 基础完善度` : "在品牌知识库填写官网后可执行"}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 w-4 h-4 rounded-full bg-brand-soft text-brand text-[10px] flex items-center justify-center shrink-0">2</span>
                <div>
                  <div className="text-[12px] text-ink font-medium">多模型采集（{platforms} 个模型）</div>
                  <div className="text-[11px] text-sub mt-0.5 leading-relaxed">
                    {active.length
                      ? active.map((p) => `${p.short}${p.search && p.provider === "ark" ? "·联网" : ""}`).join("、")
                      : "尚未接入模型，请到系统设置配置"}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 w-4 h-4 rounded-full bg-canvas text-sub text-[10px] flex items-center justify-center shrink-0">3</span>
                <div>
                  <div className="text-[12px] text-ink font-medium">问题集基线：{qCount} 题</div>
                  <div className="text-[11px] text-sub mt-0.5">逐题提问并留存回答快照、引用信源，按 AIVO 口径重算得分</div>
                </div>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <span className="text-[10px] text-sub">单题约 30–60 秒</span>
              <div className="flex items-center gap-2">
                <button onClick={() => setOpen(false)} className="btn-ghost h-8 px-3 text-[12px]">
                  取消
                </button>
                <button onClick={start} disabled={!active.length || busy} className="btn-primary h-8 px-3 text-[12px] disabled:opacity-50">
                  {active.length ? "开始诊断" : "请先配置模型"}
                </button>
              </div>
            </div>
          </div>
        </>
      ) : null}

      {err ? (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[560px] px-4 py-3 rounded-xl bg-ink text-white text-[12px] leading-relaxed shadow-lg">
          <span className="text-[#FFB4A8] mr-1">诊断启动失败</span>
          {err}
        </div>
      ) : null}
    </div>
  );
}
