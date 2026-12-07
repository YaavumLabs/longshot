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
    return (
      <div>
        <div className="label">SOL mark · Phoenix</div>
        <div className="mt-1 flex items-baseline gap-3">
          <span className="num text-4xl font-medium tracking-tight">
            {latest ? (
              <Tick value={latest}>
                <NumberFlow value={latest} locales="en-US" format={{ style: "currency", currency: "USD", minimumFractionDigits: 2 }} />
              </Tick>
            ) : (
              "—"
            )}
          </span>
          <span className={`num text-sm ${tone}`}>
            {change === null ? "" : `${change >= 0 ? "+" : "−"}${Math.abs(change * 100).toFixed(2)}% 24h`}
          </span>
        </div>
        <div className="num mt-1 text-[13px] text-faint">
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
