"use client";
import { useMemo } from "react";
import type { Sample } from "@/lib/price-samples";
import { fmtPct } from "@/lib/format";

interface Props {
  samples: Sample[];
  /** Current YES price (draws a flat line when there are < 2 samples). */
  price: number | null;
  /** Liquidation level of the ticket being built, as a YES probability. */
  liqProb?: number | null;
  liqTone?: "long" | "short";
}

const W = 100;
const H = 100;

/** Minimal SVG line chart of client-collected YES price samples. */
export function PriceChart({ samples, price, liqProb, liqTone = "long" }: Props) {
  const view = useMemo(() => {
    const pts = samples.length >= 2 ? samples : null;
    const values = pts ? pts.map((s) => s.p) : price !== null ? [price] : [];
    if (values.length === 0) return null;
    const liq = liqProb !== null && liqProb !== undefined && liqProb > 0 && liqProb < 1 ? liqProb : null;
    let lo = Math.min(...values, ...(liq !== null ? [liq] : []));
    let hi = Math.max(...values, ...(liq !== null ? [liq] : []));
    const span = Math.max(hi - lo, 0.04);
    const mid = (hi + lo) / 2;
    lo = Math.max(0, mid - span * 0.65);
    hi = Math.min(1, mid + span * 0.65);
    const y = (p: number) => H - ((p - lo) / (hi - lo || 1)) * H;
    let line = "";
    if (pts) {
      const t0 = pts[0].t;
      const t1 = pts[pts.length - 1].t;
      const x = (t: number) => ((t - t0) / (t1 - t0 || 1)) * W;
      // step line: the price only changes when someone trades
      line = pts
        .map((s, i) => (i === 0 ? `M${x(s.t)},${y(s.p)}` : `H${x(s.t)} V${y(s.p)}`))
        .join(" ");
    } else {
      line = `M0,${y(values[0])} H${W}`;
    }
    const ticks = [lo, lo + (hi - lo) / 2, hi];
    return {
      line,
      area: `${line} V${H} H0 Z`,
      ticks: ticks.map((p) => ({ p, top: (y(p) / H) * 100 })),
      liq: liq !== null ? { p: liq, top: (y(liq) / H) * 100 } : null,
      spanMins: pts ? Math.round((pts[pts.length - 1].t - pts[0].t) / 60000) : 0,
      count: pts?.length ?? 0,
    };
  }, [samples, price, liqProb]);

  if (!view) {
    return <div className="h-48 animate-pulse rounded-lg bg-panel-2" />;
  }

  const liqColor = liqTone === "long" ? "var(--color-long)" : "var(--color-short)";

  return (
    <div>
      <div className="relative h-48 pl-12">
        {view.ticks.map((t, i) => (
          <div key={i} className="absolute inset-x-0" style={{ top: `${t.top}%` }}>
            <span className="num absolute left-0 -translate-y-1/2 text-[10px] text-faint">{fmtPct(t.p)}</span>
            <div className="ml-12 border-t border-dashed border-line" />
          </div>
        ))}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="relative h-full w-full overflow-visible">
          <defs>
            <linearGradient id="pc-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={view.area} fill="url(#pc-fill)" />
          <path d={view.line} fill="none" stroke="var(--color-accent)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        </svg>
        {view.liq && (
          <div className="pointer-events-none absolute inset-x-0 pl-12" style={{ top: `${view.liq.top}%` }}>
            <div className="border-t" style={{ borderColor: liqColor, borderTopStyle: "dashed", opacity: 0.8 }} />
            <span
              className="num absolute right-0 -translate-y-full rounded px-1 text-[10px]"
              style={{ color: liqColor }}
            >
              liq {fmtPct(view.liq.p)}
            </span>
          </div>
        )}
      </div>
      <p className="mt-2 text-[11px] text-faint">
        {view.count >= 2
          ? `${view.count} samples over ${view.spanMins} min, collected in this browser every 15 s.`
          : "Collecting price samples in this browser (one every 15 s)."}
      </p>
    </div>
  );
}
