"use client";
import { useMemo } from "react";
import type { Candle } from "@/lib/fair";
import { fmtPct } from "@/lib/format";

function utc(time: number) {
  return new Date(time).toISOString().slice(5, 16).replace("T", " ");
}

export function SolChart({ candles, strike, expiry, price, fair, error }: {
  candles: Candle[] | null; strike: number; expiry?: number; price?: number; fair: number | null; error: string | null;
}) {
  const points = useMemo(() => {
    const cutoff = expiry ? expiry * 1000 : Infinity;
    return candles?.filter(c => c.time < cutoff).slice(-288) ?? [];
  }, [candles, expiry]);
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return <p className="grid min-h-48 place-items-center text-sm text-dim">{error ?? (candles ? "No Phoenix history for this expiry." : "Loading Phoenix marks…")}</p>;
  const values = points.map(c => c.markClose);
  const low = Math.min(...values, strike);
  const high = Math.max(...values, strike);
  const end = expiry && expiry * 1000 - last.time < 3_600_000 ? Math.max(last.time, expiry * 1000) : last.time;
  const x = (t: number) => 100 * (t - first.time) / Math.max(1, end - first.time);
  const y = (v: number) => 92 - 84 * (v - low) / (high - low || 1);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.time).toFixed(3)},${y(p.markClose).toFixed(3)}`).join(" ");
  return <div>
    <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
      <strong className="num text-2xl tracking-tight">${last.markClose.toFixed(2)}</strong>
      <span className="num text-xs text-dim">pm-AMM {fmtPct(price)} · fair {fmtPct(fair)}</span>
    </div>
    <div className="flex gap-2">
      <div aria-hidden="true" className="num relative w-12 shrink-0 text-[10px] text-dim">
        {[high, (low + high) / 2, low].map((v, i) => <span key={i} className="absolute right-0 -translate-y-1/2" style={{top: `${y(v)}%`}}>{v.toFixed(2)}</span>)}
      </div>
      <div className="relative h-48 min-w-0 flex-1 border-y border-line bg-panel-2/40">
      <svg aria-label={`Phoenix SOL mark in USD. Strike $${strike}.`} role="img" viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full">
        {[8, 50, 92].map(v => <path key={v} d={`M0 ${v}H100`} stroke="var(--color-line)" vectorEffect="non-scaling-stroke" />)}
        <path d={`${line} V100 H0Z`} fill="var(--color-accent)" opacity=".07" />
        <path d={line} fill="none" stroke="var(--color-accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d={`M0 ${y(strike)}H100`} stroke="var(--color-dim)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        {expiry && end === expiry * 1000 && <path d="M99.8 0V100" stroke="var(--color-dim)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />}
      </svg>
      <span className="num absolute right-1 -translate-y-1/2 bg-panel px-1 text-[11px] text-dim" style={{top: `${y(strike)}%`}}>Strike ${strike}</span>
    </div>
    </div>
    <div className="num mt-2 ml-14 flex justify-between text-[10px] text-dim"><span>{utc(first.time)}</span><span>{utc(end)} UTC</span></div>
    <p className="mt-3 text-xs text-dim">5 min marks · USD{expiry && ` · Expiry ${utc(expiry * 1000)} UTC`}</p>
  </div>;
}
