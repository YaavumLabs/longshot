"use client";
import { useMemo } from "react";
import { usePolling } from "./use-polling";
import { hourlyVol, type Candle } from "@/lib/fair";

async function fetchCandles(timeframe: string): Promise<Candle[]> {
  const response = await fetch(`/api/phoenix/candles?symbol=SOL&timeframe=${timeframe}`);
  if (!response.ok) throw new Error("Phoenix prices unavailable. Retrying…");
  return response.json();
}

export function usePhoenix(enabled: boolean) {
  const marks = usePolling(() => fetchCandles("5m"), 30_000, "SOL:5m", enabled);
  const hours = usePolling(() => fetchCandles("1h"), 300_000, "SOL:1h", enabled);
  const vol = useMemo(() => hourlyVol(hours.data ?? []), [hours.data]);
  return { ...marks, latest: marks.data?.at(-1), vol };
}
