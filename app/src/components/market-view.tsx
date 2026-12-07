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
import { Probability } from "./probability";
import { SolChart } from "./sol-chart";
import { fairProbability } from "@/lib/fair";
import { usePhoenix } from "@/hooks/use-phoenix";
import { PriceChart } from "./price-chart";
import { TradeTicket, type TicketPrefill } from "./trade-ticket";
import { LiveBadge, Notice, Panel, Row } from "./ui";
import { useWallet } from "./wallet-provider";

type SearchParams = Record<string, string | string[] | undefined>;

interface Props {
  params: Promise<{ pm: string }>;
  searchParams: Promise<SearchParams>;
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function parsePrefill(sp: SearchParams): TicketPrefill & { from?: string } {
  const side = first(sp.side);
  const lev = Number(first(sp.leverage));
  const col = first(sp.collateral);
  return {
    side: side === "long" || side === "short" ? side : undefined,
    leverage: Number.isFinite(lev) && lev > 0 ? clampLeverage(lev) : undefined,
    collateral: col && Number(col) > 0 ? col : undefined,
    from: first(sp.from),
  };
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
        <Link href="/markets" className="text-sm text-dim underline">
          ← Back to markets
        </Link>
      </div>
    );
  }
  return <MarketScreen key={pm} pm={pm} pubkey={pubkey} prefill={prefill} />;
}

function MarketScreen({ pm, pubkey, prefill }: { pm: string; pubkey: PublicKey; prefill: TicketPrefill & { from?: string } }) {
  const listed = findListedMarket(pm);
  const keys = useMemo(() => [pubkey], [pubkey]);
  const markets = useMarkets(keys);
  const market = markets.data?.[0] ?? null;
  const now = useNow();
  const status = useLongshotStatus();
  const { connection } = useWallet();
  const state = market && now ? marketState(market, now) : null;

  // Collect a price sample per successful poll (drives the chart).
  const price = market ? marketState(market, Math.floor((markets.updatedAt ?? 0) / 1000) || 1).price : null;
  useEffect(() => {
    if (price !== null && markets.updatedAt) addSample(pm, markets.updatedAt, price);
  }, [pm, price, markets.updatedAt]);
  const samples = usePriceSamples(pm);

  const snapshot = usePolling(() => fetchMarketSnapshot(connection, pubkey), POLL_MS, `perp:${pm}`, Boolean(status?.ready));

  const marketSnapshot = snapshot.data;
  const perp = marketSnapshot?.perp;
  const band = snapshot.data && now ? riskBand(snapshot.data.config.params, snapshot.data.perp, now) : null;
  const listingReason = !status ? "Checking Longshot configuration…" : !status.ready ? status.reason
    : snapshot.loading ? "Checking the Longshot listing…" : snapshot.error ? `Could not load Longshot market: ${snapshot.error}`
    : !perp ? "This pm-AMM market is not listed on Longshot." : null;

  const [liq, setLiq] = useState<{ p: number | null; side: Side }>({ p: null, side: "long" });
  const onLiquidationLevel = useCallback((p: number | null, side: Side) => {
    setLiq((prev) => (prev.p === p && prev.side === side ? prev : { p, side }));
  }, []);
  const [nonce, setNonce] = useState(0);
  const onOpened = useCallback(() => setNonce((n) => n + 1), []);

  const name = market ? decodeName(market.name) : null;
  const title = listed?.label ?? name ?? shortAddr(pm);
  const parsed = listed?.strike ? listed : parseStrike(name ?? title);
  const strike = parsed.direction === "above" ? parsed.strike : null;
  const feed = usePhoenix(strike !== null);
  const expiry = market?.endTs.toNumber();
  const fair = !state?.resolved ? fairProbability(feed.latest, strike, feed.vol, now, expiry) : null;
  const notFound = !markets.loading && markets.data && market === null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Link href="/markets" className="text-xs text-faint hover:text-dim">
          ← Markets
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-faint">
              {name && name !== title && <span className="text-dim">{name}</span>}
              <a
                href={solscanAccountUrl(pm, "devnet")}
                target="_blank"
                rel="noreferrer"
                className="num hover:text-dim"
              >
                {shortAddr(pm, 6)} on Solscan ↗
              </a>
              {!listed && <span className="text-accent">not in the listed set</span>}
            </div>
          </div>
        </div>
      </div>
      <div aria-label="Market statistics" className="flex overflow-x-auto rounded-lg border border-line bg-panel py-3">
        <BigStat label="YES" value={<Probability value={state?.price} />} tone="long" />
        <BigStat label="NO" value={<Probability value={state ? 1 - state.price : null} />} tone="short" />
        {perp && <BigStat label="Mark · TWAP" value={<Probability value={perp.twap} />} />}
        {strike !== null && <BigStat label="Fair value" value={<Probability value={fair} />} />}
        <BigStat label={state?.resolved ? "Resolved" : "Time left"} value={state?.resolved ? state.winner?.toUpperCase() : fmtTimeLeft(state?.secondsLeft)} />
        {perp && marketSnapshot && <>
          <BigStat label="Long OI · mUSDC" value={fmtUsdc(perp.longNotional)} />
          <BigStat label="Short OI · mUSDC" value={fmtUsdc(perp.shortNotional)} />
          <BigStat label="Pool · mUSDC" value={fmtUsdc(marketSnapshot.liquidity)} />
        </>}
      </div>

      {notFound && <Notice tone="short">No pm-AMM market at this address on devnet.</Notice>}
      {prefill.from === "shield" && (
        <Notice>
          Pre-filled by Shield. Check the size and the liquidation level before you open it.
        </Notice>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="lg:col-start-2 lg:row-start-1 lg:sticky lg:top-20 lg:self-start">
          <TradeTicket
            pmMarket={pubkey}
            market={market}
            now={now}
            snapshot={snapshot.data}
            band={band}
            unavailable={listingReason ?? markets.error ?? (notFound ? "No pm-AMM market at this address." : null)}
            prefill={prefill}
            onLiquidationLevel={onLiquidationLevel}
            onOpened={onOpened}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-5 lg:col-start-1 lg:row-start-1">
          <Panel title={strike !== null ? "SOL / USD · Phoenix" : "YES price"} right={<LiveBadge updatedAt={strike !== null ? feed.updatedAt : markets.updatedAt} error={strike !== null ? feed.error : markets.error} />}>
            <div className="p-4">
              {strike !== null ? <SolChart candles={feed.data} strike={strike} expiry={expiry} fair={fair} price={state?.price} error={feed.error} /> : <PriceChart samples={samples} price={state?.price ?? null} liqProb={liq.p} liqTone={liq.side} />}
            </div>
          </Panel>

          <div className="grid gap-5 md:grid-cols-2">
            <Panel title="pm-AMM market">
              <div className="px-4 py-2">
                <Row label="YES / NO price" value={state ? `${state.price.toFixed(4)} / ${(1 - state.price).toFixed(4)}` : "—"} />
                <Row label="Liquidity (L_eff)" value={state ? fmtNum(state.lEff / 1_000_000, 0) : "—"} hint="decays as √(T−t)" />
                <Row label="Swap fee" value="2% on the USDC leg" />
                <Row label="Status" value={state ? (state.resolved ? "resolved" : state.expired ? "expired" : "trading") : "—"} />
              </div>
            </Panel>
            <Panel title="Longshot perp market">
              <div className="px-4 py-2">
                {!status ? (
                  <p className="py-2 text-xs text-faint">Checking…</p>
                ) : !status.ready ? (
                  <p className="py-2 text-xs leading-relaxed text-faint">{status.reason}</p>
                ) : snapshot.loading ? (
                  <p className="py-2 text-xs text-faint">Loading…</p>
                ) : snapshot.error ? (
                  <p className="py-2 text-xs text-short">{snapshot.error}</p>
                ) : !marketSnapshot || !perp ? (
                  <p className="py-2 text-xs text-faint">This pm-AMM market is not listed on Longshot.</p>
                ) : (
                  <>
                    <Row label="Pool borrowed" value={fmtUsdc(marketSnapshot.borrowed)} />
                    <Row label="TWAP (YES)" value={fmtPct(perp.twap, 2)} />
                    <Row label="Long notional" value={fmtUsdc(perp.longNotional)} tone="long" />
                    <Row label="Short notional" value={fmtUsdc(perp.shortNotional)} tone="short" />
                    <Row label="Status" value={perp.status === 1 ? "settled" : "active"} />
                  </>
                )}
              </div>
            </Panel>
          </div>

          <PositionsList perp={perp} market={market} now={now} mm={band?.mm} listingReason={listingReason} nonce={nonce} />
        </div>


      </div>
    </div>
  );
}

function BigStat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "long" | "short" }) {
  return (
    <div className="min-w-max flex-1 border-r border-line px-3 last:border-r-0 lg:px-4">
      <div className="text-[10px] uppercase tracking-wider text-faint">{label}</div>
      <div className={`num text-base font-semibold sm:text-lg ${tone === "long" ? "text-long" : tone === "short" ? "text-short" : "text-ink"}`}>
        {value}
      </div>
    </div>
  );
}
