"use client";

import { useEffect, useState } from "react";
import PlatformLogo from "@/components/PlatformLogo";
import { useData } from "@/components/DataProvider";
import { Chip, SectionCard } from "@/components/ui";
import {
  ARK_BASE_PLAN,
  ARK_BASE_STANDARD,
  GATEWAYS,
  GATEWAY_MAP,
  type GatewayDef,
  type GatewayId,
} from "@/lib/platforms";
import { checkGatewayBase, checkGatewayKey } from "@/lib/key-guard";
import type { PlatformView } from "@/lib/view";

interface DraftModel {
  /** 前端行标识（已有模型 = 引擎 id，新增行 = tmp-xxx） */
  key: string;
  /** 已有模型 id；新增行无 id，保存时由服务端生成 */
  id?: string;
  isPrimary: boolean;
  name: string;
  model: string;
  search: boolean;
  enabled: boolean;
  isNew?: boolean;
}

interface Draft {
  gateway: GatewayId;
  apiKey: string;
  baseUrl: string;
  models: DraftModel[];
  removed: string[];
}

function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`w-9 h-5 rounded-full relative transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
        checked ? "bg-brand" : "bg-[#CBD5E1]"
      }`}
    >
      <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${checked ? "right-0.5" : "left-0.5"}`} />
    </button>
  );
}

export default function GatewaySection({
  onFlash,
}: {
  onFlash: (msg: { tone: "ok" | "err"; text: string }) => void;
}) {
  const { state, refresh } = useData();
  const [openId, setOpenId] = useState<GatewayId | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [modalErr, setModalErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [addName, setAddName] = useState("");
  const [newModel, setNewModel] = useState("");
  const [addSearch, setAddSearch] = useState(true);
  const [addErr, setAddErr] = useState<string | null>(null);

  const platforms = state?.platforms ?? [];

  /** 某多模型平台下的全部模型（内置主引擎排在前面） */
  const enginesOf = (gwId: GatewayId, list: PlatformView[] = platforms): PlatformView[] => {
    const gw = GATEWAY_MAP[gwId];
    return list
      .filter((p) => p.gateway === gwId)
      .sort((a, b) => (a.id === gw.primaryId ? -1 : b.id === gw.primaryId ? 1 : 0));
  };

  // Esc 关闭弹窗（保存中不关闭）
  useEffect(() => {
    if (!openId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) closeModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, saving]);

  const closeModal = () => {
    if (saving) return;
    setOpenId(null);
    setDraft(null);
    setModalErr(null);
    setAddErr(null);
    setAddName("");
    setNewModel("");
    setAddSearch(true);
  };

  const openGateway = (gw: GatewayDef) => {
    if (!state) return;
    const list = enginesOf(gw.id);
    const models: DraftModel[] = list.map((p) => ({
      key: p.id,
      id: p.id,
      isPrimary: p.id === gw.primaryId,
      name: p.name,
      model: p.model,
      search: p.search,
      enabled: p.configured && p.enabled,
    }));
    if (!models.some((m) => m.isPrimary)) {
      models.unshift({
        key: gw.primaryId,
        id: gw.primaryId,
        isPrimary: true,
        name: gw.name,
        model: "",
        search: true,
        enabled: false,
      });
    }
    const primaryView = list.find((p) => p.id === gw.primaryId);
    setDraft({
      gateway: gw.id,
      apiKey: "",
      baseUrl: gw.id === "ark" ? state.settings.arkBaseUrl || gw.baseUrl : primaryView?.baseUrl || gw.baseUrl,
      models,
      removed: [],
    });
    setModalErr(null);
    setAddErr(null);
    setAddName("");
    setNewModel("");
    setAddSearch(true);
    setOpenId(gw.id);
  };

  if (!state) return null;

  const gw = draft ? GATEWAY_MAP[draft.gateway] : openId ? GATEWAY_MAP[openId] : null;
  const primary = gw ? platforms.find((p) => p.id === gw.primaryId) : undefined;
  const savedKeyMask = primary?.keyMask ?? "";
  const keySource = primary?.keySource ?? null;
  const keyFromEnv = keySource === "env";
  const hadSavedKey = !!savedKeyMask;
  const configuredNow = hadSavedKey || !!draft?.apiKey.trim();
  const enabledNow = configuredNow && !!draft?.models.some((m) => m.enabled);

  const patchModel = (key: string, patch: Partial<DraftModel>) => {
    setDraft((d) =>
      d ? { ...d, models: d.models.map((m) => (m.key === key ? { ...m, ...patch } : m)) } : d
    );
  };

  const changeApiKey = (value: string) => {
    setDraft((d) => {
      if (!d) return d;
      // 从「未配置」首次填入 Key：自动把各模型置为启用，保存后即生效
      const firstKey = !hadSavedKey && !d.apiKey.trim() && !!value.trim();
      return {
        ...d,
        apiKey: value,
        models: firstKey ? d.models.map((m) => ({ ...m, enabled: true })) : d.models,
      };
    });
  };

  const removeModel = (m: DraftModel) => {
    if (m.isPrimary) return;
    if (!m.isNew) {
      if (!window.confirm(`确定删除模型「${m.name || m.model}」？删除后该模型不再参与诊断（历史采集结果保留），保存后生效。`)) return;
    }
    setDraft((d) => {
      if (!d) return d;
      return {
        ...d,
        models: d.models.filter((x) => x.key !== m.key),
        removed: m.id && !m.isNew ? Array.from(new Set([...d.removed, m.id])) : d.removed,
      };
    });
  };

  const addModel = () => {
    if (!draft || !gw) return;
    const model = newModel.trim();
    const name = addName.trim();
    if (!model) {
      setAddErr("请填写模型 ID");
      return;
    }
    if (draft.models.some((m) => m.model.trim().toLowerCase() === model.toLowerCase())) {
      setAddErr(`模型 ${model} 已在列表中，无需重复添加`);
      return;
    }
    const row: DraftModel = {
      key: `tmp-${Date.now()}-${draft.models.length}`,
      isPrimary: false,
      isNew: true,
      name: name || model,
      model,
      search: addSearch,
      enabled: configuredNow,
    };
    setDraft({ ...draft, models: [...draft.models, row] });
    setAddName("");
    setNewModel("");
    setAddSearch(true);
    setAddErr(null);
  };

  const clearKey = async () => {
    if (!gw || clearing) return;
    const target = gw.id === "ark" ? "火山方舟" : gw.name;
    if (!window.confirm(`确定清除「${target}」的 API Key？清除后该平台下所有模型自动关闭启用并显示为未配置。`)) return;
    setClearing(true);
    setModalErr(null);
    try {
      const body =
        gw.id === "ark" ? { clearKey: true } : { clearPlatforms: [gw.credentialId] };
      const r = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.ok) {
        setModalErr(j?.error ?? "清除失败，请重试");
        return;
      }
      await refresh();
      setDraft((d) => (d ? { ...d, models: d.models.map((m) => ({ ...m, enabled: false })) } : d));
      onFlash({ tone: "ok", text: `已清除「${target}」的 API Key，并自动关闭该平台下所有模型` });
    } catch (e) {
      setModalErr(e instanceof Error ? e.message : String(e));
    } finally {
      setClearing(false);
    }
  };

  const save = async () => {
    if (!draft || !gw || saving) return;
    const seen = new Map<string, string>();
    for (const m of draft.models) {
      const id = m.model.trim().toLowerCase();
      if (!id) {
        setModalErr(`「${m.name || "未命名模型"}」的模型 ID 不能为空`);
        return;
      }
      const dup = seen.get(id);
      if (dup) {
        setModalErr(`模型 ${m.model.trim()} 重复：已出现在「${dup}」中`);
        return;
      }
      seen.set(id, m.name || m.model.trim());
    }
    const base = draft.baseUrl.trim();
    if (base && !/^https?:\/\//i.test(base)) {
      setModalErr("Base URL 需以 http:// 或 https:// 开头");
      return;
    }
    const keyCheck = checkGatewayKey(gw.id, draft.apiKey.trim(), base || gw.baseUrl);
    if (keyCheck.blocked) {
      setModalErr(keyCheck.error ?? "该 API Key 不可用于后端调用");
      return;
    }
    const baseCheck = checkGatewayBase(gw.id, base);
    if (baseCheck.blocked) {
      setModalErr(baseCheck.error ?? "该 Base URL 不可用于后端调用");
      return;
    }
    setSaving(true);
    setModalErr(null);
    try {
      const payload: Record<string, unknown> = {
        action: "gateway-save",
        gateway: gw.id,
        apiKey: draft.apiKey.trim(),
        models: draft.models.map((m) => ({
          id: m.id,
          name: m.name.trim(),
          model: m.model.trim(),
          search: m.search,
          enabled: configuredNow ? m.enabled : false,
        })),
        removed: draft.removed,
        // 三个平台均可修改 Base URL（留空恢复平台默认地址）
        baseUrl: draft.baseUrl.trim(),
      };

      const r = await fetch("/api/engines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.ok) {
        setModalErr(j?.error ?? `保存失败（HTTP ${r.status}）`);
        return;
      }
      await refresh();
      const enabledCount = configuredNow ? draft.models.filter((m) => m.enabled).length : 0;
      const extra =
        Array.isArray(j.disabled) && j.disabled.length
          ? `；同平台互斥：已自动关闭 ${j.disabled
              .map((x: { name?: string; model?: string }) => `${x.name ?? ""}${x.model ? `（${x.model}）` : ""}`)
              .join("、")}`
          : "";
      // 火山方舟：保存时自动识别 Key 类型并对齐 Base URL，这里把结果告知用户
      let arkNote = "";
      let keyInvalid = false;
      if (gw.id === "ark") {
        const adj = j.arkAdjusted as { to?: string; kind?: string } | null | undefined;
        if (adj && adj.to) {
          arkNote = `；已识别为${adj.kind === "plan" ? " Agent Plan 订阅 Key" : "普通方舟按量 Key"}，Base URL 已自动切换为 ${adj.to}`;
        } else if (j.arkKeyCheck === "invalid") {
          keyInvalid = true;
        }
      }
      const extraNote = typeof j.keyWarning === "string" && j.keyWarning ? `；注意：${j.keyWarning}` : "";
      onFlash(
        keyInvalid
          ? {
              tone: "err",
              text: `已保存「${gw.name}」配置，但未能识别该 Key（可能 Key 无效或网络不可达）；诊断若报 401 请核对 Key 后重新保存`,
            }
          : {
              tone: "ok",
              text: `已保存「${gw.name}」配置：${draft.models.length} 个模型，${enabledCount} 个启用${extra}${arkNote}${extraNote}`,
            }
      );
      setOpenId(null);
      setDraft(null);
    } catch (e) {
      setModalErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const configuredCount = GATEWAYS.filter((g) => enginesOf(g.id).some((p) => p.configured)).length;

  return (
    <>
      <SectionCard
        title="多模型平台"
        sub="火山方舟、阿里云百炼、百度千帆：同一把平台 Key 下可挂多个模型（各自成为采集通道）。点击平台卡片打开配置，填好 API Key 与模型后保存生效。"
        right={<Chip tone="blue">{configuredCount} / {GATEWAYS.length} 已配置</Chip>}
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {GATEWAYS.map((g) => {
            const list = enginesOf(g.id);
            const primaryView = list.find((p) => p.id === g.primaryId);
            const configured = list.some((p) => p.configured);
            const enabledCount = list.filter((p) => p.configured && p.enabled).length;
            const cardSource = primaryView?.keySource ?? null;
            const statusLabel = configured ? (enabledCount > 0 ? "已配置" : "已停用") : "未配置";
            const statusTone = configured ? (enabledCount > 0 ? "green" : "amber") : "gray";
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => openGateway(g)}
                className="group text-left rounded-xl border border-line bg-white p-4 hover:border-brand hover:shadow-[0_2px_12px_rgba(31,79,216,0.08)] transition-all focus:outline-none focus:border-brand"
                aria-label={`配置${g.name}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <PlatformLogo vendor={g.logoVendor} label={g.name} size={24} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-ink truncate">{g.name}</div>
                      <div className="text-[10px] text-sub truncate" title={g.protocol}>{g.protocol.split("（")[0]}</div>
                    </div>
                  </div>
                  <Chip tone={statusTone}>{statusLabel}</Chip>
                </div>

                <p className="text-[11px] text-sub mt-2.5 leading-relaxed">{g.desc}</p>

                <div className="mt-3 flex items-center justify-between text-[11px]">
                  <span className="text-[#475569] font-num">
                    {list.length} 个模型{configured ? ` · ${enabledCount} 个启用` : ""}
                  </span>
                  <span className="text-brand group-hover:underline">点击配置 →</span>
                </div>
                <div className="mt-1.5 text-[10px] text-sub font-num truncate" title={primaryView?.keyMask ?? undefined}>
                  {configured ? `Key：${primaryView?.keyMask ?? ""}${cardSource === "env" ? "（.env）" : ""}` : g.searchNote}
                </div>
              </button>
            );
          })}
        </div>
        <div className="mt-3 text-[10px] text-sub leading-relaxed">
          同一模型平台跨接入方式只允许一条通道启用（例如方舟里挂的 DeepSeek 与「多平台采集」里的 DeepSeek 官方通道互斥）；
          同一多模型平台下的不同模型可同时启用并分别参与诊断统计。未配置 Key 的平台下所有模型自动关闭启用。
        </div>
      </SectionCard>

      {openId && draft && gw ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#0F172A]/35 px-3 sm:px-6 py-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`配置${gw.name}`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className="w-full max-w-[860px] rounded-2xl border border-line bg-white shadow-2xl flex flex-col max-h-[calc(100vh-40px)] my-auto">
            {/* 头部 */}
            <div className="px-5 py-3.5 border-b border-line flex items-start justify-between gap-4 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <PlatformLogo vendor={gw.logoVendor} label={gw.name} size={26} />
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-ink flex items-center gap-2">
                    <span className="truncate">{gw.name}</span>
                    <Chip tone={configuredNow ? (enabledNow ? "green" : "amber") : "gray"}>
                      {configuredNow ? (enabledNow ? "已配置" : "已停用") : "未配置"}
                    </Chip>
                  </div>
                  <div className="text-[10.5px] text-sub mt-0.5 font-num truncate" title={gw.protocol}>{gw.protocol}</div>
                </div>
              </div>
              <button type="button" onClick={closeModal} disabled={saving} className="btn-ghost h-7 text-[12px] shrink-0 disabled:opacity-50">
                关闭
              </button>
            </div>

            {/* 内容 */}
            <div className="px-5 py-4 overflow-y-auto scroll-thin space-y-4">
              {modalErr ? (
                <div className="rounded-lg border border-[#F3C9C4] bg-[#FEF6F5] px-3 py-2 text-[11.5px] text-rise leading-relaxed">
                  {modalErr}
                </div>
              ) : null}

              {/* API Key */}
              <div>
                <div className="text-[11px] text-sub mb-1.5">API Key（仅保存在服务端，不回显明文）</div>
                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                  <input
                    type={keyFromEnv ? "text" : "password"}
                    value={keyFromEnv ? savedKeyMask : draft.apiKey}
                    onChange={(e) => changeApiKey(e.target.value)}
                    disabled={keyFromEnv}
                    title={keyFromEnv ? "Key 来自项目根目录 .env，如需更换请修改 .env 文件" : undefined}
                    placeholder={hadSavedKey ? `当前：${savedKeyMask}（留空则不修改）` : `粘贴${gw.name} API Key`}
                    className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-line text-[13px] font-num outline-none focus:border-brand disabled:bg-[#F8FAFC] disabled:text-sub"
                  />
                  {hadSavedKey && !keyFromEnv ? (
                    <button
                      type="button"
                      onClick={() => void clearKey()}
                      disabled={clearing || saving}
                      className="btn h-9 px-3 shrink-0 text-[12px] border border-line text-sub hover:text-rise disabled:opacity-50"
                    >
                      {clearing ? "清除中…" : "清除 Key"}
                    </button>
                  ) : null}
                  {keyFromEnv ? (
                    <span className="text-[10px] text-[#B76E00] shrink-0">来自项目 .env</span>
                  ) : null}
                </div>
                <div className="text-[10px] text-sub mt-1.5 leading-relaxed">
                  {gw.id === "ark"
                    ? "火山方舟支持两类 Key，填任意一种即可：普通方舟（按量付费）API Key 与 Agent Plan（订阅套餐）专属 Key 不能混用，但无需手动区分——保存时会自动识别 Key 类型并对齐接口地址（普通方舟 …/api/v3，Agent Plan …/api/plan/v3）。模型 ID 可自由填写任意已开通模型或接入点（ep-xxxx）。"
                    : gw.id === "bailian"
                      ? "只支持阿里云百炼按量付费 API Key（sk- 开头）。编程订阅套餐（Coding Plan / Token Plan）的专属 Key（sk-sp- 开头）仅限编程工具交互式使用、官方禁止后端 / 自动化调用，不能填在这里。Key 与地域、Base URL 必须配套（北京 dashscope.aliyuncs.com / 新加坡 dashscope-intl.aliyuncs.com，各地域 Key 独立不通用；业务空间专属域名只接受该空间的 Key）。当前联网适配 Qwen 系列；百炼上托管的第三方模型（DeepSeek / GLM / Kimi 等）联网支持度以平台为准，如需官方口径建议使用各自官方 API 通道。"
                      : "只支持百度千帆新版按量付费 API Key（通常以 bce-v3/ALTAK-… 开头，直接 Bearer 传递），配 https://qianfan.baidubce.com/v2；旧版 AK/SK 换取的 access_token 只适用于旧接口，不能用于 v2。Coding Plan 编程订阅套餐的专属 Key（sk-sp- 开头）与专属地址（…/v2/coding）仅限编程工具交互式使用、官方禁止后端 / 自动化调用，不能填在这里。内置联网适配 ERNIE / 文心系列（web_search 参数，百度搜索）；第三方模型联网支持度以平台为准。"}
                  {" "}Key 只读取项目根目录 .env / .env.local 与界面保存的值，不读取终端或系统环境变量；项目 .env 中已填写时优先使用 .env（此处不可改，请编辑 .env）。
                </div>
              </div>

              {/* Base URL */}
              <div>
                <div className="text-[11px] text-sub mb-1.5">
                  Base URL（{gw.id === "ark" ? "OpenAI 协议地址" : gw.id === "bailian" ? "DashScope 兼容模式地址" : "千帆 v2 地址"}，可修改）
                </div>
                <input
                  value={draft.baseUrl}
                  onChange={(e) => {
                    setDraft({ ...draft, baseUrl: e.target.value });
                    if (modalErr) setModalErr(null);
                  }}
                  placeholder={gw.baseUrl}
                  aria-label={`${gw.name} Base URL`}
                  className="w-full h-9 px-3 rounded-lg border border-line text-[13px] font-num outline-none focus:border-brand"
                />
                {gw.id === "ark" ? (
                  <div className="text-[10px] text-sub mt-1.5 flex items-center gap-2 flex-wrap">
                    <span>普通方舟（默认）：<code>…/api/v3</code>　Agent Plan：<code>…/api/plan/v3</code></span>
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, baseUrl: ARK_BASE_STANDARD })}
                      className="text-brand hover:underline"
                    >
                      填普通方舟地址
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, baseUrl: ARK_BASE_PLAN })}
                      className="text-brand hover:underline"
                    >
                      填 Agent Plan 地址
                    </button>
                  </div>
                ) : (
                  <div className="text-[10px] text-sub mt-1.5 flex items-center gap-2 flex-wrap leading-relaxed">
                    <span>
                      默认：<code>{gw.baseUrl}</code>
                      {gw.id === "bailian"
                        ? "（兼容模式地址，调用时自动同源换算为原生多模态接口；国际站或代理地址也可替换）"
                        : "（调用时自动拼接 /chat/completions；代理地址也可替换）"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, baseUrl: gw.baseUrl })}
                      className="text-brand hover:underline shrink-0"
                    >
                      恢复默认地址
                    </button>
                  </div>
                )}
                <div className="text-[10px] text-sub mt-1">
                  留空保存即恢复平台默认地址；保存后该平台下所有模型（含新增模型）共用此地址。
                  {gw.id === "ark"
                    ? " 使用官方地址保存时会按 Key 类型自动对齐（普通方舟 ↔ …/api/v3，Agent Plan ↔ …/api/plan/v3）；填写自定义代理地址时不会自动改写。"
                    : gw.id === "bailian"
                      ? " Key、地域与地址必须配套：北京地域用 dashscope.aliyuncs.com，新加坡用 dashscope-intl.aliyuncs.com，跨地域 401；订阅套餐专属地址（coding / token-plan 域名）仅限编程工具，禁止后端调用，保存时会被拒绝。"
                      : " 请使用通用地址 https://qianfan.baidubce.com/v2；Coding Plan 专属地址（…/v2/coding）仅限编程工具，禁止后端调用，保存时会被拒绝。"}
                </div>
              </div>

              {/* 模型列表 */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="text-[11px] text-sub">模型（每个模型独立成为一个采集通道，共用本平台 Key）</div>
                  <span className="text-[10px] text-sub font-num">{draft.models.length} 个模型</span>
                </div>
                <div className="rounded-xl border border-line overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px]">
                      <thead className="bg-[#FAFBFD] border-b border-line">
                        <tr className="text-[11px] text-sub">
                          <th className="text-left font-normal px-3 py-2 w-[30%] min-w-[170px]">显示名称</th>
                          <th className="text-left font-normal px-3 py-2 w-[34%] min-w-[230px]">模型 ID / 接入点</th>
                          <th className="text-center font-normal px-2 py-2 w-[74px]">联网检索</th>
                          <th className="text-center font-normal px-2 py-2 w-[64px]">启用</th>
                          <th className="text-left font-normal px-3 py-2 w-[72px]">操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {draft.models.map((m) => {
                          const on = configuredNow && m.enabled;
                          return (
                            <tr key={m.key} className="border-b border-line last:border-0 align-middle">
                              <td className="px-3 py-2">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    value={m.name}
                                    onChange={(e) => patchModel(m.key, { name: e.target.value })}
                                    placeholder="显示名称"
                                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-line text-[12px] outline-none focus:border-brand"
                                  />
                                  {m.isPrimary ? <span className="text-[10px] text-sub shrink-0">默认</span> : null}
                                </div>
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  value={m.model}
                                  onChange={(e) => patchModel(m.key, { model: e.target.value })}
                                  placeholder="模型 ID"
                                  className="w-full h-8 px-2.5 rounded-lg border border-line text-[12px] font-num outline-none focus:border-brand"
                                />
                              </td>
                              <td className="px-2 py-2 text-center">
                                <div className="inline-flex">
                                  <Switch
                                    checked={m.search}
                                    onChange={() => patchModel(m.key, { search: !m.search })}
                                    label={`${m.name || m.model} 联网检索`}
                                  />
                                </div>
                              </td>
                              <td className="px-2 py-2 text-center">
                                <div className="inline-flex">
                                  <Switch
                                    checked={on}
                                    disabled={!configuredNow}
                                    onChange={() => patchModel(m.key, { enabled: !m.enabled })}
                                    label={`${m.name || m.model} 启用`}
                                  />
                                </div>
                              </td>
                              <td className="px-3 py-2">
                                {m.isPrimary ? (
                                  <span className="text-[10px] text-sub">不可删除</span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => removeModel(m)}
                                    className="text-[11px] text-sub hover:text-rise hover:underline disabled:opacity-50"
                                  >
                                    删除
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* 添加模型 */}
                  <div className="border-t border-line bg-[#FAFBFD] px-3 py-3">
                    <div className="flex items-center gap-2 flex-wrap md:flex-nowrap">
                      <input
                        value={addName}
                        onChange={(e) => setAddName(e.target.value)}
                        placeholder="显示名称（选填）"
                        className="h-8 px-2.5 rounded-lg border border-line bg-white text-[12px] outline-none focus:border-brand w-[150px] shrink-0"
                      />
                      <input
                        value={newModel}
                        onChange={(e) => setNewModel(e.target.value)}
                        placeholder={
                          gw.id === "ark"
                            ? "模型 ID / 接入点，如 doubao-seed-2-1-pro-260915 或 ep-xxxx"
                            : "模型 ID，如 qwen-max / ernie-5.1"
                        }
                        className="flex-1 min-w-[180px] h-8 px-2.5 rounded-lg border border-line bg-white text-[12px] font-num outline-none focus:border-brand"
                      />
                      <div className="flex items-center gap-1.5 text-[11px] text-sub shrink-0">
                        <span>联网</span>
                        <Switch checked={addSearch} onChange={() => setAddSearch((v) => !v)} label="新模型联网检索" />
                      </div>
                      <button
                        type="button"
                        disabled={saving || !newModel.trim()}
                        onClick={addModel}
                        className="btn-primary h-8 px-3 text-[12px] disabled:opacity-50 shrink-0"
                      >
                        + 添加模型
                      </button>
                    </div>
                    <div className="text-[10px] text-sub mt-2 leading-relaxed">
                      模型 ID 直接按平台控制台 / 文档填写（火山方舟可填接入点 <code>ep-xxxx</code>），可自由填写任意模型；每个模型独立成一个采集通道。
                    </div>
                    {addErr ? <div className="text-[10.5px] text-rise mt-1.5">{addErr}</div> : null}
                  </div>
                </div>
                <div className="text-[10px] text-sub mt-2 leading-relaxed">
                  {gw.searchNote}。「联网检索」仅对支持联网的模型生效，关闭后只依据模型自身知识回答（引用信源为空，会影响信源统计）。
                  「启用」仅在已配置 Key 时可打开；停用的模型保留配置但不参与诊断与分析统计。
                </div>
              </div>
            </div>

            {/* 底部 */}
            <div className="px-5 py-3 border-t border-line flex items-center justify-between gap-3 flex-wrap shrink-0">
              <span className="text-[10px] text-sub leading-relaxed">
                保存后立即生效；Key / Base URL / 模型增删改与启用状态一次提交，全部校验通过才写入。
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button type="button" onClick={closeModal} disabled={saving} className="btn h-8 px-3 text-[12px] border border-line disabled:opacity-50">
                  取消
                </button>
                <button type="button" onClick={() => void save()} disabled={saving} className="btn-primary h-8 px-4 text-[12px] disabled:opacity-60">
                  {saving ? "保存中…" : "保存配置"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
