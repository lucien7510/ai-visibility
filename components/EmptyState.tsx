import type { ReactNode } from "react";

export default function EmptyState({
  title,
  desc,
  action,
  compact = false,
}: {
  title: string;
  desc?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`flex flex-col items-center justify-center text-center ${compact ? "py-8" : "py-14"}`}>
      <div className="w-11 h-11 rounded-xl bg-canvas border border-dashed border-[#CBD5E1] flex items-center justify-center mb-3">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#9AA6B6" strokeWidth="1.5" strokeLinecap="round">
          <path d="M4 7h16M4 12h10M4 17h6" />
        </svg>
      </div>
      <div className="text-[13px] text-ink font-medium">{title}</div>
      {desc ? <div className="text-[11px] text-sub mt-1.5 max-w-[380px] leading-relaxed">{desc}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
