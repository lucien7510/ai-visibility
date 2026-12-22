"use client";

/** 各模型平台的 logo 资源（public/platforms 下，来源于各平台官网 favicon） */
const LOGO_SRC: Record<string, string> = {
  doubao: "/platforms/doubao.png",
  deepseek: "/platforms/deepseek.ico",
  kimi: "/platforms/kimi.ico",
  hunyuan: "/platforms/hunyuan.png",
  qwen: "/platforms/qwen.png",
  wenxin: "/platforms/wenxin.ico",
  zhipu: "/platforms/zhipu.ico",
  spark: "/platforms/spark.ico",
  stepfun: "/platforms/stepfun.svg",
  minimax: "/platforms/minimax.png",
  baichuan: "/platforms/baichuan.ico",
  yi: "/platforms/yi.png",
  gpt: "/platforms/gpt.svg",
  gemini: "/platforms/gemini.svg",
  grok: "/platforms/grok.svg",
};

export interface PlatformLogoItem {
  id: string;
  vendor: string;
  name: string;
  model: string;
  enabled?: boolean;
  configured: boolean;
}

/**
 * 展示「已配置且启用」的平台 logo 行：配置了几个就显示几个，不截断、不折叠。
 * 没有已配置平台时返回「未接入」文案。
 */
export function PlatformLogos({ platforms, size = 16 }: { platforms: PlatformLogoItem[]; size?: number }) {
  const ps = (platforms ?? []).filter((p) => p.enabled !== false && p.configured);
  if (!ps.length) return <span>未接入</span>;
  return (
    <span className="flex items-center flex-wrap gap-x-1 gap-y-1">
      {ps.map((p) => (
        <span key={p.id} className="rounded-full ring-1 ring-white bg-white inline-flex">
          <PlatformLogo vendor={p.vendor} label={`${p.name} · ${p.model}`} size={size} />
        </span>
      ))}
    </span>
  );
}

export default function PlatformLogo({
  vendor,
  label,
  size = 16,
  mark,
}: {
  /** 模型平台规范 id（vendorOf 的结果） */
  vendor: string;
  /** 用于 alt / tooltip 的平台名称 */
  label?: string;
  size?: number;
  /** 采集结果角标：fail=红色 ✕，ok=绿色 ✓，不传则不标注 */
  mark?: "fail" | "ok" | null;
}) {
  const src = LOGO_SRC[vendor];
  const base = !src ? (
    <span
      title={label ?? vendor}
      style={{ width: size, height: size, fontSize: Math.max(8, size - 7) }}
      className="rounded-full bg-canvas border border-line text-sub flex items-center justify-center shrink-0"
    >
      {(label ?? vendor).slice(0, 1)}
    </span>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={label ?? vendor}
      title={label ?? vendor}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="rounded-full object-cover shrink-0 border border-line bg-white"
    />
  );
  if (!mark) return base;
  const badge = Math.max(9, Math.round(size * 0.58));
  return (
    <span className="relative inline-flex shrink-0 align-middle" style={{ width: size, height: size }}>
      {base}
      <span
        aria-label={mark === "fail" ? "采集失败" : "采集成功"}
        title={mark === "fail" ? "采集失败" : "采集成功"}
        className={`absolute -right-1 -bottom-1 rounded-full flex items-center justify-center text-white leading-none ring-1 ring-white ${
          mark === "fail" ? "bg-[#D92D20]" : "bg-[#0E9F6E]"
        }`}
        style={{ width: badge, height: badge }}
      >
        <svg width={Math.max(6, badge - 3)} height={Math.max(6, badge - 3)} viewBox="0 0 12 12" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          {mark === "fail" ? <path d="M3 3l6 6M9 3l-6 6" /> : <path d="M2.5 6.5l2.5 2.5 4.5-5" />}
        </svg>
      </span>
    </span>
  );
}
