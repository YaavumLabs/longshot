"use client";
import Link from "next/link";
import { useMemo } from "react";
import { decodeName } from "@pm-amm/sdk";
import { LISTED_MARKETS } from "@/config/markets";
import { useMarkets, useListings } from "@/hooks/use-markets";
import { useNow } from "@/hooks/use-now";
import { fmtPct, fmtTimeLeft } from "@/lib/format";
import { marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";
import { LiveBadge } from "./ui";

export function MarketList() {
  const pubkeys = useMemo(() => LISTED_MARKETS.map((m) => m.pubkey), []);
  const { data, error, loading, updatedAt } = useMarkets(pubkeys);
  const listings = useListings(pubkeys);
  const now = useNow();

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-medium text-ink">Listed markets</h2>
        <LiveBadge updatedAt={updatedAt} error={error} />
      </div>

      {(error || listings.error || listings.status?.ready === false) && (
        <p className="px-4 py-2 text-xs text-dim">{error ?? listings.error ?? (listings.status?.ready === false && listings.status.reason)}</p>
      )}
      {LISTED_MARKETS.length === 0 && (
        <p className="px-4 py-8 text-sm text-dim">No markets listed yet. The ladder bot writes them to src/config/markets.json.</p>
      )}

      <div className="hidden grid-cols-[minmax(0,1fr)_110px_110px_110px_90px] gap-3 border-b border-line px-4 py-2 text-[11px] uppercase tracking-wider text-faint md:grid">
        <span>Market</span>
        <span className="text-right">YES</span>
        <span className="text-right">NO</span>
        <span className="text-right">Time left</span>
        <span />
      </div>

      <ul>
        {LISTED_MARKETS.map((lm, i) => {
          const m = data?.[i] ?? null;
          const s = m && now ? marketState(m, now) : null;
          const perp = listings.data?.[i];
          const closed = s ? s.resolved || s.expired : false;
          const onchainName = m ? decodeName(m.name) : null;
          return (
            <li key={lm.pmMarket} className="border-b border-line last:border-b-0">
              <Link
                href={`/market/${lm.pmMarket}`}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 transition-colors hover:bg-panel-2 md:grid-cols-[minmax(0,1fr)_110px_110px_110px_90px]"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-ink">{lm.label}</div>
                  <div className="num truncate text-[11px] text-faint">
                    {perp === null && "Unlisted on Longshot · "}
                    {onchainName && onchainName !== lm.label ? onchainName : lm.pmMarket}
                  </div>
                </div>
                <div className="num text-right text-sm md:text-base">
                  {s ? (
                    <span className="text-long">{fmtPct(s.price)}</span>
                  ) : m === null && !loading && data ? (
                    <span className="text-short">not found</span>
                  ) : (
                    <Skeleton />
                  )}
                  <span className="ml-1 text-[11px] text-faint md:hidden">YES</span>
                </div>
                <div className="num hidden text-right text-sm text-short md:block">
                  {s ? fmtPct(1 - s.price) : <Skeleton />}
                </div>
                <div className="num col-start-1 text-[11px] text-dim md:col-start-auto md:text-right md:text-sm">
                  {s ? (
                    closed ? (
                      <span className="text-faint">{s.resolved ? `resolved ${s.winner?.toUpperCase() ?? ""}` : "expired"}</span>
                    ) : (
                      <>
                        <span className="md:hidden">ends in </span>
                        {fmtTimeLeft(s.secondsLeft)}
                      </>
                    )
                  ) : (
                    <Skeleton />
                  )}
                </div>
                <div className="hidden text-right md:block">
                  <span
                    className={`inline-block rounded border px-2.5 py-1 text-xs ${
                      closed ? "border-line text-faint" : "border-accent/40 text-accent"
                    }`}
                  >
                    {closed || !s || perp?.status !== 0 ? "View" : "Trade →"}
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Skeleton() {
  return <span className="inline-block h-3.5 w-12 animate-pulse rounded bg-line align-middle" />;
}
