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
import type { Sample } from "@/lib/price-samples";
import { useNow } from "@/hooks/use-now";

interface Props {
  samples: Sample[];
  /** Current YES price (draws a flat line when there are < 2 samples). */
  price: number | null;
  /** Fair value, as a YES probability. */
  fair?: number | null;
  /** Liquidation level of the ticket being built, as a YES probability. */
  liqProb?: number | null;
  liqTone?: "long" | "short";
}

const AXIS = { fill: "var(--color-faint)", fontSize: 12, fontFamily: "var(--font-geist-mono)" };
const pct = (p: number) => `${(p * 100).toFixed(1)}%`;
const hhmm = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** YES price as a step line (it only moves when someone trades), with fair value and the ticket's liquidation level. */
export function PriceChart({ samples, price, fair, liqProb, liqTone = "long" }: Props) {
  const nowSecs = useNow();
  const view = useMemo(() => {
    const now = (nowSecs ?? 0) * 1000;
    const pts =
      samples.length >= 2
        ? samples.map((s) => ({ t: s.t, v: s.p }))
        : price !== null
          ? [
              { t: now - 60_000, v: price },
              { t: now, v: price },
            ]
          : null;
    if (!pts) return null;
    const liq = liqProb != null && liqProb > 0 && liqProb < 1 ? liqProb : null;
    const levels = [...pts.map((p) => p.v), ...(liq !== null ? [liq] : []), ...(fair != null ? [fair] : [])];
    let lo = Math.min(...levels);
    let hi = Math.max(...levels);
    const span = Math.max(hi - lo, 0.06);
    const mid = (hi + lo) / 2;
    lo = Math.max(0, mid - span * 0.7);
    hi = Math.min(1, mid + span * 0.7);
    return { pts, last: pts[pts.length - 1], liq, lo, hi, count: samples.length };
  }, [samples, price, fair, liqProb, nowSecs]);

  if (!view) return <div className="h-[300px] rounded-md bg-panel-2" aria-busy="true" />;

  const liqColor = liqTone === "long" ? "var(--color-long)" : "var(--color-short)";

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="num text-2xl font-medium tracking-tight text-long">{pct(view.last.v)}</span>
        <span className="text-[13px] text-dim">YES price on the pm-AMM</span>
      </div>
      <div className="h-[300px] w-full" role="img" aria-label="YES price samples with fair value and liquidation level.">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={view.pts} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="odds-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset={0} stopColor="var(--color-long)" stopOpacity={0.2} />
                <stop offset={1} stopColor="var(--color-long)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="2 4" />
            <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={hhmm} tick={AXIS} axisLine={false} tickLine={false} minTickGap={64} />
            <YAxis orientation="right" domain={[view.lo, view.hi]} tickFormatter={pct} tick={AXIS} axisLine={false} tickLine={false} width={56} tickCount={5} />
            <Tooltip content={OddsTip} cursor={{ stroke: "var(--color-line-strong)", strokeWidth: 1 }} isAnimationActive={false} />
            {fair != null && (
              <ReferenceLine
                y={fair}
                stroke="var(--color-accent)"
                strokeDasharray="5 4"
                label={{ value: `Fair ${pct(fair)}`, position: "insideTopLeft", fill: "var(--color-accent)", fontSize: 12, fontFamily: "var(--font-geist-mono)" }}
              />
            )}
            {view.liq !== null && (
              <ReferenceLine
                y={view.liq}
                stroke={liqColor}
                strokeDasharray="3 3"
                label={{ value: `Liquidation ${pct(view.liq)}`, position: "insideBottomLeft", fill: liqColor, fontSize: 12, fontFamily: "var(--font-geist-mono)" }}
              />
            )}
            <Area
              type="stepAfter"
              dataKey="v"
              stroke="var(--color-long)"
              strokeWidth={1.75}
              fill="url(#odds-fill)"
              fillOpacity={1}
              dot={false}
              activeDot={{ r: 4, fill: "var(--color-ink)", stroke: "var(--color-bg)", strokeWidth: 2 }}
              animationDuration={700}
            />
            <ReferenceDot x={view.last.t} y={view.last.v} r={4} fill="var(--color-long)" stroke="var(--color-bg)" strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-3 text-[13px] text-faint">
        {view.count >= 2
          ? `${view.count} samples, collected in this browser every 15 s. The pm-AMM keeps no price history.`
          : "Collecting price samples in this browser, one every 15 s. The pm-AMM keeps no price history."}
      </p>
    </div>
  );
}

function OddsTip({ active, payload }: TipProps) {
  const p = payload?.[0]?.payload as { t: number; v: number } | undefined;
  if (!active || !p) return null;
  return (
    <div className="rounded-md border border-line-strong bg-panel-3 px-3 py-2 shadow-xl shadow-black/40">
      <div className="num text-[13px] text-dim">{hhmm(p.t)}</div>
      <div className="num text-sm text-long">YES {pct(p.v)}</div>
    </div>
  );
}
