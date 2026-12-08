"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { decodeName, solscanAccountUrl } from "@pm-amm/sdk";
import { POLL_MS } from "@/config/env";
import { findListedMarket, parseStrike } from "@/config/markets";
import { useLongshotStatus } from "@/hooks/use-longshot-status";
import { useMarkets } from "@/hooks/use-markets";
import { useNow } from "@/hooks/use-now";
import { usePolling } from "@/hooks/use-polling";
import { fetchMarketSnapshot } from "@/lib/longshot/client";
import { clampLeverage, riskBand, type Side } from "@/lib/longshot/math";
import { fmtNum, fmtPct, fmtTimeLeft, fmtUsdc, shortAddr } from "@/lib/format";
import { marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";
import { addSample, usePriceSamples } from "@/lib/price-samples";
import { PositionsList } from "./positions-list";
import { RiskPanel } from "./risk-panel";
import { Probability } from "./probability";
import { SolChart } from "./sol-chart";
import { fairProbability } from "@/lib/fair";
import { usePhoenix } from "@/hooks/use-phoenix";
import { PriceChart } from "./price-chart";
import { TradeTicket, type TicketPrefill } from "./trade-ticket";
import { GapChip, LiveBadge, Notice, Panel, Row, Segmented, Stat, Tick } from "./ui";
import { useWallet } from "./wallet-provider";

type SearchParams = Record<string, string | string[] | undefined>;

interface Props {
  params: Promise<{ pm: string }>;
  searchParams: Promise<SearchParams>;
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function parsePrefill(sp: SearchParams): TicketPrefill & { from?: string; payoff?: "cards" | "slider" } {
  const side = first(sp.side);
  const lev = Number(first(sp.leverage));
  const col = first(sp.collateral);
  return {
    side: side === "long" || side === "short" ? side : undefined,
    leverage: Number.isFinite(lev) && lev > 0 ? clampLeverage(lev) : undefined,
    collateral: col && Number(col) > 0 ? col : undefined,
    from: first(sp.from),
    payoff: first(sp.payoff) === "slider" ? "slider" : "cards",
  };
}

function fmtExpiry(ts: number) {
  const d = new Date(ts * 1000);
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${date}, ${time} UTC`;
}

export function MarketView({ params, searchParams }: Props) {
  const { pm } = use(params);
  const sp = use(searchParams);
  const pubkey = useMemo(() => {
    try {
      return new PublicKey(pm);
    } catch {
      return null;
    }
  }, [pm]);
  const prefill = useMemo(() => parsePrefill(sp), [sp]);

  if (!pubkey) {
    return (
      <div className="space-y-4">
        <Notice tone="short">“{pm}” is not a valid market address.</Notice>
        <Link href="/markets" className="link text-sm text-dim">
          Back to markets
        </Link>
      </div>
    );
  }
  return <MarketScreen key={pm} pm={pm} pubkey={pubkey} prefill={prefill} />;
}

function MarketScreen({ pm, pubkey, prefill }: { pm: string; pubkey: PublicKey; prefill: TicketPrefill & { from?: string; payoff?: "cards" | "slider" } }) {
  const listed = findListedMarket(pm);
  const keys = useMemo(() => [pubkey], [pubkey]);
  const markets = useMarkets(keys);
  const market = markets.data?.[0] ?? null;
  const now = useNow();
  const status = useLongshotStatus();
  const { connection } = useWallet();
  const state = market && now ? marketState(market, now) : null;

  // Collect a price sample per successful poll (drives the odds chart).
  const price = market ? marketState(market, Math.floor((markets.updatedAt ?? 0) / 1000) || 1).price : null;
  useEffect(() => {
    if (price !== null && markets.updatedAt) addSample(pm, markets.updatedAt, price);
  }, [pm, price, markets.updatedAt]);
  const samples = usePriceSamples(pm);

  const snapshot = usePolling(() => fetchMarketSnapshot(connection, pubkey), POLL_MS, `perp:${pm}`, Boolean(status?.ready));

  // After a trade, or when a quote turns out to be stale, re-read the market and the listing at once.
  const { refresh: refreshMarket } = markets;
  const { refresh: refreshSnapshot } = snapshot;
  const onRefresh = useCallback(() => {
    refreshMarket();
    refreshSnapshot();
  }, [refreshMarket, refreshSnapshot]);

  const marketSnapshot = snapshot.data;
  const perp = marketSnapshot?.perp;
  const band = snapshot.data && now ? riskBand(snapshot.data.config.params, snapshot.data.perp, now) : null;
  const listingReason = !status
    ? "Checking Longshot configuration…"
    : !status.ready
      ? status.reason
      : snapshot.loading
        ? "Checking the Longshot listing…"
        : snapshot.error
          ? `Could not load Longshot market: ${snapshot.error}`
          : !perp
            ? "This pm-AMM market is not listed on Longshot."
            : null;

  const [liq, setLiq] = useState<{ p: number | null; side: Side }>({ p: null, side: "long" });
  const onLiquidationLevel = useCallback((p: number | null, side: Side) => {
    setLiq((prev) => (prev.p === p && prev.side === side ? prev : { p, side }));
  }, []);
  const [nonce, setNonce] = useState(0);
  const onOpened = useCallback(() => setNonce((n) => n + 1), []);

  const name = market ? decodeName(market.name) : null;
  const label = listed?.label ?? name ?? shortAddr(pm);
  const question = label.split(" · ")[0];
  const parsed = listed?.strike ? listed : parseStrike(name ?? label);
  const strike = parsed.direction === "above" ? parsed.strike : null;
  const feed = usePhoenix(strike !== null);
  const expiry = market?.endTs.toNumber();
  const fair = !state?.resolved ? fairProbability(feed.latest, strike, feed.vol, now, expiry) : null;
  const notFound = !markets.loading && markets.data && market === null;
  const [tab, setTab] = useState<"sol" | "odds">(strike !== null ? "sol" : "odds");
  const showSol = tab === "sol" && strike !== null;

  return (
    <div className="flex flex-col gap-6">
      <div className="enter flex flex-col gap-3">
        <nav aria-label="Breadcrumb" className="text-[13px] text-faint">
          <Link href="/markets" className="link hover:text-dim">
            Markets
          </Link>
          <span className="mx-2" aria-hidden="true">
            /
          </span>
          <span className="text-dim">{question}</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <h1 className="ls-display text-[30px] leading-[1.08] sm:text-[40px]">
            {question}
            {expiry && <span className="text-dim"> at {fmtExpiry(expiry)}</span>}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <Chip tone={state?.resolved ? "dim" : state?.expired ? "accent" : "long"}>
              {state ? (state.resolved ? `Resolved ${state.winner?.toUpperCase() ?? ""}` : state.expired ? "Expired" : "Trading") : "Loading"}
            </Chip>
            <Chip tone={perp ? "accent" : "dim"}>
              {perp
                ? "Listed on Longshot"
                : status?.ready === false
                  ? "Longshot not deployed"
                  : !status || snapshot.loading
                    ? "Checking listing…"
                    : snapshot.error
                      ? "Listing unavailable"
                      : "Not listed"}
            </Chip>
            <a href={solscanAccountUrl(pm, "devnet")} target="_blank" rel="noreferrer" className="num link text-faint hover:text-dim">
              {shortAddr(pm, 6)} on Solscan
            </a>
          </div>
        </div>
      </div>

      <div aria-label="Market statistics" className="app-card enter-2 flex overflow-x-auto px-5 py-4 [scrollbar-width:none]">
        <div className="flex divide-x divide-white/[0.08]">
          <Stat label="YES" tone="long" value={<Tick value={state?.price}><Probability value={state?.price} /></Tick>} />
          <Stat label="NO" tone="short" value={<Probability value={state ? 1 - state.price : null} />} />
          {strike !== null && <Stat label="Fair value" tone="accent" value={<Probability value={fair} />} />}
          {strike !== null && <Stat label="Gap" value={<GapChip price={state?.price} fair={fair} />} />}
          {perp && <Stat label="Mark (TWAP)" value={<Probability value={perp.twap} />} />}
          <Stat
            label={state?.resolved ? "Resolved" : "Closes in"}
            value={state?.resolved ? (state.winner?.toUpperCase() ?? "—") : fmtTimeLeft(state?.secondsLeft)}
          />
          {perp && marketSnapshot && (
            <>
              <Stat label="Long open interest" value={fmtUsdc(perp.longNotional)} sub="mUSDC" />
              <Stat label="Short open interest" value={fmtUsdc(perp.shortNotional)} sub="mUSDC" />
              <Stat label="Lending pool" value={fmtUsdc(marketSnapshot.liquidity)} sub="mUSDC" />
            </>
          )}
        </div>
      </div>

      {notFound && <Notice tone="short">No pm-AMM market at this address on devnet.</Notice>}
      {prefill.from === "shield" && <Notice>Pre-filled by Shield. Check the size and the liquidation level before you open it.</Notice>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_404px]">
        <div className="enter-3 lg:sticky lg:top-[calc(var(--nav)+24px)] lg:col-start-2 lg:row-start-1 lg:self-start">
          <TradeTicket
            pmMarket={pubkey}
            market={market}
            now={now}
            snapshot={snapshot.data}
            band={band}
            fair={fair}
            unavailable={listingReason ?? markets.error ?? (notFound ? "No pm-AMM market at this address." : null)}
            prefill={prefill}
            payoff={prefill.payoff}
            onLiquidationLevel={onLiquidationLevel}
            onOpened={onOpened}
            onRefresh={onRefresh}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-1">
          <Panel
            title={
              strike !== null ? (
                <Segmented
                  label="Chart"
                  size="sm"
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: "sol", label: "SOL price" },
                    { value: "odds", label: "YES odds" },
                  ]}
                />
              ) : (
                <h2 className="text-sm font-medium">YES odds</h2>
              )
            }
            right={<LiveBadge updatedAt={showSol ? feed.updatedAt : markets.updatedAt} error={showSol ? feed.error : markets.error} />}
          >
            <div className="p-5">
              {showSol ? (
                <SolChart candles={feed.data} strike={strike!} expiry={expiry} error={feed.error} />
              ) : (
                <PriceChart samples={samples} price={state?.price ?? null} fair={fair} liqProb={liq.p} liqTone={liq.side} />
              )}
            </div>
            {strike !== null && (
              <div className="border-t border-white/[0.07] px-5 py-3.5 text-[13px] leading-relaxed text-dim">
                Resolves YES if the Phoenix SOL mark, the close of the last 1-minute candle that opened before the end time, is above ${strike}.
              </div>
            )}
          </Panel>

          <PositionsList perp={perp} market={market} now={now} mm={band?.mm} repayFrom={band?.repayFrom} listingReason={listingReason} nonce={nonce} onRefresh={onRefresh} />

          <RiskPanel market={market} now={now} snapshot={snapshot.data ?? null} />

          <Panel title="Market details">
            <div className="grid gap-x-10 px-5 py-4 md:grid-cols-2">
              <div>
                <h3 className="label mb-1">pm-AMM</h3>
                <Row label="YES / NO price" value={state ? `${state.price.toFixed(4)} / ${(1 - state.price).toFixed(4)}` : "—"} />
                <Row label="Liquidity (L_eff)" value={state ? fmtNum(state.lEff / 1_000_000, 0) : "—"} hint="decays as √(T−t)" />
                <Row label="Swap fee" value="2% on the USDC leg" />
                <Row label="Status" value={state ? (state.resolved ? "Resolved" : state.expired ? "Expired" : "Trading") : "—"} />
              </div>
              <div className="mt-4 border-t border-line pt-3 md:mt-0 md:border-t-0 md:pt-0">
                <h3 className="label mb-1">Longshot</h3>
                {!status ? (
                  <p className="py-1.5 text-[13px] text-faint">Checking…</p>
                ) : !status.ready ? (
                  <p className="py-1.5 text-[13px] leading-relaxed text-faint">{status.reason}</p>
                ) : snapshot.loading ? (
                  <p className="py-1.5 text-[13px] text-faint">Loading…</p>
                ) : snapshot.error ? (
                  <p className="py-1.5 text-[13px] text-short">{snapshot.error}</p>
                ) : !marketSnapshot || !perp ? (
                  <p className="py-1.5 text-[13px] text-faint">This pm-AMM market is not listed on Longshot.</p>
                ) : (
                  <>
                    <Row label="Pool borrowed" value={fmtUsdc(marketSnapshot.borrowed)} />
                    <Row label="TWAP (YES)" value={fmtPct(perp.twap, 2)} />
                    <Row label="Max leverage now" value={band?.maxLeverage ? `${band.maxLeverage}x` : "Close-only"} />
                    <Row label="Maintenance margin" value={band ? (band.repaying ? "Loans are repaid now" : fmtPct(band.mm)) : "—"} />
                    {band?.repayFrom != null && !band.repaying && <Row label="Loans repaid from" value={fmtExpiry(band.repayFrom)} />}
                    <Row label="Status" value={perp.status === 1 ? "Settled" : "Active"} />
                  </>
                )}
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Chip({ children, tone }: { children: React.ReactNode; tone: "long" | "accent" | "dim" }) {
  const cls = tone === "long" ? "text-long" : tone === "accent" ? "text-accent" : "text-dim";
  return <span className={`app-pill ${cls}`}>{children}</span>;
}
