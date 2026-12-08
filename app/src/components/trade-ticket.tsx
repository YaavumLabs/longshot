"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { PublicKey } from "@solana/web3.js";
import NumberFlow from "@number-flow/react";
import { solscanTxUrl, type MarketAccount } from "@pm-amm/sdk";
import { useWallet } from "./wallet-provider";
import { Arrow, Notice, Row, Segmented } from "./ui";
import { WalletSetup } from "./wallet-setup";
import type { MarketSnapshot } from "@/lib/longshot/client";
import { openPosition } from "@/lib/longshot/client";
import {
  LEVERAGE_STEP,
  MAINTENANCE_MARGIN,
  MAX_LEVERAGE,
  MIN_LEVERAGE,
  PM_AMM_FEE_RATE,
  clampLeverage,
  favourableOdds,
  maxCollateralAt,
  maxLeverageForSize,
  pnlAtOdds,
  quoteTicket,
  riskBand,
  sidePrice,
  sizeLimits,
  type Side,
  type TicketQuote,
} from "@/lib/longshot/math";
import { RAW, errorMessage, fmtPct, fmtPrice, fmtSignedUsdc, fmtTimeLeft, fmtUsdc, fmtUtcDateTime, isSlippage, rawError, toRawUsdc } from "@/lib/format";
import { fetchMarkets, marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";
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
  /** Ask the page to re-read the market now (the price moved, or a trade just landed). */
  onRefresh?: () => void;
}

const QUICK = ["10", "25", "50", "100"];
/** Collateral steps offered when a market is too small for the usual presets. */
const SIZE_LADDER = [1, 2, 5, 10, 25, 50, 100];
const LEV_MARKS = [2, 3, 4, 5];
const DEFAULT_COLLATERAL = 25;
const DEFAULT_LEVERAGE = 3;

/** What the last successful open bought, for the confirmation under the button. */
interface Opened {
  side: Side;
  leverage: number;
  /** Raw 6-dp amounts. */
  collateral: number;
  tokens: number;
  /** Liquidation level as a YES probability. */
  liqProb: number;
}

/** The live quote is worse than the one on screen by more than the slippage tolerance. */
class PriceMoved extends Error {}

/** Raw mUSDC as a human amount, rounded down to cents. */
const floorCents = (raw: number) => Math.floor(raw / 10_000) / 100;

/** The usual starting collateral, or the largest step that fits a small market. */
function startingCollateral(maxCollateral: number | null): string {
  if (maxCollateral === null || maxCollateral >= DEFAULT_COLLATERAL) return String(DEFAULT_COLLATERAL);
  return String(SIZE_LADDER.filter((v) => v <= maxCollateral).pop() ?? DEFAULT_COLLATERAL);
}

export function TradeTicket({ pmMarket, market, now, snapshot, band, fair, unavailable, prefill, onLiquidationLevel, onOpened, onRefresh }: Props) {
  const wallet = useWallet();
  const [side, setSide] = useState<Side>(prefill?.side ?? "long");
  // null = not chosen yet. The ticket then starts from a size and leverage this market can take.
  const [collateralInput, setCollateralInput] = useState<string | null>(prefill?.collateral ?? null);
  const [leverageInput, setLeverageInput] = useState<number | null>(prefill?.leverage ? clampLeverage(prefill.leverage) : null);
  // The YES odds the "if YES moves to" slider stands at; until it is moved, ten points in the position's favour.
  const [whatIfInput, setWhatIfInput] = useState<{ side: Side; odds: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string; sig?: string; opened?: Opened } | null>(null);
  // On a phone the button sits far down the ticket. While it is still below the screen, a copy of it
  // stays above the bottom bar. Once the reader has scrolled to it or past it, the copy goes away,
  // so it never covers the positions and the chart further down.
  const ctaRef = useRef<HTMLButtonElement>(null);
  const [ctaBelow, setCtaBelow] = useState(false);
  useEffect(() => {
    const el = ctaRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setCtaBelow(!entry.isIntersecting && entry.boundingClientRect.top > 0), { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const state = market && now ? marketState(market, now) : null;
  const closed = state ? state.resolved || state.expired : false;
  const balance = wallet.balances?.usdc ?? null;

  // Open interest is capped to the pm-AMM pool's depth, so a thinly seeded market takes only small
  // positions. Work out what fits before choosing the starting size and leverage.
  const minCollateral = snapshot ? Number(snapshot.config.params.minCollateral.toString()) : 0;
  const limits =
    snapshot && state && !closed
      ? sizeLimits(state, snapshot.config.params, side === "long" ? snapshot.perp.longNotional : snapshot.perp.shortNotional)
      : null;
  /** Highest leverage at which the minimum collateral still fits this market. */
  const sizeMaxLev = limits ? maxLeverageForSize(limits.maxNotional, minCollateral) : MAX_LEVERAGE;
  const maxLev = Math.min(band?.maxLeverage ?? MAX_LEVERAGE, sizeMaxLev);
  const leverage = leverageInput ?? clampLeverage(Math.min(DEFAULT_LEVERAGE, maxLev));
  /** Largest collateral this market takes at the chosen leverage, in mUSDC. */
  const maxCollateral = limits && snapshot ? floorCents(maxCollateralAt(limits.maxNotional, leverage, snapshot.liquidity)) : null;
  const fits = maxCollateral !== null && maxCollateral * RAW >= minCollateral;
  const small = maxCollateral !== null && maxCollateral < 100;
  const presets = small ? SIZE_LADDER.filter((v) => v * RAW >= minCollateral && v <= maxCollateral).slice(-3).map(String) : QUICK;
  const maxChip = small && fits ? String(balance ? Math.min(maxCollateral, Math.floor(balance * 100) / 100) : maxCollateral) : null;
  const collateralStr = collateralInput ?? startingCollateral(maxCollateral);
  const collateralRaw = toRawUsdc(collateralStr);

  const mm = band?.mm ?? MAINTENANCE_MARGIN;
  // Not memoized: `now` ticks every second, so the quote is recomputed on nearly every render anyway.
  const quote = ((): { q: TicketQuote | null; err: string | null } => {
    if (!market || !now || collateralRaw <= 0) return { q: null, err: null };
    try {
      return { q: quoteTicket({ market, side, collateral: collateralRaw, leverage, now, mm }), err: null };
    } catch (e) {
      return { q: null, err: errorMessage(e) };
    }
  })();
  const q = quote.q;

  const liqProb = q && q.liqProb > 0 && q.liqProb < 1 ? Math.round(q.liqProb * 10_000) / 10_000 : null;
  useEffect(() => {
    onLiquidationLevel?.(liqProb, side);
  }, [onLiquidationLevel, liqProb, side]);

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
      if (wallet.gasPending) return "Getting test mUSDC and SOL from the team wallet…";
      if (wallet.gas?.funded === false) return `This wallet has no test funds yet. ${wallet.gas.reason}`;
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
    if (collateralRaw < minCollateral) return `The minimum collateral is ${fmtUsdc(minCollateral)} mUSDC.`;
    if (limits) {
      if (sizeMaxLev < MIN_LEVERAGE) return `This market has no room for a new ${side} position right now.`;
      if (leverage > sizeMaxLev) {
        return `This market is small. At ${leverage}x its largest position is below the ${fmtUsdc(minCollateral)} mUSDC minimum collateral. Use ${sizeMaxLev}x or lower.`;
      }
    }
    if (q.debt > snapshot.liquidity) return "The lending pool has insufficient mUSDC.";
    if (limits && q.notional > limits.maxNotional) {
      return `This market takes up to ${fmtUsdc((maxCollateral ?? 0) * RAW)} mUSDC of collateral at ${leverage}x. Lower the collateral or the leverage.`;
    }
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
    // The page reads the market every 15 s, and one trade can move a small market by more than the
    // slippage tolerance. Quote again from the market as it is now. If the price has moved past what
    // this ticket showed, stop and show the new numbers instead of sending a trade that would fail.
    const open = async (refreshTwap: boolean) => {
      const [fresh] = await fetchMarkets(wallet.readClient, [pmMarket]).catch(() => [null]);
      const live = fresh ?? market;
      const liveQuote = live
        ? quoteTicket({ market: live, side, collateral: q.collateral, leverage: q.leverage, now: Math.floor(Date.now() / 1000), mm })
        : q;
      if (liveQuote.tokens < q.minTokensOut) throw new PriceMoved();
      return openPosition({
        provider,
        pmMarket,
        market: live ?? undefined,
        side,
        collateral: q.collateral,
        leverageBps: q.leverageBps,
        minTokensOut: liveQuote.minTokensOut,
        refreshTwap,
      });
    };
    try {
      // Refresh once the mark is old enough for update_twap to accept (twice its minimum interval, to
      // leave room for clock drift). If this clock and the chain's disagree, try the other way once.
      const minGap = snapshot?.config.params.twapMinIntervalSecs ?? 15;
      const refresh = markAge !== null && markAge >= minGap * 2;
      const r = await open(refresh).catch((e) => {
        const msg = rawError(e);
        if (refresh && /TwapTooSoon|updated too recently/i.test(msg)) return open(false);
        if (!refresh && /StaleFeed|feed is stale/i.test(msg)) return open(true);
        throw e;
      });
      setResult({
        ok: true,
        msg: `Opened ${side} ${q.leverage}x`,
        sig: r.signature,
        opened: { side, leverage: q.leverage, collateral: q.collateral, tokens: q.tokens, liqProb: q.liqProb },
      });
      wallet.refresh();
      onOpened?.();
      onRefresh?.();
    } catch (e) {
      const moved = e instanceof PriceMoved || isSlippage(e);
      if (moved) onRefresh?.();
      setResult({
        ok: false,
        msg: e instanceof PriceMoved ? "The price moved since this quote. Check the new numbers and try again." : errorMessage(e),
      });
    } finally {
      setSubmitting(false);
    }
  }

  const long = side === "long";
  const token = long ? "YES" : "NO";
  // The copy is not rendered on the server or on the first client render (ctaBelow starts false), so this lookup is safe here.
  const overlays = typeof document !== "undefined" ? document.getElementById("app-overlays") : null;
  const whatIf = q ? (whatIfInput?.side === side ? whatIfInput.odds : favourableOdds(q.yesPrice, side)) : null;
  const move = q && whatIf !== null ? pnlAtOdds(q, whatIf) : null;
  const ifWins = q ? (
    <p className="num text-[13px] leading-snug text-faint">
      If {token} wins: {band?.repayFrom != null ? "up to " : ""}
      <span className="text-dim">{fmtSignedUsdc(q.profitIfWin)}</span> at {q.leverage}x, <span className="text-dim">{fmtSignedUsdc(q.oneX.profitIfWin)}</span> at 1x.
    </p>
  ) : null;
  const fill = ((leverage - MIN_LEVERAGE) / (MAX_LEVERAGE - MIN_LEVERAGE)) * 100;

  return (
    <section aria-labelledby="ticket-h" className="app-card">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3">
        <h2 id="ticket-h" className="text-[15px] font-semibold">
          Open a position
        </h2>
        <span className="text-[13px] text-faint">
          {band ? (band.maxLeverage ? (maxLev >= MIN_LEVERAGE ? `Up to ${maxLev}x now` : "At its size limit") : "Close-only") : `2–${MAX_LEVERAGE}x`}
        </span>
      </div>

      <div className="space-y-6 p-5">
        <WalletSetup />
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
              onClick={() => balance !== null && setCollateralInput(String(Math.min(Math.floor(balance * 100) / 100, maxCollateral ?? Infinity)))}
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
              onChange={(e) => setCollateralInput(e.target.value)}
              className="num w-full bg-transparent px-4 text-[26px] font-medium tracking-tight text-ink outline-none"
              placeholder="0.00"
            />
            <span className="app-pill mr-3 text-dim">mUSDC</span>
          </div>
          <div className="mt-2.5 grid grid-cols-4 gap-2">
            {presets.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={collateralStr === v}
                onClick={() => setCollateralInput(v)}
                className="app-chip num"
              >
                {v}
              </button>
            ))}
            {maxChip && (
              <button type="button" aria-pressed={collateralStr === maxChip} onClick={() => setCollateralInput(maxChip)} className="app-chip">
                Max
              </button>
            )}
          </div>
          {small && fits && limits && (
            <p className="mt-2.5 text-[13px] leading-snug text-faint">
              Small market: positions up to <span className="num text-dim">{fmtUsdc(limits.maxNotional)}</span> mUSDC, so up to{" "}
              <span className="num text-dim">{fmtUsdc(maxCollateral * RAW)}</span> collateral at {leverage}x.
            </p>
          )}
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
            onChange={(e) => setLeverageInput(clampLeverage(Number(e.target.value)))}
            style={{ "--tone": `var(--color-${side})`, "--fill": `${fill}%` } as CSSProperties}
          />
          <div className="num mt-4 grid grid-cols-4 gap-2">
            {LEV_MARKS.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={l === leverage}
                disabled={l > maxLev}
                onClick={() => setLeverageInput(l)}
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
            ref={ctaRef}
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

        {result?.ok && result.opened ? (
          <div className="rounded-[16px] bg-white/[0.06] px-4 py-4" role="status">
            <div className="flex items-center gap-2.5">
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true" className={result.opened.side === "long" ? "text-long" : "text-short"}>
                <path d="M3.5 9.5 7.5 13.5 14.5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="text-[15px] font-semibold text-ink">Position opened</span>
            </div>
            <p className="num mt-2 text-[13px] leading-snug text-dim">
              {result.opened.side === "long" ? "Long" : "Short"} {result.opened.leverage}x with {fmtUsdc(result.opened.collateral)} mUSDC: about{" "}
              {fmtUsdc(result.opened.tokens)} {result.opened.side === "long" ? "YES" : "NO"} tokens, held by the program.
            </p>
            <p className="num mt-1 text-[13px] leading-snug text-faint">
              Liquidated if YES {result.opened.side === "long" ? "falls to" : "rises to"} {fmtPct(result.opened.liqProb)}.
              {band?.repayFrom != null && !band.repaying ? ` Its loan is repaid from ${fmtUtcDateTime(band.repayFrom)}.` : ""}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href="#positions" className="app-chip inline-flex items-center px-4">
                See your position
              </a>
              {result.sig && (
                <a href={solscanTxUrl(result.sig, "devnet")} target="_blank" rel="noreferrer" className="app-chip inline-flex items-center px-4">
                  View transaction
                </a>
              )}
            </div>
          </div>
        ) : result ? (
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
        ) : null}

        {/* What the leverage does when the odds move, next to the same collateral at 1x */}
        {q && move && whatIf !== null && (
          <div className="space-y-2.5">
            <div>
              <div className="mb-2 flex items-baseline justify-between">
                <label htmlFor="what-if" className="label">
                  If YES moves to
                </label>
                <span className="num text-[26px] leading-none font-medium tracking-tight text-ink">{fmtPct(whatIf, 0)}</span>
              </div>
              <input
                id="what-if"
                type="range"
                className="ls-range mt-2"
                min={1}
                max={99}
                step={1}
                value={Math.round(whatIf * 100)}
                onChange={(e) => setWhatIfInput({ side, odds: Number(e.target.value) / 100 })}
                style={{ "--tone": "var(--color-ink)", "--fill": `${whatIf * 100}%` } as CSSProperties}
              />
              <div className="num mt-2 flex justify-between text-[13px] text-faint">
                <span>1%</span>
                <span>YES is at {fmtPct(q.yesPrice, 0)} now</span>
                <span>99%</span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[16px] bg-white/[0.06] px-4 py-3">
                <div className="label">{q.leverage}x</div>
                <div className={`num mt-1 text-lg font-medium ${move.leveraged >= 0 ? "text-long" : "text-short"}`}>
                  {move.liquidated ? fmtSignedUsdc(move.leveraged) : `≈ ${fmtSignedUsdc(move.leveraged)}`}
                </div>
                <div className={`num text-[13px] ${move.liquidated ? "text-short" : "text-faint"}`}>
                  {band?.repaying ? "Close-only now" : `Liquidated at YES ${fmtPct(q.liqProb)}`}
                </div>
              </div>
              <div className="rounded-[16px] bg-white/[0.03] px-4 py-3">
                <div className="label">1x, buying {token}</div>
                <div className="num mt-1 text-lg font-medium text-dim">≈ {fmtSignedUsdc(move.oneX)}</div>
                <div className="text-[13px] text-faint">Never liquidated</div>
              </div>
            </div>
            {ifWins}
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
                value={band?.repaying ? "Loans are repaid now" : fmtPct(mm)}
              />
              {band?.repayFrom != null && !band.repaying && (
                <Row
                  label="Loan repaid from"
                  tooltip={`From this time the keeper sells part of the position to repay its loan, at the price then. What is left stays yours and pays 1 mUSDC per token if ${token} wins.`}
                  value={fmtUtcDateTime(band.repayFrom)}
                />
              )}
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

      {/* Rendered outside the card: the card's backdrop filter would pin a fixed child to the card, not the screen. */}
      {ctaBelow && q && !closed && overlays && createPortal(
        <div className="fixed inset-x-3 bottom-[76px] z-30 md:bottom-4 lg:hidden">
          <button
            type="button"
            disabled={Boolean(blocker) || submitting}
            onClick={submit}
            className={`app-cta text-bg shadow-2xl shadow-black/60 ${long ? "bg-long" : "bg-short"}`}
          >
            {submitting ? (
              "Opening…"
            ) : (
              <>
                {long ? "Long" : "Short"} {q.leverage}x · {fmtUsdc(q.collateral)} mUSDC
                <Arrow />
              </>
            )}
          </button>
        </div>,
        overlays,
      )}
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
