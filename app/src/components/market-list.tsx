"use client";
import Link from "next/link";
import { useState } from "react";
import { LISTED_MARKETS } from "@/config/markets";
import { useMarkets, useListings } from "@/hooks/use-markets";
import { useNow } from "@/hooks/use-now";
import { usePhoenix } from "@/hooks/use-phoenix";
import { fairProbability } from "@/lib/fair";
import { fmtTimeLeft } from "@/lib/format";
import { marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";
import { Probability } from "./probability";
import { LiveBadge } from "./ui";

const keys = LISTED_MARKETS.map(m => m.pubkey);
const filters = ["All", "Under 1 day", "1–7 days", "Over 7 days"] as const;
const columns = "md:grid-cols-[minmax(0,2.6fr)_1fr_1fr_1fr_1fr_1fr]";
const labels = ["Market", "YES price", "Fair value", "Gap¹", "Time left", "Longshot"];

export function MarketList() {
  const { data, error, updatedAt, loading } = useMarkets(keys);
  const listings = useListings(keys);
  const feed = usePhoenix(LISTED_MARKETS.some(m => m.direction === "above"));
  const now = useNow();
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const rows = LISTED_MARKETS.map((lm, i) => {
    const market = data?.[i];
    const state = market && now ? marketState(market, now) : null;
    const ended = !!(state?.resolved || state?.expired);
    const fair = !ended && lm.direction === "above" ? fairProbability(feed.latest, lm.strike, feed.vol, now, market?.endTs.toNumber()) : null;
    const perp = listings.data?.[i];
    const listed = perp ? "Listed" : (perp === null || listings.status?.ready === false) ? "Unlisted" : "—";
    return { lm, state, fair, ended, listed, missing: !!data && !market };
  });
  const ended = rows.filter(row => row.ended);
  const active = rows.filter(({ ended, state }) => {
    if (ended) return false;
    if (filter === "All") return true;
    if (!state) return false;
    const days = state.secondsLeft / 86_400;
    if (filter === "Under 1 day") return days < 1;
    if (filter === "1–7 days") return days >= 1 && days <= 7;
    return days > 7;
  });

  function renderRows(items: typeof rows) {
    return <ul className="space-y-3 md:space-y-0">{items.map(({lm, state, fair, listed, missing}) => {
      const [question, ...schedule] = lm.label.split(" · ");
      const gap = fair !== null && state ? (fair - state.price) * 100 : null;
      return <li key={lm.pmMarket} className="overflow-hidden rounded-lg border border-line bg-panel md:rounded-none md:border-x-0 md:border-t-0">
        <Link href={`/market/${lm.pmMarket}`} className={`grid grid-cols-3 gap-3 px-4 py-4 transition-colors hover:bg-panel-2 md:items-center md:text-right ${columns}`}>
          <div className="col-span-3 flex items-center justify-between gap-2 border-b border-line pb-3 md:col-span-1 md:border-0 md:pb-0 md:text-left">
            <div><div className="text-base font-semibold tracking-tight">{question}</div><div className="mt-1 text-xs text-dim">{schedule.join(" · ") || lm.pmMarket.slice(0, 8)}</div></div>
            <span className="text-accent md:hidden" aria-hidden="true">↗</span>
          </div>
          <Metric label="YES price"><span className="text-long"><Probability value={state?.price} /></span></Metric>
          <Metric label="Fair value"><Probability value={fair} /></Metric>
          <Metric label="Gap¹">{gap === null ? "—" : `${gap > 0 ? "+" : ""}${gap.toFixed(1)} pp`}</Metric>
          <Metric label="Time left">{missing ? "Unavailable" : state?.resolved ? "Resolved" : fmtTimeLeft(state?.secondsLeft)}</Metric>
          <Metric label="Longshot"><span className={listed === "Listed" ? "text-accent" : "text-dim"}>{listed}</span></Metric>
        </Link>
      </li>;
    })}</ul>;
  }

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-3">
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by time to expiry">
        <span className="mr-2 text-xs text-dim">Expiry</span>
        {filters.map(item => <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}
          className={`rounded-md border px-2.5 py-1.5 text-xs ${filter === item ? "border-accent/50 bg-accent-deep/50 text-accent" : "border-transparent text-dim hover:bg-panel-2"}`}>{item}</button>)}
      </div>
      <LiveBadge updatedAt={updatedAt} error={error} />
    </div>
    {listings.status?.ready === false && <p className="text-xs text-dim">{listings.status.reason}</p>}
    {(error || listings.error || feed.error) && <p role="status" className="text-xs text-accent">{error ? "Market prices unavailable. Retrying…" : listings.error ? "Listings unavailable. Retrying…" : feed.error}</p>}
    <div className="md:overflow-hidden md:rounded-lg md:border md:border-line">
      <div className={`hidden gap-3 border-b border-line bg-panel-2 px-4 py-3 text-right text-[11px] uppercase tracking-wide text-dim md:grid ${columns}`}>
        {labels.map((label, i) => <span key={label} className={i === 0 ? "text-left" : ""}>{label}</span>)}
      </div>
      {active.length ? renderRows(active) : <p className="p-6 text-sm text-dim">{loading ? "Loading markets…" : error ? "Expiry data unavailable." : "No active markets in this expiry range."}</p>}
    </div>
    {ended.length > 0 && <details className="rounded-lg border border-line"><summary className="cursor-pointer px-4 py-3 text-sm text-dim">Ended markets ({ended.length})</summary>{renderRows(ended)}</details>}
    <p className="text-xs text-dim">¹ Fair value minus YES price, in percentage points. Fair value uses the Phoenix SOL mark and hourly volatility.</p>
  </section>;
}

function Metric({label, children}: {label: string; children: React.ReactNode}) {
  return <div><div className="mb-1 text-[11px] text-dim md:hidden">{label}</div><div className="num text-sm">{children}</div></div>;
}
