"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { StateView } from "@/lib/view";

interface Ctx {
  state: StateView | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  reset: () => Promise<void>;
  startRun: (qids?: string[]) => Promise<{ ok: boolean; error?: string }>;
  diagnose: (qids?: string[]) => Promise<{ ok: boolean; error?: string }>;
  busy: boolean;
}

const DataCtx = createContext<Ctx | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<StateView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) throw new Error(`加载失败（${res.status}）`);
      const data = (await res.json()) as StateView;
      setState(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // 采集进行中时轮询
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const running = state?.run?.status === "running";
    if (!running) return;
    timer.current = setTimeout(() => void refresh(), 2500);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [state, refresh]);

  const reset = useCallback(async () => {
    setBusy(true);
    try {
      await fetch("/api/reset", { method: "POST" });
      await refresh();
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  const startRun = useCallback(
    async (qids?: string[]) => {
      setBusy(true);
      try {
        const res = await fetch("/api/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(qids ? { qids } : {}),
        });
        const data = await res.json();
        await refresh();
        if (!res.ok || !data.ok) return { ok: false, error: data?.error ?? "启动失败" };
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      } finally {
        setBusy(false);
      }
    },
    [refresh]
  );

  const diagnose = useCallback(
    async (qids?: string[]) => {
      setBusy(true);
      try {
        const res = await fetch("/api/diagnose", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(qids ? { qids } : {}),
        });
        const data = await res.json();
        await refresh();
        if (!res.ok || !data.ok) return { ok: false, error: data?.error ?? "启动失败" };
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) };
      } finally {
        setBusy(false);
      }
    },
    [refresh]
  );

  return (
    <DataCtx.Provider value={{ state, loading, error, refresh, reset, startRun, diagnose, busy }}>
      {children}
    </DataCtx.Provider>
  );
}

export function useData(): Ctx {
  const ctx = useContext(DataCtx);
  if (!ctx) throw new Error("useData 必须在 DataProvider 内使用");
  return ctx;
}
