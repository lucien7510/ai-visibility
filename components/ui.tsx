import type { ReactNode } from "react";

export function Card({
  children,
  className = "",
  hover = false,
}: {
  children: ReactNode;
  className?: string;
  hover?: boolean;
}) {
  return <div className={`card ${hover ? "card-hover" : ""} ${className}`}>{children}</div>;
}

export function SectionCard({
  title,
  sub,
  right,
  children,
  bodyClass = "p-5",
  className = "",
  hover = false,
}: {
  title: string;
  sub?: string;
  right?: ReactNode;
  children: ReactNode;
  bodyClass?: string;
  className?: string;
  hover?: boolean;
}) {
  return (
    <Card className={className} hover={hover}>
      <div className="flex flex-wrap items-start justify-between gap-2 px-5 pt-4 pb-3 border-b border-line shrink-0">
        <div className="min-w-0">
          <div className="sec-title">{title}</div>
          {sub ? <div className="sec-sub mt-1">{sub}</div> : null}
        </div>
        {right ? <div className="flex items-center gap-2 flex-wrap justify-end max-w-full shrink-0">{right}</div> : null}
      </div>
      <div className={bodyClass}>{children}</div>
    </Card>
  );
}

export function Kpi({
  label,
  value,
  unit,
  delta,
  note,
  hint,
}: {
  label: string;
  value: string | number;
  unit?: string;
  delta?: number;
  note?: ReactNode;
  hint?: string;
}) {
  const up = typeof delta === "number" && delta >= 0;
  return (
    <div className="card card-hover px-4 py-4">
      <div className="flex items-center gap-1">
        <span className="eyebrow">{label}</span>
        {hint ? (
          <span className="group relative">
            <span className="w-3.5 h-3.5 rounded-full border border-line text-[9px] text-sub flex items-center justify-center cursor-help hover:border-brand hover:text-brand transition-colors">
              ?
            </span>
            <span className="hidden group-hover:block absolute z-20 left-1/2 -translate-x-1/2 top-6 w-44 p-2.5 rounded-lg bg-ink text-white text-[11px] leading-relaxed shadow-pop">
              {hint}
            </span>
          </span>
        ) : null}
      </div>
      <div className="mt-2.5 flex items-baseline gap-1">
        <span className="kpi-num">{value}</span>
        {unit ? <span className="text-xs text-sub font-medium">{unit}</span> : null}
      </div>
      <div className="mt-2 border-t border-line/70 pt-2">
        {typeof delta === "number" ? (
          <span className={`text-[11px] font-medium ${up ? "text-rise" : "text-fall"}`}>
            {up ? "▲" : "▼"} {Math.abs(delta)}% <span className="text-sub font-normal">较上期</span>
          </span>
        ) : (
          <div className="text-[11px] text-sub flex items-center gap-1 min-w-0 leading-none">{note}</div>
        )}
      </div>
    </div>
  );
}

const tones: Record<string, string> = {
  blue: "bg-brand-soft text-brand",
  gray: "bg-canvas text-sub",
  green: "bg-[#E7F7F0] text-fall",
  red: "bg-[#FDECEA] text-rise",
  amber: "bg-[#FEF4E6] text-[#B76E00]",
  purple: "bg-[#F1ECFE] text-[#6D3FD6]",
};

export function Chip({ tone = "gray", children }: { tone?: keyof typeof tones | string; children: ReactNode }) {
  return <span className={`chip ${tones[tone] ?? tones.gray}`}>{children}</span>;
}

export function Progress({ value, tone = "#1F4FD8" }: { value: number; tone?: string }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-[#EDF0F5] overflow-hidden">
      <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, value)}%`, background: tone }} />
    </div>
  );
}

export function Ring({
  value,
  size = 108,
  stroke = 9,
  label,
  tone = "#1F4FD8",
}: {
  value: number;
  size?: number;
  stroke?: number;
  label?: string;
  tone?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const dash = (Math.min(100, Math.max(0, value)) / 100) * c;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#EDF0F5" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[19px] font-medium text-ink leading-none">{Math.round(value)}%</span>
        {label ? <span className="text-[10px] text-sub mt-1">{label}</span> : null}
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  desc,
  actions,
}: {
  title: string;
  desc?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <span className="w-1 h-5 rounded-full bg-brand shrink-0" aria-hidden="true" />
          <h1 className="text-[21px] font-semibold text-ink tracking-tight leading-none">{title}</h1>
        </div>
        {desc ? <p className="text-[12px] text-sub mt-2.5 max-w-3xl leading-relaxed pl-[18px]">{desc}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2 flex-wrap shrink-0 max-w-full">{actions}</div> : null}
    </div>
  );
}

export function Th({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <th className={`th font-normal text-left px-4 py-2.5 whitespace-nowrap ${className}`}>{children}</th>;
}

export function Td({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <td className={`td px-4 py-2.5 align-middle ${className}`}>{children}</td>;
}
