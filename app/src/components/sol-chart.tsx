"use client";
import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type TipProps = { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }> };
import type { Candle } from "@/lib/fair";

const AXIS = { fill: "var(--color-faint)", fontSize: 12, fontFamily: "var(--font-geist-mono)" };

function hhmm(t: number) {
  return new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
}
function day(t: number) {
  return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * SOL mark as a baseline chart around the strike: above the line the market
 * resolves YES, below it NO. The colour change is the strike itself.
 */
export function SolChart({
  candles,
  strike,
  expiry,
  error,
}: {
  candles: Candle[] | null;
  strike: number;
  expiry?: number;
  error: string | null;
}) {
  const view = useMemo(() => {
    const cutoff = expiry ? expiry * 1000 : Infinity;
    const pts = (candles ?? []).filter((c) => c.time < cutoff).slice(-288).map((c) => ({ t: c.time, v: c.markClose }));
    if (pts.length < 2) return null;
    const vals = pts.map((p) => p.v);
    const dMin = Math.min(...vals);
    const dMax = Math.max(...vals);
    const fMin = Math.min(dMin, strike);
    const fMax = Math.max(dMax, strike);
    const pad = Math.max((fMax - fMin) * 0.12, fMax * 0.002);
    const t0 = pts[0].t;
    const last = pts[pts.length - 1];
    const showExpiry = !!expiry && expiry * 1000 - last.t < 3 * 3600_000;
    const tEnd = showExpiry ? Math.max(last.t, expiry! * 1000) : last.t;
    return {
      pts,
      last,
      t0,
      tEnd,
      showExpiry,
      domain: [fMin - pad, fMax + pad] as [number, number],
      strokeOff: clamp01(dMax === dMin ? (dMax >= strike ? 1 : 0) : (dMax - strike) / (dMax - dMin)),
      fillOff: clamp01(fMax === fMin ? 1 : (fMax - strike) / (fMax - fMin)),
      above: last.v >= strike,
    };
  }, [candles, strike, expiry]);

  if (!view) {
    return (
      <div className="grid h-[300px] place-items-center text-sm text-dim">
        {error ?? (candles ? "No Phoenix history for this expiry." : "Loading Phoenix marks…")}
      </div>
    );
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="num text-2xl font-medium tracking-tight">${view.last.v.toFixed(2)}</span>
        <span className={`text-[13px] ${view.above ? "text-long" : "text-short"}`}>
          {view.above ? "Above" : "Below"} the ${strike} strike by {Math.abs((view.last.v / strike - 1) * 100).toFixed(2)}%
        </span>
      </div>
      <div className="h-[300px] w-full" role="img" aria-label={`SOL mark price over the last day, against the $${strike} strike.`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={view.pts} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="sol-stroke" x1="0" y1="0" x2="0" y2="1">
                <stop offset={0} stopColor="var(--color-long)" />
                <stop offset={view.strokeOff} stopColor="var(--color-long)" />
                <stop offset={view.strokeOff} stopColor="var(--color-short)" />
                <stop offset={1} stopColor="var(--color-short)" />
              </linearGradient>
              <linearGradient id="sol-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset={0} stopColor="var(--color-long)" stopOpacity={0.24} />
                <stop offset={view.fillOff} stopColor="var(--color-long)" stopOpacity={0.02} />
                <stop offset={view.fillOff} stopColor="var(--color-short)" stopOpacity={0.02} />
                <stop offset={1} stopColor="var(--color-short)" stopOpacity={0.24} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="2 4" />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={[view.t0, view.tEnd]}
              tickFormatter={hhmm}
              tick={AXIS}
              axisLine={false}
              tickLine={false}
              minTickGap={56}
            />
            <YAxis
              orientation="right"
              domain={view.domain}
              tickFormatter={(v: number) => `$${v.toFixed(2)}`}
              tick={AXIS}
              axisLine={false}
              tickLine={false}
              width={64}
              tickCount={5}
            />
            <Tooltip content={SolTip} cursor={{ stroke: "var(--color-line-strong)", strokeWidth: 1 }} isAnimationActive={false} />
            <ReferenceLine
              y={strike}
              stroke="var(--color-accent)"
              strokeDasharray="5 4"
              label={{ value: `Strike $${strike}`, position: "insideTopLeft", fill: "var(--color-accent)", fontSize: 12, fontFamily: "var(--font-geist-mono)" }}
            />
            {view.showExpiry && (
              <ReferenceLine
                x={expiry! * 1000}
                stroke="var(--color-dim)"
                strokeDasharray="3 4"
                label={{ value: "Expiry", position: "insideTopRight", fill: "var(--color-dim)", fontSize: 12 }}
              />
            )}
            <Area
              type="linear"
              dataKey="v"
              baseValue={strike}
              stroke="url(#sol-stroke)"
              strokeWidth={1.75}
              fill="url(#sol-fill)"
              fillOpacity={1}
              dot={false}
              activeDot={{ r: 4, fill: "var(--color-ink)", stroke: "var(--color-bg)", strokeWidth: 2 }}
              animationDuration={900}
              animationEasing="ease-out"
            />
            <ReferenceDot
              x={view.last.t}
              y={view.last.v}
              r={4}
              fill={view.above ? "var(--color-long)" : "var(--color-short)"}
              stroke="var(--color-bg)"
              strokeWidth={2}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-3 text-[13px] text-faint">
        Phoenix SOL mark, 5-minute closes, UTC.{expiry ? ` Expires ${day(expiry * 1000)}, ${hhmm(expiry * 1000)} UTC.` : ""}
      </p>
    </div>
  );
}

function SolTip({ active, payload }: TipProps) {
  const p = payload?.[0]?.payload as { t: number; v: number } | undefined;
  if (!active || !p) return null;
  return (
    <div className="rounded-md border border-line-strong bg-panel-3 px-3 py-2 shadow-xl shadow-black/40">
      <div className="num text-[13px] text-dim">
        {day(p.t)} {hhmm(p.t)} UTC
      </div>
      <div className="num text-sm text-ink">${p.v.toFixed(3)}</div>
    </div>
  );
}
