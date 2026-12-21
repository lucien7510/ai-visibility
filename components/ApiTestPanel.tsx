"use client";

import { useEffect, useState } from "react";
import { Chip, SectionCard } from "@/components/ui";
import { fmtCST } from "@/lib/view";
import type { ApiTestItem, ApiTestResult } from "@/lib/api-test";

type TestTone = "ok" | "warn" | "err" | "skip";

function testItemTone(it: ApiTestItem): TestTone {
  if (it.status === "fail" || it.search.status === "fail") return "err";
  if (it.search.status === "unverified") return "warn";
  if (it.status === "skip") return "skip";
  return "ok";
}

function searchShortLabel(it: ApiTestItem): string {
  switch (it.search.status) {
    case "ok":
      return "联网通";
    case "fail":
      return "联网失败";
    case "unverified":
      return "联网未确认";
    case "off":
      return "未开启";
    case "unsupported":
      return "不支持";
    default:
      return "未测试";
  }
}

function chipText(it: ApiTestItem): string {
  if (it.status === "fail") return "调用失败";
  if (it.status === "skip") return "未配置";
  if (it.search.status === "fail") return "联网失败";
  if (it.search.status === "unverified") return "联网未确认";
  return "调用正常";
}

function chipTone(it: ApiTestItem): string {
  const tone = testItemTone(it);
  return tone === "err" ? "red" : tone === "warn" ? "amber" : tone === "skip" ? "gray" : "green";
}

function ApiTestCard({ item, onOpen }: { item: ApiTestItem; onOpen: () => void }) {
  const tone = testItemTone(item);
  const border =
    tone === "err"
      ? "border-[#F3C9C4] bg-[#FEF6F5] hover:border-[#D98B82]"
      : tone === "warn"
        ? "border-[#F3D9B1] bg-[#FFFCF7] hover:border-[#D99A2B]"
        : tone === "skip"
          ? "border-dashed border-line bg-[#FAFBFD] hover:border-[#CBD5E1]"
          : "border-line bg-white hover:border-brand";
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${item.name} 测试详情`}
      className={`text-left rounded-xl border px-3 py-2.5 transition-colors cursor-pointer w-full ${border}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[12.5px] font-medium text-ink truncate flex-1 min-w-0" title={item.name}>
          {item.name}
        </span>
        <Chip tone={chipTone(item)}>{chipText(item)}</Chip>
      </div>
      <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-sub font-num min-w-0">
        <span className="truncate" title={item.model}>
          {item.model}
        </span>
        {item.configured && !item.enabled ? (
          <span className="shrink-0 text-[10px] px-1 rounded bg-canvas border border-line text-sub">已停用</span>
        ) : null}
      </div>
      <div className="mt-2 flex items-center gap-2 flex-wrap text-[11px]">
        <span className="inline-flex items-center gap-1">
          <span className="text-[10px] text-sub">调用</span>
          <span
            className={
              item.status === "ok" ? "text-fall font-medium" : item.status === "fail" ? "text-rise font-medium" : "text-sub"
            }
          >
            {item.status === "ok" ? "正常" : item.status === "fail" ? "失败" : "未测试"}
          </span>
          {item.status === "ok" && typeof item.latencyMs === "number" ? (
            <span className="text-[10px] text-sub font-num">{(item.latencyMs / 1000).toFixed(1)}s</span>
          ) : null}
        </span>
        <span className="text-[#CBD5E1]">|</span>
        <span className="inline-flex items-center gap-1">
          <span className="text-[10px] text-sub">联网</span>
          <span
            className={
              item.search.status === "ok"
                ? "text-fall font-medium"
                : item.search.status === "fail"
                  ? "text-rise font-medium"
                  : item.search.status === "unverified"
                    ? "text-[#B76E00] font-medium"
                    : "text-sub"
            }
          >
            {searchShortLabel(item)}
          </span>
        </span>
      </div>
      {tone === "err" || tone === "warn" ? (
        <div
          className={`mt-1.5 text-[10.5px] leading-relaxed break-words ${tone === "err" ? "text-rise" : "text-[#B76E00]"}`}
        >
          {item.status === "fail" ? item.label : item.search.label} · 点击卡片查看详情 →
        </div>
      ) : null}
    </button>
  );
}

function DetailBlock({
  title,
  chip,
  chipTone,
  tone,
  children,
}: {
  title: string;
  chip: string;
  chipTone: string;
  tone: "ok" | "err" | "warn" | "neutral";
  children: React.ReactNode;
}) {
  const cls =
    tone === "err"
      ? "border-[#F3C9C4] bg-[#FEF6F5]"
      : tone === "warn"
        ? "border-[#F3D9B1] bg-[#FFFCF7]"
        : tone === "ok"
          ? "border-[#BFE5D2] bg-[#F0FAF5]"
          : "border-line bg-[#FAFBFD]";
  return (
    <div className={`rounded-xl border p-3 ${cls}`}>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[12.5px] font-medium text-ink">{title}</span>
        <Chip tone={chipTone}>{chip}</Chip>
      </div>
      <div className="mt-2 space-y-2">{children}</div>
    </div>
  );
}

function ApiTestDetailModal({ item, onClose }: { item: ApiTestItem; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const baseTone: "ok" | "err" | "neutral" =
    item.status === "ok" ? "ok" : item.status === "fail" ? "err" : "neutral";
  const s = item.search;
  const searchTone: "ok" | "err" | "warn" | "neutral" =
    s.status === "ok" ? "ok" : s.status === "fail" ? "err" : s.status === "unverified" ? "warn" : "neutral";
  const searchChipTone =
    s.status === "ok" ? "green" : s.status === "fail" ? "red" : s.status === "unverified" ? "amber" : "gray";

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#0F172A]/35 px-3 sm:px-6 py-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`${item.name} 测试详情`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[640px] rounded-2xl border border-line bg-white shadow-2xl flex flex-col max-h-[calc(100vh-40px)] my-auto">
        <div className="px-5 py-3.5 border-b border-line flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="text-[14px] font-medium text-ink truncate" title={item.name}>
              {item.name}
            </div>
            <div className="text-[10.5px] text-sub mt-0.5 font-num break-all">{item.model}</div>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost h-7 text-[12px] shrink-0">
            关闭
          </button>
        </div>

        <div className="px-5 py-4 overflow-y-auto scroll-thin space-y-3">
          <div className="flex items-center gap-1.5 flex-wrap text-[10.5px] text-sub">
            <span className="chip bg-canvas text-sub border border-line">
              {item.provider === "ark" ? "火山方舟 Responses API" : "OpenAI 兼容接口"}
            </span>
            <span
              className={`chip ${
                !item.configured
                  ? "bg-canvas text-sub"
                  : item.enabled
                    ? "bg-[#E7F7F0] text-fall"
                    : "bg-canvas text-sub"
              }`}
            >
              {!item.configured ? "未配置 API Key" : item.enabled ? "已启用" : "已停用"}
            </span>
          </div>

          <DetailBlock
            title="基础调用"
            chip={item.status === "ok" ? "调用正常" : item.status === "fail" ? item.label : "未测试"}
            chipTone={item.status === "ok" ? "green" : item.status === "fail" ? "red" : "gray"}
            tone={baseTone}
          >
            {item.status === "skip" ? (
              <div className="text-[11.5px] text-sub leading-relaxed">
                该模型尚未保存 API Key，未发起调用。填好上方对应的 Key 并保存后可重新测试。
              </div>
            ) : item.status === "ok" ? (
              <>
                <div className="text-[11px] text-sub">
                  延迟 <span className="text-ink font-num">{typeof item.latencyMs === "number" ? `${(item.latencyMs / 1000).toFixed(2)}s` : "—"}</span>
                  <span className="mx-1.5 text-[#CBD5E1]">|</span>
                  接口返回正常，模型有正文输出
                </div>
                {item.preview ? (
                  <div className="rounded-md border border-line bg-white px-2.5 py-2 text-[11px] text-[#475569] leading-relaxed break-words">
                    <span className="text-sub">回答摘录：</span>
                    {item.preview}
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div className="text-[10.5px] text-sub">完整报错</div>
                <div className="rounded-md border border-[#F3D3CF] bg-white px-2.5 py-2 text-[11px] text-[#7A271A] leading-relaxed whitespace-pre-wrap break-words font-num">
                  {item.error ?? "（无详细报错信息）"}
                </div>
                {item.advice ? (
                  <div className="text-[11.5px] text-[#475569] leading-relaxed">
                    <span className="font-medium text-brand">处理建议：</span>
                    {item.advice}
                  </div>
                ) : null}
              </>
            )}
          </DetailBlock>

          <DetailBlock title="联网搜索" chip={s.label} chipTone={searchChipTone} tone={searchTone}>
            {s.status === "unsupported" ? (
              <div className="text-[11.5px] text-sub leading-relaxed">
                该平台接口不提供内置联网搜索，回答仅基于模型自身知识，采集时不会有引用信源。
              </div>
            ) : s.status === "off" ? (
              <div className="text-[11.5px] text-sub leading-relaxed">
                该模型在设置中未开启「联网检索」开关，本次未测试联网。需要信源支撑时可在上方表格打开开关并保存后重新测试。
              </div>
            ) : s.status === "skip" ? (
              <div className="text-[11.5px] text-sub leading-relaxed">
                {item.status === "fail" ? "基础调用未通过，联网搜索未测试。请先解决基础调用问题后重新测试。" : s.label}
              </div>
            ) : s.status === "ok" ? (
              <>
                <div className="text-[11px] text-sub flex items-center gap-x-3 gap-y-1 flex-wrap">
                  <span>
                    延迟 <span className="text-ink font-num">{typeof s.latencyMs === "number" ? `${(s.latencyMs / 1000).toFixed(2)}s` : "—"}</span>
                  </span>
                  <span>
                    引用来源 <span className="text-ink font-num">{s.citations ?? 0}</span> 条
                  </span>
                  <span>
                    搜索次数 <span className="text-ink font-num">{s.searchCount ?? 0}</span>
                  </span>
                </div>
                {s.preview ? (
                  <div className="rounded-md border border-line bg-white px-2.5 py-2 text-[11px] text-[#475569] leading-relaxed break-words">
                    <span className="text-sub">回答摘录：</span>
                    {s.preview}
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div className="text-[10.5px] text-sub">{s.status === "unverified" ? "说明" : "完整报错"}</div>
                <div
                  className={`rounded-md border px-2.5 py-2 text-[11px] leading-relaxed whitespace-pre-wrap break-words font-num ${
                    s.status === "fail"
                      ? "border-[#F3D3CF] bg-white text-[#7A271A]"
                      : "border-[#F3D9B1] bg-white text-[#7A4A00]"
                  }`}
                >
                  {s.message ?? s.label}
                </div>
                {s.advice ? (
                  <div className="text-[11.5px] text-[#475569] leading-relaxed">
                    <span className="font-medium text-brand">处理建议：</span>
                    {s.advice}
                  </div>
                ) : null}
              </>
            )}
          </DetailBlock>
        </div>

        <div className="px-5 py-3 border-t border-line text-[10.5px] text-sub leading-relaxed shrink-0">
          测试结果仅代表本次请求：每条模型每次测试发送 2 条极短问题（基础调用 + 联网搜索），消耗少量 token，不写入采集数据。
        </div>
      </div>
    </div>
  );
}

export default function ApiTestPanel() {
  const [data, setData] = useState<ApiTestResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [detail, setDetail] = useState<ApiTestItem | null>(null);

  const runTest = async () => {
    if (loading) return;
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch("/api/settings/test", { method: "POST" });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok || !j.result) {
        setErr(j?.error ?? `一键测试失败（HTTP ${r.status}）`);
        return;
      }
      setData(j.result as ApiTestResult);
      setDetail(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const sm = data?.summary;

  return (
    <div className="mb-4">
      <SectionCard
        title="API 调用一键测试"
        sub="逐个真实调用已配置的模型：检查 API 调用是否正常、联网搜索是否可用。全部正常时只显示绿色卡片；出现异常会在卡片上标红提示，点击任意模型卡片查看完整报错与处理建议。"
        right={
          <div className="flex items-center gap-2.5 flex-wrap justify-end">
            {data ? (
              <span className="text-[10.5px] text-sub">
                上次测试：{fmtCST(data.testedAt)} · 用时 {(data.durationMs / 1000).toFixed(1)}s
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => void runTest()}
              disabled={loading}
              className="btn-primary h-8 text-[12px] disabled:opacity-60"
            >
              {loading ? "测试中…" : data ? "重新测试" : "一键测试"}
            </button>
          </div>
        }
        bodyClass="p-4"
      >
        {err ? (
          <div className="rounded-lg border border-[#F3C9C4] bg-[#FEF6F5] px-3 py-2 text-[12px] text-rise">
            一键测试失败：{err}
          </div>
        ) : loading && !data ? (
          <div className="rounded-lg border border-dashed border-line bg-[#FAFBFD] px-4 py-6 text-center text-[12px] text-sub">
            正在逐个测试模型调用与联网搜索，请稍候…（需要发起真实请求，约需数十秒）
          </div>
        ) : !data || !sm ? (
          <div className="rounded-lg border border-dashed border-line bg-[#FAFBFD] px-4 py-6 text-center text-[12px] text-sub">
            尚未测试。点击右上角「一键测试」，逐个检查已配置模型的 API 调用与联网搜索状态。
          </div>
        ) : (
          <div className="space-y-3">
            {/* 结论摘要：正常仅一行绿色提示；出现异常标红 / 标黄并提示点卡查看 */}
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-[12px] leading-relaxed ${
                sm.allOk
                  ? "border-[#BFE5D2] bg-[#F0FAF5] text-[#0B6B4A]"
                  : sm.failed > 0 || sm.searchFailed > 0
                    ? "border-[#F3C9C4] bg-[#FEF6F5] text-[#9B2C24]"
                    : "border-[#F3D9B1] bg-[#FFFCF7] text-[#8A5600]"
              }`}
            >
              <div className="font-medium">
                {sm.allOk
                  ? `全部 ${sm.tested} 个模型调用正常${sm.searchEnabled ? `，联网搜索 ${sm.searchOk}/${sm.searchEnabled} 通过` : ""}`
                  : `发现异常：${
                      [
                        sm.failed > 0 ? `API 调用失败 ${sm.failed} 个` : "",
                        sm.searchFailed > 0 ? `联网搜索失败 ${sm.searchFailed} 个` : "",
                        sm.searchUnverified > 0 ? `联网未确认 ${sm.searchUnverified} 个` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    }（正常 ${sm.ok}/${sm.tested}）`}
              </div>
              <div className="mt-1 flex items-center gap-3 flex-wrap text-[11px] opacity-90">
                {!sm.allOk ? <span>点击下方标红 / 标黄的模型卡片查看完整报错与处理建议</span> : null}
                {sm.searchEnabled > 0 ? (
                  <span>
                    联网搜索：通过 {sm.searchOk} / 开启 {sm.searchEnabled}
                    {sm.searchFailed ? ` · 失败 ${sm.searchFailed}` : ""}
                    {sm.searchUnverified ? ` · 未确认 ${sm.searchUnverified}` : ""}
                  </span>
                ) : (
                  <span>未开启联网搜索测试</span>
                )}
                {sm.skipped > 0 ? <span>另有 {sm.skipped} 个模型未配置 API Key，已跳过</span> : null}
              </div>
            </div>

            {loading ? <div className="text-[11px] text-sub">正在重新测试，结果返回后自动刷新…</div> : null}

            {/* 已配置模型卡片：异常卡片标红 / 标黄，其余为白卡；点击任意卡片查看详情 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {data.items
                .filter((it) => it.configured)
                .map((it) => (
                  <ApiTestCard key={it.engineId} item={it} onOpen={() => setDetail(it)} />
                ))}
            </div>

            {/* 未配置 API Key 的模型：默认折叠，不干扰正常结果；点击仍可查看说明 */}
            {data.items.some((it) => !it.configured) ? (
              <details className="rounded-lg border border-line bg-[#FAFBFD]">
                <summary className="cursor-pointer select-none px-3 py-2 text-[11.5px] text-sub hover:text-ink">
                  未配置 API Key 的模型（{sm.skipped} 个，未发起测试）
                </summary>
                <div className="border-t border-line px-3 py-2.5 flex flex-wrap gap-1.5">
                  {data.items
                    .filter((it) => !it.configured)
                    .map((it) => (
                      <button
                        key={it.engineId}
                        type="button"
                        onClick={() => setDetail(it)}
                        title={`${it.name} · ${it.model}`}
                        className="inline-flex items-center gap-1 rounded-md border border-line bg-white px-2 py-1 text-[11px] text-sub hover:border-brand hover:text-ink transition-colors"
                      >
                        <span>{it.name}</span>
                        <span className="text-[10px] font-num text-sub/70">未配置</span>
                      </button>
                    ))}
                </div>
              </details>
            ) : null}

            <div className="text-[10px] text-sub leading-relaxed">
              测试方式：每个已配置的模型先发一条极短问题验证 API 调用（Key / 模型 / 网络 / 额度），通过后再在开启联网的模型上发起一条需联网的问题
              （方舟 web_search、通义 enable_search、DeepSeek deepseek_web_search、千帆/智谱/Kimi/混元官方搜索），检测是否返回引用来源或搜索次数；
              未配置 Key 的模型不发起请求。测试不写入采集数据，仅消耗少量 token。
            </div>
          </div>
        )}
      </SectionCard>

      {detail ? <ApiTestDetailModal item={detail} onClose={() => setDetail(null)} /> : null}
    </div>
  );
}
