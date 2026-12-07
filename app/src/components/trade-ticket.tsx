"use client";
import { useEffect, useMemo, useState } from "react";
import type { PublicKey } from "@solana/web3.js";
import { solscanTxUrl, type MarketAccount } from "@pm-amm/sdk";
import { useWallet } from "./wallet-provider";
import { Notice, Row } from "./ui";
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
import { errorMessage, fmtPct, fmtPrice, fmtSignedPct, fmtSignedUsdc, fmtUsdc, toRawUsdc } from "@/lib/format";
import { marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";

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
  unavailable: string | null;
  prefill?: TicketPrefill;
  /** Liquidation level of the current quote (for the chart). Pass a stable setter. */
  onLiquidationLevel?: (liqProb: number | null, side: Side) => void;
  onOpened?: () => void;
}

const QUICK = ["10", "25", "50", "100"];

export function TradeTicket({ pmMarket, market, now, snapshot, band, unavailable, prefill, onLiquidationLevel, onOpened }: Props) {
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
    if (now - snapshot.perp.lastUpdateTs > snapshot.config.params.maxStalenessSecs) return "Waiting for a fresh Longshot TWAP.";
    if (wallet.status === "error") return wallet.error ?? "Wallet unavailable.";
    if (wallet.status !== "ready" || !wallet.provider) return "Wallet is getting ready…";
    if (!market) return "Loading market…";
    if (balance === null) return wallet.error ?? "Loading wallet balance…";
    if (!wallet.balances?.sol) return "Your burner needs devnet SOL for transaction fees.";
    if (collateralRaw <= 0) return "Enter collateral.";
    if (collateralRaw > balance * 1_000_000) return "Not enough mUSDC in your wallet.";
    if (quote.err) return quote.err;
    if (!q || !state) return "Waiting for a trade quote.";
    const params = snapshot.config.params;
    if (collateralRaw < Number(params.minCollateral.toString())) return "Collateral is below the market minimum.";
    if (q.debt > snapshot.liquidity) return "The lending pool has insufficient mUSDC.";
    const z = (state.y - state.x) / state.lEff;
    const depth = Math.floor(state.lEff * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI));
    const sideCap = Math.floor(depth * params.oiCapBps / 10_000);
    const oi = side === "long" ? snapshot.perp.longNotional : snapshot.perp.shortNotional;
    if (oi + q.notional > sideCap) return "This trade exceeds the market’s open interest limit.";
    if (q.notional > Math.floor(sideCap * params.positionCapBps / 10_000)) return "Reduce collateral to meet the position size limit.";
    if (!q.tokens || q.liqSidePrice > sidePrice(snapshot.perp.twap, side)) return "The position would open below maintenance at the TWAP. Lower the leverage.";
    return null;
  })();

  async function submit() {
    if (!q || !wallet.provider || blocker) return;
    setSubmitting(true);
    setResult(null);
    try {
      const r = await openPosition({
        provider: wallet.provider,
        pmMarket,
        market: market ?? undefined,
        side,
        collateral: q.collateral,
        leverageBps: q.leverageBps,
        minTokensOut: q.minTokensOut,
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

  const tone = side === "long" ? "long" : "short";
  const token = side === "long" ? "YES" : "NO";
  const levTicks = [];
  for (let l = MIN_LEVERAGE; l <= MAX_LEVERAGE + 1e-9; l += 1) levTicks.push(l);

  return (
    <section className="rounded-xl border border-line bg-panel">
      <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Order ticket</h2>
      <div className="grid grid-cols-2 gap-1 border-b border-line p-1.5">
        <SideButton active={side === "long"} tone="long" onClick={() => setSide("long")}>
          Long <span className="text-[11px] opacity-70">· buys YES</span>
        </SideButton>
        <SideButton active={side === "short"} tone="short" onClick={() => setSide("short")}>
          Short <span className="text-[11px] opacity-70">· buys NO</span>
        </SideButton>
      </div>

      <div className="space-y-4 p-4">
        {/* Collateral */}
        <div>
          <div className="mb-1.5 flex items-baseline justify-between">
            <label htmlFor="collateral" className="text-xs text-dim">
              Collateral
            </label>
            <button
              type="button"
              className="num text-[11px] text-faint hover:text-dim"
              onClick={() => balance !== null && setCollateralStr(String(Math.floor(balance * 100) / 100))}
            >
              Available {balance !== null ? fmtUsdc(balance * 1_000_000) : "—"} mUSDC
            </button>
          </div>
          <div className="flex items-center rounded-md border border-line-strong bg-bg focus-within:border-dim">
            <input
              id="collateral"
              inputMode="decimal"
              type="number"
              min="0"
              step="any"
              value={collateralStr}
              onChange={(e) => setCollateralStr(e.target.value)}
              className="num w-full bg-transparent px-3 py-2.5 text-lg text-ink outline-none"
              placeholder="0.00"
            />
            <span className="pr-3 text-xs text-faint">mUSDC</span>
          </div>
          <div className="mt-2 flex gap-1.5">
            {QUICK.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setCollateralStr(v)}
                className={`num flex-1 rounded border px-2 py-1 text-xs ${
                  collateralStr === v ? "border-dim text-ink" : "border-line text-dim hover:border-line-strong"
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {/* Leverage */}
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <label htmlFor="leverage" className="text-xs text-dim">
              Leverage
            </label>
            <span className={`num text-lg font-semibold ${side === "long" ? "text-long" : "text-short"}`}>
              {leverage.toFixed(1)}x
            </span>
          </div>
          <input
            id="leverage"
            type="range"
            className="lev w-full"
            min={MIN_LEVERAGE}
            max={MAX_LEVERAGE}
            step={LEVERAGE_STEP}
            value={leverage}
            onChange={(e) => setLeverage(clampLeverage(Number(e.target.value)))}
            style={{
              background: `linear-gradient(to right, var(--color-${tone}) ${((leverage - MIN_LEVERAGE) / (MAX_LEVERAGE - MIN_LEVERAGE)) * 100}%, var(--color-line-strong) 0)`,
            }}
          />
          <div className="num mt-2 flex gap-1.5 text-xs">
            {levTicks.map((l) => (
              <button key={l} type="button" aria-pressed={l === leverage} onClick={() => setLeverage(l)}
                className={`flex-1 rounded border py-1.5 ${leverage === l ? "border-dim bg-panel-2 text-ink" : "border-line text-dim hover:border-dim"}`}>{l}x</button>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={Boolean(blocker) || submitting}
          onClick={submit}
          className={`w-full rounded-md px-4 py-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
            side === "long"
                ? "bg-long text-bg hover:brightness-110"
                : "bg-short text-bg hover:brightness-110"
          }`}
        >
          {submitting
            ? "Opening…"
            : q
              ? `${side === "long" ? "Long" : "Short"} ${q.leverage}x · ${fmtUsdc(q.collateral)} mUSDC`
              : side === "long"
                ? "Long"
                : "Short"}
        </button>
        {blocker && !submitting && <p className="-mt-2 text-center text-[11px] leading-snug text-faint">{blocker}</p>}

        {result && (
          <Notice tone={result.ok ? "dim" : "short"}>
            {result.msg}
            {result.sig && (
              <>
                {" · "}
                <a className="underline" href={solscanTxUrl(result.sig, "devnet")} target="_blank" rel="noreferrer">
                  view tx ↗
                </a>
              </>
            )}
          </Notice>
        )}

        {/* Quote */}
        <div className="rounded-lg border border-line bg-panel-2 px-3 py-2">
          {q ? (
            <>
              <Row label="Position size" value={`${fmtUsdc(q.notional)} mUSDC`} hint={`(${fmtUsdc(q.debt)} borrowed)`} />
              <Row label={`${token} tokens`} value={fmtUsdc(q.tokens)} hint="(held by the program)" />
              <Row
                label="Entry price"
                value={
                  <>
                    {fmtPrice(q.entryPrice)} <span className="text-faint">vs spot {fmtPrice(q.sideSpot)}</span>
                  </>
                }
                hint={`(${token})`}
              />
              <Row
                label="Liquidation at" tooltip="Liquidation becomes possible when equity at the on-chain TWAP falls below maintenance."
                tone={tone}
                value={
                  q.liqProb > 0 && q.liqProb < 1 ? (
                    <>
                      YES {side === "long" ? "≤" : "≥"} {fmtPct(q.liqProb)}
                      <span className="text-faint"> ({fmtSignedPct(side === "long" ? -q.liqDistance : q.liqDistance)} pts)</span>
                    </>
                  ) : (
                    "n/a"
                  )
                }
              />
              <div className="my-1.5 border-t border-line" />
              <Row label="pm-AMM fee in" tooltip="The pool charges its swap fee on the full leveraged entry size." value={`−${fmtUsdc(q.entryFee)}`} hint={`(${PM_AMM_FEE_RATE * 100}% of size)`} tone="accent" />
              <Row label="pm-AMM fee out" tooltip="Estimated closing fee at the quoted price. The actual fee depends on the exit fill." value={`≈ −${fmtUsdc(q.exitFeeEstimate)}`} hint={`(${PM_AMM_FEE_RATE * 100}% on close)`} tone="accent" />
              <Row
                label="Fees vs collateral" tooltip="Estimated entry and exit fees as a share of your posted collateral."
                value={fmtPct(q.totalFeesEstimate / Math.max(q.collateral, 1))}
                tone="accent"
              />
              <div className="my-1.5 border-t border-line" />
              <Row label="Max loss" value={`${fmtUsdc(q.maxLoss)} mUSDC`} hint="(your collateral)" tone="short" />
              <Row label={`If ${token} wins at expiry`} value={fmtSignedUsdc(q.profitIfWin)} tone="long" />
            </>
          ) : (
            <p className="py-3 text-center text-xs text-faint">
              {quote.err ? quote.err : market ? "Enter collateral to get a quote." : "Loading market…"}
            </p>
          )}
        </div>

        {q && (
          <p className="text-xs leading-relaxed text-dim">
            <span className="text-faint">1x comparison:</span> buying {token} directly with {fmtUsdc(q.collateral)} mUSDC gets{" "}
            <span className="num text-ink">{fmtUsdc(q.oneX.tokens)}</span> {token} (
            <span className="num text-long">{fmtSignedUsdc(q.oneX.profitIfWin)}</span> if {token} wins), never liquidated.
            At {q.leverage}x: <span className="num text-long">{fmtSignedUsdc(q.profitIfWin)}</span> if {token} wins, liquidated if YES{" "}
            {side === "long" ? "falls to" : "rises to"} <span className="num text-ink">{fmtPct(q.liqProb)}</span> first.
          </p>
        )}

        {q && q.totalFeesEstimate > q.collateral * 0.1 && (
          <Notice>
            At {q.leverage}x the round-trip pm-AMM fee is about {fmtPct(q.totalFeesEstimate / q.collateral)} of your collateral. The
            price has to move in your favour by more than that before you are in profit.
          </Notice>
        )}

        <Row label={band ? "Maintenance margin" : "Estimated maintenance margin"} tooltip="Minimum share of position value that must remain as equity to avoid liquidation." value={fmtPct(mm)} />
        <p className="text-[11px] leading-snug text-faint">
          Slippage tolerance 1% on the pm-AMM swap.
        </p>
      </div>
    </section>
  );
}

function SideButton({
  active,
  tone,
  onClick,
  children,
}: {
  active: boolean;
  tone: "long" | "short";
  onClick: () => void;
  children: React.ReactNode;
}) {
  const on = tone === "long" ? "bg-long-deep text-long border-long/40" : "bg-short-deep text-short border-short/40";
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
        active ? on : "border-transparent text-dim hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
