"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useData } from "./DataProvider";
import RunButton from "./RunButton";
import { fmtCST } from "@/lib/view";

const nav = [
  { href: "/", label: "总览", icon: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" },
  { href: "/brand", label: "品牌知识库", icon: "M4 4h9l7 7v9H4z M8 4v8h7" },
  { href: "/questions", label: "问题集基线", icon: "M4 6h16M4 12h16M4 18h10" },
  { href: "/analysis", label: "可见度分析", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
  { href: "/competitors", label: "竞品分析", icon: "M8 11a3 3 0 100-6 3 3 0 000 6zM17 11a3 3 0 100-6 3 3 0 000 6zM2 20c0-3 3-5 6-5s6 2 6 5M14 20c0-3 3-5 6-5" },
  { href: "/sources", label: "信源资产", icon: "M9 15l6-6M8 12l-2 2a3 3 0 104 4l2-2M14 8l2-2a3 3 0 014 4l-2 2" },
  { href: "/articles", label: "文章生成", icon: "M4 4h16v16H4zM8 8h8M8 12h8M8 16h5" },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { state, loading } = useData();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  const run = state?.run;
  const [dismissedErrRun, setDismissedErrRun] = useState<string | null>(null);
  /** <1024px 抽屉式侧栏开关 */
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => {
    setNavOpen(false);
  }, [path]);
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);
  // 公开快照分享页（/s/<token>）独立展示，不套系统侧边栏与顶栏
  if (path?.startsWith("/s/")) return <div className="min-h-screen bg-white">{children}</div>;
  // 全局提醒列出最近一轮实际采集失败的平台（含其后被停用 / 清除 Key 的平台，与页内提醒一致）
  const errEntries = Object.entries(run?.engineErrors ?? {});
  // 可见度分析页有同款页内提醒（跟随所选历史轮次），其它页面用全局横幅，避免同一页面重复提示
  const showErrBanner =
    path !== "/analysis" && !!run && run.status !== "running" && errEntries.length > 0 && dismissedErrRun !== run.id;
  const runLabel = !state
    ? ""
    : !run
      ? "尚未诊断 · 请先配置密钥并发起诊断"
      : run.status === "running"
        ? run.stage === "researching"
          ? "竞品调研中…"
          : `诊断中 ${run.done}/${run.total}`
        : `最近诊断 ${fmtCST(run.startedAt, false)} · ${run.total} 题 · ${run.model}`;

  return (
    <div className="min-h-screen flex app-shell">
      {navOpen ? <div className="app-drawer-mask" aria-hidden="true" onClick={() => setNavOpen(false)} /> : null}
      <aside className={`shrink-0 border-r border-line bg-white flex flex-col fixed inset-y-0 left-0 z-30 app-sidebar ${navOpen ? "is-open" : ""}`}>
        <div className="h-14 flex items-center gap-2.5 px-4 border-b border-line app-sidebar-brand">
          <div className="w-7 h-7 rounded-lg bg-brand flex items-center justify-center shrink-0">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
              <path d="M3 17l5-5 4 3 8-8" />
              <path d="M15 7h5v5" />
            </svg>
          </div>
          <div className="leading-tight app-sidebar-text">
            <div className="text-[13px] font-medium text-ink">AI 可见度</div>
            <div className="text-[10px] text-sub">GEO Monitor</div>
          </div>
        </div>

        <nav className="flex-1 px-2.5 py-3 space-y-0.5 overflow-y-auto app-sidebar-nav">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              title={n.label}
              onClick={() => setNavOpen(false)}
              className={`flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-[13px] transition-colors app-nav-link ${
                active(n.href) ? "bg-brand-soft text-brand font-medium" : "text-[#475569] hover:bg-canvas hover:text-ink"
              }`}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                <path d={n.icon} />
              </svg>
              <span className="app-nav-label">{n.label}</span>
            </Link>
          ))}
        </nav>

        <div className="px-2.5 pb-2 app-sidebar-foot">
          <Link
            href="/settings"
            title="系统设置"
            onClick={() => setNavOpen(false)}
            className={`flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-[13px] transition-colors app-nav-link ${
              active("/settings") ? "bg-brand-soft text-brand font-medium" : "text-[#475569] hover:bg-canvas hover:text-ink"
            }`}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="shrink-0">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />
            </svg>
            <span className="app-nav-label">系统设置</span>
          </Link>
        </div>

        <div className="px-3 py-3 border-t border-line app-sidebar-status">
          <div className="rounded-lg bg-canvas p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-sub">采集状态</span>
              <span className="text-[11px] text-ink font-medium">
                {run?.status === "running"
                  ? run.stage === "researching"
                    ? "竞品调研中"
                    : `${run.done}/${run.total}`
                  : run
                    ? "已完成"
                    : "未开始"}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-[#E2E8F0] overflow-hidden">
              <div
                className="h-full rounded-full bg-brand transition-all"
                style={{ width: run ? `${Math.round((run.done / Math.max(1, run.total)) * 100)}%` : "0%" }}
              />
            </div>
            <div className="mt-1.5 text-[10px] text-sub">
              {state?.kpi.platforms ? `${state.kpi.platforms} 个平台已配置` : "尚未配置模型平台"}
            </div>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 app-content">
        <header className="h-14 bg-white/85 backdrop-blur border-b border-line flex items-center justify-between px-6 sticky top-0 z-20 app-topbar">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              className="app-menu-btn btn-ghost w-9 px-0 shrink-0"
              aria-label="打开导航菜单"
              aria-expanded={navOpen}
              onClick={() => setNavOpen((v) => !v)}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <button className="flex items-center gap-2 h-8 px-2.5 rounded-lg border border-line bg-white hover:bg-canvas transition-colors shrink-0 app-brand-btn">
              {state?.brand.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={state.brand.logo}
                  alt=""
                  className="w-6 h-6 rounded-md object-contain bg-white border border-line shrink-0"
                />
              ) : (
                <span className="w-5 h-5 rounded bg-brand-soft text-brand text-[10px] font-medium flex items-center justify-center shrink-0">
                  {state?.brand.shortName?.[0] ?? "品"}
                </span>
              )}
              <span className="text-[13px] text-ink font-medium app-brand-name">{state?.brand.shortName ?? "—"}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth="2" strokeLinecap="round" className="shrink-0">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
            <span className="text-[11px] text-sub border-l border-line pl-3 truncate app-run-label">{loading ? "加载中…" : runLabel}</span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0 app-topbar-right">
            <span
              className={`chip app-status-chip ${
                state?.hasKey ? "bg-[#E7F7F0] text-fall" : "bg-[#FEF4E6] text-[#B76E00]"
              }`}
            >
              {state?.hasKey ? "实时数据" : "待配置密钥"}
            </span>
            <button type="button" onClick={() => window.print()} className="btn-ghost h-8" title="导出报告">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M12 3v12M7 10l5 5 5-5M4 21h16" />
              </svg>
              <span className="app-export-label">导出报告</span>
            </button>
            <RunButton showProgress />
          </div>
        </header>
        <main className="max-w-[1440px] mx-auto app-main">
          {showErrBanner && run ? (
            <div className="mb-4 rounded-xl border border-[#F3C9C4] bg-[#FEF6F5] px-4 py-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-rise">
                  本轮采集失败平台：
                  {errEntries
                    .map(([id]) => state?.platforms.find((p) => p.id === id)?.name ?? id)
                    .join("、")}
                  ，请联系服务商解决。
                </div>
                <div className="mt-1 text-[11px] text-[#9A3412]">失败平台本轮不计入统计，详情已记录在后台。</div>
              </div>
              <button
                type="button"
                onClick={() => setDismissedErrRun(run.id)}
                className="text-[11px] text-sub hover:text-ink shrink-0"
              >
                知道了
              </button>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
