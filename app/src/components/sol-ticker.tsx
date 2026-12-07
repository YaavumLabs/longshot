"use client";
import NumberFlow from "@number-flow/react";
import { usePhoenix } from "@/hooks/use-phoenix";
import { Tick } from "./ui";

/** SOL mark from Phoenix with its 24h change; every market here is priced off it. */
export function SolTicker({ size = "sm" }: { size?: "sm" | "lg" }) {
  const feed = usePhoenix(true);
  const latest = feed.latest?.markClose;
  const day = feed.data && feed.data.length > 1 ? feed.data[Math.max(0, feed.data.length - 289)].markClose : null;
  const change = latest && day ? latest / day - 1 : null;
  const tone = change === null ? "text-faint" : change >= 0 ? "text-long" : "text-short";

  if (size === "lg") {
    const closes = (feed.data ?? []).slice(-288).map((c) => c.markClose);
    return (
      <div className="app-card w-full p-5 sm:w-[380px]">
        <div className="flex items-center justify-between gap-3">
          <span className="label">SOL mark · Phoenix</span>
          <span className={`num text-[13px] ${tone}`}>
            {change === null ? "" : `${change >= 0 ? "+" : "−"}${Math.abs(change * 100).toFixed(2)}% 24h`}
          </span>
        </div>
        <div className="mt-3 flex items-end justify-between gap-4">
          <span className="num text-[40px] leading-none font-medium tracking-tight">
            {latest ? (
              <Tick value={latest}>
                <NumberFlow value={latest} locales="en-US" format={{ style: "currency", currency: "USD", minimumFractionDigits: 2 }} />
              </Tick>
            ) : (
              "—"
            )}
          </span>
          <Spark values={closes} up={change === null || change >= 0} />
        </div>
        <div className="num mt-3 text-[13px] text-faint">
          {feed.vol ? `Volatility ${(feed.vol * 100).toFixed(2)}% per hour` : feed.error ? "Phoenix unavailable, retrying" : "Loading volatility"}
        </div>
      </div>
    );
  }

  return (
    <div className="hidden items-baseline gap-2 sm:flex" aria-label="SOL mark price from Phoenix">
      <span className="text-[13px] font-medium text-dim">SOL</span>
      <span className="num text-sm text-ink">
        {latest ? <NumberFlow value={latest} locales="en-US" format={{ style: "currency", currency: "USD", minimumFractionDigits: 2 }} /> : "—"}
      </span>
      {change !== null && (
        <span className={`num text-[13px] ${tone}`}>
          {change >= 0 ? "+" : "−"}
          {Math.abs(change * 100).toFixed(2)}%
        </span>
      )}
    </div>
  );
}

/** The last day of 5-minute closes as one line. */
function Spark({ values, up }: { values: number[]; up: boolean }) {
  if (values.length < 2) return <span className="h-12 w-[120px]" aria-hidden="true" />;
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  const d = values
    .map((v, i) => `${i === 0 ? "M" : "L"}${((i / (values.length - 1)) * 120).toFixed(1)} ${(44 - ((v - lo) / span) * 40).toFixed(1)}`)
    .join("");
  return (
    <svg width="120" height="48" viewBox="0 0 120 48" fill="none" aria-hidden="true" className="shrink-0">
      <path d={d} stroke={up ? "var(--color-long)" : "var(--color-short)"} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
