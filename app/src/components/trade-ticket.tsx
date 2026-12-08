"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { PublicKey } from "@solana/web3.js";
import NumberFlow from "@number-flow/react";
import { solscanTxUrl, type MarketAccount } from "@pm-amm/sdk";
import { useWallet } from "./wallet-provider";
import { Arrow, Notice, Row, Segmented } from "./ui";
import type { MarketSnapshot } from "@/lib/longshot/client";
import { openPosition } from "@/lib/longshot/client";
import {
  LEVERAGE_STEP,
  MAINTENANCE_MARGIN,
  MAX_LEVERAGE,
  MIN_LEVERAGE,
  PM_AMM_FEE_RATE,
  clampLeverage,
  quoteTicket,
  riskBand,
  sidePrice,
  type Side,
  type TicketQuote,
} from "@/lib/longshot/math";
import { errorMessage, fmtPct, fmtPrice, fmtSignedUsdc, fmtTimeLeft, fmtUsdc, toRawUsdc } from "@/lib/format";
import { marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";
import { SOL_PER_TRADE } from "@/lib/gas";

export interface TicketPrefill {
  side?: Side;
  /** Human mUSDC. */
  collateral?: string;
  leverage?: number;
}

interface Props {
  pmMarket: PublicKey;
  market: MarketAccount | null;
  now: number | null;
  snapshot: MarketSnapshot | null;
  band: ReturnType<typeof riskBand> | null;
  /** Fair value as a YES probability, if known. */
  fair?: number | null;
  unavailable: string | null;
  prefill?: TicketPrefill;
  /** Liquidation level of the current quote (for the chart). Pass a stable setter. */
  onLiquidationLevel?: (liqProb: number | null, side: Side) => void;
  onOpened?: () => void;
}

const QUICK = ["10", "25", "50", "100"];
const LEV_MARKS = [2, 3, 4, 5];

export function TradeTicket({ pmMarket, market, now, snapshot, band, fair, unavailable, prefill, onLiquidationLevel, onOpened }: Props) {
  const wallet = useWallet();
  const [side, setSide] = useState<Side>(prefill?.side ?? "long");
  const [collateralStr, setCollateralStr] = useState(prefill?.collateral ?? "25");
  const [leverage, setLeverage] = useState(clampLeverage(prefill?.leverage ?? 3));
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string; sig?: string } | null>(null);

  const collateralRaw = toRawUsdc(collateralStr);
  const state = market && now ? marketState(market, now) : null;
  const closed = state ? state.resolved || state.expired : false;

  const mm = band?.mm ?? MAINTENANCE_MARGIN;
  const quote = useMemo((): { q: TicketQuote | null; err: string | null } => {
    if (!market || !now || collateralRaw <= 0) return { q: null, err: null };
    try {
      return { q: quoteTicket({ market, side, collateral: collateralRaw, leverage, now, mm }), err: null };
    } catch (e) {
      return { q: null, err: errorMessage(e) };
    }
  }, [market, now, side, collateralRaw, leverage, mm]);
  const q = quote.q;

  const liqProb = q && q.liqProb > 0 && q.liqProb < 1 ? Math.round(q.liqProb * 10_000) / 10_000 : null;
  useEffect(() => {
    onLiquidationLevel?.(liqProb, side);
  }, [onLiquidationLevel, liqProb, side]);

  const balance = wallet.balances?.usdc ?? null;
  const blocker: string | null = (() => {
    if (unavailable) return unavailable;
    if (!snapshot || !band || !now) return "Loading market risk settings…";
    if (snapshot.config.paused) return "Longshot is paused.";
    if (snapshot.perp.status === 1 || closed) return "This market is closed.";
    if (!band.maxLeverage) return "This market is close-only.";
    if (leverage > band.maxLeverage) return `Maximum leverage is ${band.maxLeverage}x near expiry.`;
    if (wallet.status === "error") return wallet.error ?? "Wallet unavailable.";
    if (wallet.status !== "ready" || !wallet.provider) return "Wallet is getting ready…";
    if (!market) return "Loading market…";
    if (balance === null) return wallet.error ?? "Loading wallet balance…";
    if (!wallet.balances?.sol && balance === 0) {
      return wallet.fund?.funded === false && wallet.fund.status === 429
        ? `The pm-AMM test faucet has hit its limit, so this wallet has no funds yet.${
            wallet.fund.retryAfterSecs ? ` Try again in ${fmtTimeLeft(wallet.fund.retryAfterSecs)}.` : ""
          }`
        : "This wallet has no test funds yet. Open the wallet menu and choose Get test funds.";
    }
    if ((wallet.balances?.sol ?? 0) < SOL_PER_TRADE) {
      if (wallet.gasPending) return "Getting devnet SOL for transaction fees…";
      if (wallet.gas?.funded === false) return `This wallet needs devnet SOL for fees. ${wallet.gas.reason}`;
      return "This wallet needs devnet SOL for fees. Open the wallet menu and choose Get SOL for fees.";
    }
    if (collateralRaw <= 0) return "Enter collateral.";
    if (collateralRaw > balance * 1_000_000) return "Not enough mUSDC in your wallet.";
    if (quote.err) return quote.err;
    if (!q || !state) return "Waiting for a trade quote.";
    const params = snapshot.config.params;
    if (collateralRaw < Number(params.minCollateral.toString())) return "Collateral is below the market minimum.";
    if (q.debt > snapshot.liquidity) return "The lending pool has insufficient mUSDC.";
    const z = (state.y - state.x) / state.lEff;
    const depth = Math.floor((state.lEff * Math.exp((-z * z) / 2)) / Math.sqrt(2 * Math.PI));
    const sideCap = Math.floor((depth * params.oiCapBps) / 10_000);
    const oi = side === "long" ? snapshot.perp.longNotional : snapshot.perp.shortNotional;
    if (oi + q.notional > sideCap) return "This trade exceeds the market’s open interest limit.";
    if (q.notional > Math.floor((sideCap * params.positionCapBps) / 10_000)) return "Reduce collateral to meet the position size limit.";
    if (!q.tokens || q.liqSidePrice > sidePrice(snapshot.perp.twap, side)) return "The position would open below maintenance at the TWAP. Lower the leverage.";
    return null;
  })();

  // The program only opens against a mark younger than max_staleness_secs. When the keeper is behind,
  // the ticket runs the permissionless update_twap itself, in the same transaction.
  const markAge = snapshot && now ? now - snapshot.perp.lastUpdateTs : null;
  const markStale = markAge !== null && snapshot ? markAge > snapshot.config.params.maxStalenessSecs : false;

  async function submit() {
    if (!q || !wallet.provider || blocker) return;
    setSubmitting(true);
    setResult(null);
    const provider = wallet.provider;
    const open = (refreshTwap: boolean) =>
      openPosition({
        provider,
        pmMarket,
        market: market ?? undefined,
        side,
        collateral: q.collateral,
        leverageBps: q.leverageBps,
        minTokensOut: q.minTokensOut,
        refreshTwap,
      });
    try {
      // Refresh once the mark is old enough for update_twap to accept (twice its minimum interval, to
      // leave room for clock drift). If this clock and the chain's disagree, try the other way once.
      const minGap = snapshot?.config.params.twapMinIntervalSecs ?? 15;
      const refresh = markAge !== null && markAge >= minGap * 2;
      const r = await open(refresh).catch((e) => {
        const msg = errorMessage(e);
        if (refresh && /TwapTooSoon|updated too recently/i.test(msg)) return open(false);
        if (!refresh && /StaleFeed|feed is stale/i.test(msg)) return open(true);
        throw e;
      });
      setResult({ ok: true, msg: `Opened ${side} ${q.leverage}x`, sig: r.signature });
      wallet.refresh();
      onOpened?.();
    } catch (e) {
      setResult({ ok: false, msg: errorMessage(e) });
    } finally {
      setSubmitting(false);
    }
  }

  const long = side === "long";
  const token = long ? "YES" : "NO";
  const maxLev = band?.maxLeverage ?? MAX_LEVERAGE;
  const fill = ((leverage - MIN_LEVERAGE) / (MAX_LEVERAGE - MIN_LEVERAGE)) * 100;

  return (
    <section aria-labelledby="ticket-h" className="app-card">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3">
        <h2 id="ticket-h" className="text-[15px] font-semibold">
          Open a position
        </h2>
        <span className="text-[13px] text-faint">{band ? (band.maxLeverage ? `Up to ${band.maxLeverage}x now` : "Close-only") : `2–${MAX_LEVERAGE}x`}</span>
      </div>

      <div className="space-y-6 p-5">
        <Segmented
          label="Side"
          size="lg"
          value={side}
          onChange={setSide}
          options={[
            { value: "long", label: <>Long <span className="text-[13px] font-normal opacity-70">buys YES</span></>, tone: "long" },
            { value: "short", label: <>Short <span className="text-[13px] font-normal opacity-70">buys NO</span></>, tone: "short" },
          ]}
        />

        {/* Collateral */}
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <label htmlFor="collateral" className="label">
              Collateral
            </label>
            <button
              type="button"
              className="num text-[13px] text-faint transition-colors hover:text-ink"
              onClick={() => balance !== null && setCollateralStr(String(Math.floor(balance * 100) / 100))}
            >
              Available {balance !== null ? fmtUsdc(balance * 1_000_000) : "—"}
            </button>
          </div>
          <div className="app-field">
            <input
              id="collateral"
              inputMode="decimal"
              type="number"
              min="0"
              step="any"
              value={collateralStr}
              onChange={(e) => setCollateralStr(e.target.value)}
              className="num w-full bg-transparent px-4 text-[26px] font-medium tracking-tight text-ink outline-none"
              placeholder="0.00"
            />
            <span className="app-pill mr-3 text-dim">mUSDC</span>
          </div>
          <div className="mt-2.5 grid grid-cols-4 gap-2">
            {QUICK.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={collateralStr === v}
                onClick={() => setCollateralStr(v)}
                className="app-chip num"
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {/* Leverage */}
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <label htmlFor="leverage" className="label">
              Leverage
            </label>
            <span className={`num text-[26px] leading-none font-medium tracking-tight ${long ? "text-long" : "text-short"}`}>
              <NumberFlow value={leverage} format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} suffix="x" />
            </span>
          </div>
          <input
            id="leverage"
            type="range"
            className="ls-range mt-2"
            min={MIN_LEVERAGE}
            max={MAX_LEVERAGE}
            step={LEVERAGE_STEP}
            value={leverage}
            onChange={(e) => setLeverage(clampLeverage(Number(e.target.value)))}
            style={{ "--tone": `var(--color-${side})`, "--fill": `${fill}%` } as CSSProperties}
          />
          <div className="num mt-4 grid grid-cols-4 gap-2">
            {LEV_MARKS.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={l === leverage}
                disabled={l > maxLev}
                onClick={() => setLeverage(l)}
                className="app-chip"
              >
                {l}x
              </button>
            ))}
          </div>
        </div>

        <LiquidationTrack price={state?.price ?? null} liq={liqProb} fair={fair ?? null} side={side} />

        <div>
          <button
            type="button"
            disabled={Boolean(blocker) || submitting}
            onClick={submit}
            className={`app-cta text-bg ${long ? "bg-long" : "bg-short"}`}
          >
            {submitting ? (
              "Opening…"
            ) : (
              <>
                {long ? "Long" : "Short"} {q ? `${q.leverage}x · ${fmtUsdc(q.collateral)} mUSDC` : ""}
                <Arrow />
              </>
            )}
          </button>
          {blocker && !submitting && <p className="mt-2 text-center text-[13px] leading-snug text-faint">{blocker}</p>}
          {!blocker && !submitting && markStale && (
            <p className="mt-2 text-center text-[13px] leading-snug text-faint">The mark is out of date. This trade refreshes it first.</p>
          )}
        </div>

        {result && (
          <Notice tone={result.ok ? "dim" : "short"}>
            {result.msg}
            {result.sig && (
              <>
                {" · "}
                <a className="link" href={solscanTxUrl(result.sig, "devnet")} target="_blank" rel="noreferrer">
                  View transaction
                </a>
              </>
            )}
          </Notice>
        )}

        {/* Payoff vs 1x */}
        {q && (
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-[16px] bg-white/[0.06] px-4 py-3">
              <div className="label">{q.leverage}x if {token} wins</div>
              <div className="num mt-1 text-lg font-medium text-long">{fmtSignedUsdc(q.profitIfWin)}</div>
              <div className="num text-[13px] text-faint">Liquidated at YES {fmtPct(q.liqProb)}</div>
            </div>
            <div className="rounded-[16px] bg-white/[0.03] px-4 py-3">
              <div className="label">1x, buying {token}</div>
              <div className="num mt-1 text-lg font-medium text-dim">{fmtSignedUsdc(q.oneX.profitIfWin)}</div>
              <div className="text-[13px] text-faint">Never liquidated</div>
            </div>
          </div>
        )}

        {/* Quote */}
        <div className="border-t border-white/[0.07] pt-3">
          {q ? (
            <>
              <Row label="Position size" value={`${fmtUsdc(q.notional)} mUSDC`} hint={`(${fmtUsdc(q.debt)} borrowed)`} />
              <Row label={`${token} tokens`} value={fmtUsdc(q.tokens)} hint="(held by the program)" />
              <Row
                label="Entry price"
                value={
                  <>
                    {fmtPrice(q.entryPrice)} <span className="text-faint">vs {fmtPrice(q.sideSpot)}</span>
                  </>
                }
                hint={`(${token})`}
              />
              <Row
                label="pm-AMM fees"
                tooltip="2% on the USDC leg of the swap, paid on the full leveraged size when you open and again when you close."
                value={`≈ −${fmtUsdc(q.entryFee + q.exitFeeEstimate)}`}
                hint={`(${fmtPct(q.totalFeesEstimate / Math.max(q.collateral, 1))} of collateral)`}
                tone="accent"
              />
              <Row label="Max loss" value={`${fmtUsdc(q.maxLoss)} mUSDC`} hint="(your collateral)" tone="short" />
              <Row
                label="Maintenance margin"
                tooltip="Minimum share of position value that must remain as equity to avoid liquidation. It rises as expiry nears."
                value={fmtPct(mm)}
              />
            </>
          ) : (
            <p className="py-3 text-center text-[13px] text-faint">{quote.err ? quote.err : market ? "Enter collateral to get a quote." : "Loading market…"}</p>
          )}
        </div>

        {q && q.totalFeesEstimate > q.collateral * 0.1 && (
          <Notice>
            At {q.leverage}x the round-trip pm-AMM fee is about {fmtPct(q.totalFeesEstimate / q.collateral)} of your collateral. The odds have to move
            your way by more than that before you are in profit.
          </Notice>
        )}
        <p className="text-[13px] text-faint">Slippage tolerance 1% on the pm-AMM swap. Fee rate {PM_AMM_FEE_RATE * 100}% per side.</p>
      </div>
    </section>
  );
}

/** YES probability axis with the price now, the liquidation level and the zone that liquidates. */
function LiquidationTrack({ price, liq, fair, side }: { price: number | null; liq: number | null; fair: number | null; side: Side }) {
  const long = side === "long";
  const pos = (x: number) => `${Math.min(100, Math.max(0, x * 100))}%`;
  const distance = price !== null && liq !== null ? Math.abs(price - liq) * 100 : null;
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="label">Liquidation buffer</span>
        <span className="num text-[13px] text-dim">
          {distance !== null ? `${distance.toFixed(1)} pts of YES` : "—"}
        </span>
      </div>
      <div className="relative h-7" aria-hidden="true">
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-white/[0.08]" />
        {liq !== null && (
          <div
            className="hatch absolute top-1/2 h-2 -translate-y-1/2 text-short transition-all duration-300"
            style={long ? { left: 0, width: pos(liq) } : { left: pos(liq), right: 0 }}
          />
        )}
        {price !== null && liq !== null && (
          <div
            className={`absolute top-1/2 h-2 -translate-y-1/2 transition-all duration-300 ${long ? "bg-long" : "bg-short"}`}
            style={{ left: pos(Math.min(price, liq)), width: `${Math.abs(price - liq) * 100}%` }}
          />
        )}
        {fair !== null && <span className="absolute top-0.5 bottom-0.5 w-0.5 rounded-full bg-accent" style={{ left: `calc(${pos(fair)} - 1px)` }} />}
        {liq !== null && (
          <span className="absolute top-0 bottom-0 w-0.5 bg-short transition-all duration-300" style={{ left: `calc(${pos(liq)} - 1px)` }} />
        )}
        {price !== null && (
          <span
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-ink transition-all duration-300"
            style={{ left: pos(price) }}
          />
        )}
      </div>
      <div className="num mt-1 flex justify-between text-[13px] text-faint">
        <span>0%</span>
        <span className="text-dim">
          {liq !== null ? (
            <>
              Liquidated if YES {long ? "falls to" : "rises to"} <span className="text-short">{fmtPct(liq)}</span>
            </>
          ) : (
            "YES probability"
          )}
        </span>
        <span>100%</span>
      </div>
    </div>
  );
}
