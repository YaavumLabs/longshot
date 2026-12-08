"use client";
import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { LISTED_MARKETS, type ListedMarketParsed } from "@/config/markets";
import { useMarkets, useListings } from "@/hooks/use-markets";
import { useNow } from "@/hooks/use-now";
import { usePhoenix } from "@/hooks/use-phoenix";
import { fairProbability } from "@/lib/fair";
import { fmtTimeLeft } from "@/lib/format";
import { marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";
import { MyPositions } from "./my-positions";
import { Probability } from "./probability";
import { GapChip, LiveBadge, OddsBar, Segmented, Tick } from "./ui";

const keys = LISTED_MARKETS.map((m) => m.pubkey);
const FILTERS = ["All", "Under 1 day", "1–7 days", "Over 7 days"] as const;
type Filter = (typeof FILTERS)[number];

const COLS = "md:grid-cols-[minmax(150px,1.1fr)_minmax(180px,2fr)_76px_76px_96px_84px_188px]";

interface LadderRow {
  lm: ListedMarketParsed;
  price: number | null;
  fair: number | null;
  secondsLeft: number | null;
  endTs: number | null;
  ended: boolean;
  resolved: boolean;
  winner: string | null;
  listed: "Listed" | "Not listed" | "—";
  missing: boolean;
}

function fmtExpiry(ts: number | null, fallback: string) {
  if (!ts) return fallback;
  const d = new Date(ts * 1000);
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${date}, ${time} UTC`;
}

function strikeText(lm: ListedMarketParsed) {
  if (lm.strike === null) return lm.label.split(" · ")[0];
  const op = lm.direction === "below" ? (lm.inclusive ? "≤" : "<") : lm.inclusive ? "≥" : ">";
  const k = lm.strike >= 100 ? lm.strike.toFixed(0) : lm.strike.toFixed(2).replace(/\.?0+$/, "");
  return `SOL ${op} $${k}`;
}

export function MarketList() {
  const { data, error, updatedAt, loading } = useMarkets(keys);
  const listings = useListings(keys);
  const feed = usePhoenix(LISTED_MARKETS.some((m) => m.direction === "above"));
  const now = useNow();
  const [filter, setFilter] = useState<Filter>("All");

  const rows: LadderRow[] = LISTED_MARKETS.map((lm, i) => {
    const market = data?.[i];
    const state = market && now ? marketState(market, now) : null;
    const ended = !!(state?.resolved || state?.expired);
    const endTs = market ? market.endTs.toNumber() : null;
    const fair = !ended && lm.direction === "above" ? fairProbability(feed.latest, lm.strike, feed.vol, now, endTs ?? undefined) : null;
    const perp = listings.data?.[i];
    const listed = perp ? "Listed" : perp === null || listings.status?.ready === false ? "Not listed" : "—";
    return {
      lm,
      price: state?.price ?? null,
      fair,
      secondsLeft: state?.secondsLeft ?? null,
      endTs,
      ended,
      resolved: !!state?.resolved,
      winner: state?.winner ?? null,
      listed,
      missing: !!data && !market,
    };
  });

  const active = rows.filter((r) => {
    if (r.ended) return false;
    if (filter === "All") return true;
    if (r.secondsLeft === null) return false;
    const days = r.secondsLeft / 86_400;
    if (filter === "Under 1 day") return days < 1;
    if (filter === "1–7 days") return days >= 1 && days <= 7;
    return days > 7;
  });
  const ended = rows.filter((r) => r.ended);

  const groups = groupByExpiry(active);
  const endedGroups = groupByExpiry(ended);

  const live = rows.filter((r) => !r.ended && r.price !== null);
  const best = live
    .filter((r) => r.fair !== null)
    .sort((a, b) => Math.abs(b.fair! - b.price!) - Math.abs(a.fair! - a.price!))[0];
  const next = live.filter((r) => r.secondsLeft !== null).sort((a, b) => a.secondsLeft! - b.secondsLeft!)[0];

  return (
    <section className="space-y-6">
      <div className="enter-2 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Summary label="Open markets" value={loading ? "—" : String(live.length)} sub={`${ended.length} ended`} />
        <Summary
          label="Widest gap to fair"
          value={best ? <GapChip price={best.price} fair={best.fair} /> : "—"}
          sub={best ? strikeText(best.lm) : feed.error ? "Phoenix unavailable" : "Waiting for Phoenix"}
          href={best ? `/market/${best.lm.pmMarket}` : undefined}
        />
        <Summary label="Next expiry" value={next ? fmtTimeLeft(next.secondsLeft) : "—"} sub={next ? strikeText(next.lm) : ""} />
        <Summary
          label="Longshot program"
          value={listings.status === null ? "Checking" : listings.status.ready ? "Live on devnet" : "Not deployed yet"}
          sub={listings.status?.ready ? "Trading open" : "Prices are live, trading opens on deploy"}
          tone={listings.status?.ready ? "long" : "accent"}
          text
        />
      </div>

      <MyPositions markets={data} perps={listings.data} now={now} />

      <div className="enter-3 flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Filter by time to expiry" size="sm" value={filter} onChange={setFilter} options={FILTERS.map((f) => ({ value: f, label: f }))} />
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-dim">
          <Legend swatch={<span className="h-2 w-4 rounded-xs bg-long" />}>YES price on the pm-AMM</Legend>
          <Legend swatch={<span className="h-3 w-0.5 rounded-full bg-accent" />}>Fair value</Legend>
          <Legend swatch={<span className="hatch h-2 w-4 rounded-xs text-long/60" />}>Gap</Legend>
          <LiveBadge updatedAt={updatedAt} error={error} />
        </div>
      </div>

      {(error || listings.error || feed.error) && (
        <p role="status" className="text-[13px] text-accent">
          {error ? "Market prices unavailable. Retrying…" : listings.error ? "Listings unavailable. Retrying…" : feed.error}
        </p>
      )}

      {loading && !data ? (
        <Skeleton />
      ) : groups.length ? (
        groups.map((g) => <Ladder key={g.key} title={fmtExpiry(g.endTs, g.key)} rows={g.rows} />)
      ) : (
        <p className="app-card p-10 text-center text-sm text-dim">
          {error ? "Expiry data unavailable." : "No open markets in this expiry range."}
        </p>
      )}

      {ended.length > 0 && (
        <details className="app-card group">
          <summary className="flex h-14 cursor-pointer items-center justify-between px-5 text-sm text-dim hover:text-ink">
            <span>Ended markets ({ended.length})</span>
            <span className="num text-[13px] text-faint transition-transform duration-150 group-open:rotate-180" aria-hidden="true">
              ▾
            </span>
          </summary>
          <div className="space-y-4 border-t border-white/[0.07] p-4">
            {endedGroups.map((g) => (
              <Ladder key={g.key} title={fmtExpiry(g.endTs, g.key)} rows={g.rows} />
            ))}
          </div>
        </details>
      )}

      <p className="text-[13px] leading-relaxed text-faint">
        Fair value prices each market as a digital option on the Phoenix SOL mark, using hourly volatility from the last week.
        Gap is fair value minus the YES price, in percentage points: positive means YES looks cheap.
      </p>
    </section>
  );
}

function groupByExpiry(rows: LadderRow[]) {
  const map = new Map<string, { key: string; endTs: number | null; rows: LadderRow[] }>();
  for (const r of rows) {
    const key = r.endTs ? String(r.endTs) : (r.lm.label.split(" · ")[1] ?? "Unknown expiry");
    const g = map.get(key) ?? { key, endTs: r.endTs, rows: [] };
    g.rows.push(r);
    map.set(key, g);
  }
  const list = [...map.values()];
  list.forEach((g) => g.rows.sort((a, b) => (b.lm.strike ?? 0) - (a.lm.strike ?? 0)));
  return list.sort((a, b) => (a.endTs ?? Infinity) - (b.endTs ?? Infinity));
}

function Ladder({ title, rows }: { title: string; rows: LadderRow[] }) {
  const left = rows[0]?.secondsLeft;
  const done = rows[0]?.ended;
  return (
    <div className="app-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-5 py-4">
        <h2 className="flex items-baseline gap-3">
          <span className="ls-display text-[19px] text-ink">{title}</span>
          <span className="label">
            {rows.length} {rows.length === 1 ? "strike" : "strikes"}
          </span>
        </h2>
        <span className={`app-pill num ${done ? "text-faint" : left !== null && left !== undefined && left < 3600 ? "text-accent" : "text-dim"}`}>
          {done ? (rows[0]?.resolved ? "Resolved" : "Expired, awaiting resolution") : left != null ? `Closes in ${fmtTimeLeft(left)}` : ""}
        </span>
      </div>
      <div className={`hidden items-center gap-4 border-b border-white/[0.07] px-5 py-2.5 text-[13px] text-faint md:grid ${COLS}`}>
        <span>Strike</span>
        <span>pm-AMM YES vs fair value</span>
        <span className="text-right">YES</span>
        <span className="text-right">Fair</span>
        <span className="text-right">Gap</span>
        <span className="text-right">Longshot</span>
        <span className="text-right">Trade</span>
      </div>
      <ul className="divide-y divide-white/[0.06]">
        {rows.map((r, i) => (
          <LadderItem key={r.lm.pmMarket} r={r} index={i} />
        ))}
      </ul>
    </div>
  );
}

function LadderItem({ r, index }: { r: LadderRow; index: number }) {
  const href = `/market/${r.lm.pmMarket}`;
  return (
    <li
      className={`row-link app-rise relative grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 px-5 py-4 ${COLS}`}
      style={{ "--i": index } as CSSProperties}
    >
      <Link href={href} className="min-w-0 after:absolute after:inset-0 after:content-['']">
        <span className="block text-base font-semibold tracking-tight text-ink tabular-nums">{strikeText(r.lm)}</span>
        <span className={`mt-0.5 block truncate text-[13px] md:hidden ${r.listed === "Listed" ? "text-accent" : "text-faint"}`}>
          {r.missing ? "Unavailable" : r.ended ? endedText(r) : r.listed === "Listed" ? "Listed on Longshot" : "Not listed on Longshot yet"}
        </span>
      </Link>
      <div className="num text-right text-xl font-medium text-long md:hidden">
        <Probability value={r.price} />
      </div>
      <div className="col-span-2 md:col-span-1">
        <OddsBar price={r.price} fair={r.fair} />
      </div>
      <div className="num hidden text-right text-sm text-long md:block">
        <Tick value={r.price}>
          <Probability value={r.price} />
        </Tick>
      </div>
      <div className="num flex items-center gap-2 text-sm text-dim md:block md:text-right">
        <span className="text-[13px] text-faint md:hidden">Fair</span>
        <Probability value={r.fair} />
      </div>
      <div className="flex items-center justify-end gap-2 md:block md:text-right">
        <GapChip price={r.price} fair={r.fair} />
      </div>
      <div className={`hidden text-right text-[13px] md:block ${r.listed === "Listed" ? "text-accent" : "text-faint"}`}>{r.listed}</div>
      <div className="relative z-10 col-span-2 grid grid-cols-2 gap-2 md:col-span-1">
        {r.ended ? (
          <span className="col-span-2 text-right text-[13px] text-faint">{endedText(r)}</span>
        ) : (
          <>
            <Link
              href={`${href}?side=long`}
              className="btn flex h-11 items-center justify-center rounded-full bg-white/[0.06] text-sm font-semibold text-long shadow-[inset_0_0_0_1px_rgba(255,255,255,0.09)] hover:bg-long hover:text-bg hover:shadow-none md:h-10"
            >
              Long
            </Link>
            <Link
              href={`${href}?side=short`}
              className="btn flex h-11 items-center justify-center rounded-full bg-white/[0.06] text-sm font-semibold text-short shadow-[inset_0_0_0_1px_rgba(255,255,255,0.09)] hover:bg-short hover:text-bg hover:shadow-none md:h-10"
            >
              Short
            </Link>
          </>
        )}
      </div>
    </li>
  );
}

function endedText(r: LadderRow) {
  return r.resolved ? `Resolved ${r.winner ? r.winner.toUpperCase() : ""}`.trim() : "Expired";
}

function Summary({
  label,
  value,
  sub,
  tone,
  href,
  text,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
  tone?: "long" | "accent";
  href?: string;
  /** Words, not a figure: set in the text face. */
  text?: boolean;
}) {
  const body = (
    <>
      <div className="label">{label}</div>
      <div className={`${text ? "text-base sm:text-[19px]" : "num text-[26px] tracking-tight"} mt-2 flex min-h-8 items-center font-medium ${tone === "long" ? "text-long" : tone === "accent" ? "text-accent" : "text-ink"}`}>{value}</div>
      {sub && <div className="mt-1 truncate text-[13px] text-faint">{sub}</div>}
    </>
  );
  return href ? (
    <Link href={href} className="app-card block px-5 py-4">
      {body}
    </Link>
  ) : (
    <div className="app-card px-5 py-4">{body}</div>
  );
}

function Legend({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span className="flex w-4 items-center justify-center" aria-hidden="true">
        {swatch}
      </span>
      {children}
    </span>
  );
}

function Skeleton() {
  return (
    <div className="app-card overflow-hidden" aria-busy="true" aria-label="Loading markets">
      <div className="h-12 border-b border-line" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-6 border-b border-line px-4 py-5 last:border-b-0">
          <span className="h-4 w-28 rounded-xs bg-line" />
          <span className="h-2 flex-1 rounded-xs bg-line" />
          <span className="h-4 w-14 rounded-xs bg-line" />
          <span className="hidden h-8 w-40 rounded-xs bg-line md:block" />
        </div>
      ))}
    </div>
  );
}
