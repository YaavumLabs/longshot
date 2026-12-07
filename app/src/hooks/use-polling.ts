"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export interface PollState<T> {
  data: T | null;
  error: string | null;
  /** True until the first result (or error) arrives. */
  loading: boolean;
  /** Unix ms of the last successful fetch. */
  updatedAt: number | null;
  refresh: () => void;
}

/**
 * Run `fn` now and every `intervalMs` while the tab is visible. Pauses when
 * `document.visibilityState === "hidden"` and refetches on return if stale.
 * `key` restarts polling (e.g. a market address); `enabled=false` idles.
 */
export function usePolling<T>(
  fn: () => Promise<T>,
  intervalMs: number,
  key: string,
  enabled = true,
): PollState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const fnRef = useRef(fn);
  const runRef = useRef<() => void>(() => {});

  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;
    let last = 0;

    const schedule = (ms: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, ms);
    };

    async function run() {
      if (cancelled || inFlight) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return; // resumes on visibilitychange
      inFlight = true;
      try {
        const result = await fnRef.current();
        if (cancelled) return;
        last = Date.now();
        setData(result);
        setError(null);
        setUpdatedAt(last);
      } catch (e) {
        if (cancelled) return;
        setData(null);
        setUpdatedAt(null);
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        inFlight = false;
        if (!cancelled) {
          setSettledKey(key);
          schedule(intervalMs);
        }
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible" && Date.now() - last >= intervalMs) schedule(0);
    };

    runRef.current = () => schedule(0);
    schedule(0);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intervalMs, key, enabled]);

  const refresh = useCallback(() => runRef.current(), []);
  const fresh = enabled && settledKey === key;

  return {
    data: fresh ? data : null,
    error: fresh ? error : null,
    loading: enabled && !fresh,
    updatedAt: fresh ? updatedAt : null,
    refresh,
  };
}
