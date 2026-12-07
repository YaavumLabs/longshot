"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { LISTED_MARKETS } from "@/config/markets";
import { useMarkets, useListings } from "@/hooks/use-markets";
import { useNow } from "@/hooks/use-now";
import {
  LEVERAGE_STEP,
  MAX_LEVERAGE,
  MIN_LEVERAGE,
  clampLeverage,
  collateralForTargetProfit,
  quoteTicket,
  type Side,
} from "@/lib/longshot/math";
import { fmtNum, fmtPct, fmtSignedUsdc, fmtTimeLeft, fmtUsdc } from "@/lib/format";
import { marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";
import { LiveBadge, Notice, Panel, Row } from "./ui";
import { useWallet } from "./wallet-provider";

const CANDIDATES = LISTED_MARKETS.filter((m) => m.strike !== null && m.direction === "above");

export function ShieldView() {
  const [perpSide, setPerpSide] = useState<Side>("long");
  const [sizeStr, setSizeStr] = useState("1000");
  const [liqStr, setLiqStr] = useState("55");
  const [perpLevStr, setPerpLevStr] = useState("5");
  const [hedgeLev, setHedgeLev] = useState(2);

  const keys = useMemo(() => CANDIDATES.map((m) => m.pubkey), []);
  const markets = useMarkets(keys);
  const listings = useListings(keys);
  const now = useNow();
  const { balances } = useWallet();

  const size = Number(sizeStr);
  const liq = Number(liqStr);
  const perpLev = Number(perpLevStr);
  const margin = size > 0 && perpLev > 0 ? size / perpLev : 0;
  const hedgeSide: Side = perpSide === "long" ? "short" : "long";

  const live = useMemo(() => {
    if (!markets.data || !now) return [];
    return CANDIDATES.map((lm, i) => ({ lm, m: markets.data?.[i] ?? null }))
      .filter((x, i) => x.m !== null && (!listings.status?.ready || listings.data?.[i]?.status === 0))
      .map((x) => ({ ...x, s: marketState(x.m!, now) }))
      .filter((x) => !x.s.resolved && !x.s.expired);
  }, [markets.data, listings.status, listings.data, now]);

  const pick = useMemo(() => {
    if (!(liq > 0) || live.length === 0) return null;
    return [...live].sort(
      (a, b) => Math.abs(a.lm.strike! - liq) - Math.abs(b.lm.strike! - liq) || b.s.secondsLeft - a.s.secondsLeft,
    )[0];
  }, [live, liq]);

  const plan = useMemo(() => {
    if (!pick || !now || !(margin > 0)) return null;
    const collateral = collateralForTargetProfit(pick.m!, hedgeSide, hedgeLev, Math.round(margin * 1_000_000), now);
    if (collateral === null) return { collateral: null, quote: null };
    try {
      return { collateral, quote: quoteTicket({ market: pick.m!, side: hedgeSide, collateral, leverage: hedgeLev, now }) };
    } catch {
      return { collateral: null, quote: null };
    }
  }, [pick, now, margin, hedgeSide, hedgeLev]);

  const K = pick ? String(pick.lm.strike) : null;
  const href =
    pick && plan?.collateral
      ? `/market/${pick.lm.pmMarket}?side=${hedgeSide}&collateral=${(plan.collateral / 1_000_000).toFixed(2)}&leverage=${hedgeLev}&from=shield`
      : null;

  return (
    <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
      <Panel title="Your Phoenix perp">
        <div className="space-y-4 p-4">
          <div className="grid grid-cols-2 gap-1 rounded-md border border-line p-1">
            {(["long", "short"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={perpSide === s}
                onClick={() => setPerpSide(s)}
                className={`rounded px-3 py-1.5 text-sm ${
                  perpSide === s
                    ? s === "long"
                      ? "bg-long-deep text-long"
                      : "bg-short-deep text-short"
                    : "text-dim hover:text-ink"
                }`}
              >
                {s === "long" ? "Long SOL-PERP" : "Short SOL-PERP"}
              </button>
            ))}
          </div>
          <Field label="Position size" unit="USD" value={sizeStr} onChange={setSizeStr} />
          <Field label="Perp leverage" unit="x" value={perpLevStr} onChange={setPerpLevStr} />
          <Field label="Liquidation price of SOL" unit="USD" value={liqStr} onChange={setLiqStr} />
          <div className="rounded-md border border-line bg-panel-2 px-3 py-2">
            <Row label="Margin at risk" value={margin > 0 ? `$${fmtNum(margin)}` : "—"} hint="(size ÷ leverage)" />
          </div>
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <label htmlFor="hedge-lev" className="text-xs text-dim">
                Hedge leverage (Longshot)
              </label>
              <span className="num text-sm text-ink">{hedgeLev.toFixed(1)}x</span>
            </div>
            <input
              id="hedge-lev"
              type="range"
              className="lev w-full"
              min={MIN_LEVERAGE}
              max={MAX_LEVERAGE}
              step={LEVERAGE_STEP}
              value={hedgeLev}
              onChange={(e) => setHedgeLev(clampLeverage(Number(e.target.value)))}
            />
            <p className="mt-1 text-[11px] text-faint">Lower leverage = less likely the hedge itself is liquidated first.</p>
          </div>
        </div>
      </Panel>

      <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Suggested hedge" right={<LiveBadge updatedAt={markets.updatedAt} error={markets.error} />}>
          <div className="space-y-4 p-4">
            {listings.status?.ready === false && <Notice tone="dim">{listings.status.reason}</Notice>}
            {CANDIDATES.length === 0 ? (
              <Notice tone="dim">No “SOL &gt; $K” markets are listed yet.</Notice>
            ) : markets.error || listings.error ? (
              <Notice tone="short">{markets.error ?? listings.error}</Notice>
            ) : !markets.data || !listings.status || listings.loading ? (
              <p className="text-sm text-faint">Loading listed markets…</p>
            ) : !pick ? (
              <Notice tone="dim">
                {liq > 0 ? "No eligible live strike is available." : "Enter your liquidation price."}
              </Notice>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-faint">Nearest listed strike to ${fmtNum(liq)}</div>
                    <div className="mt-1 text-lg font-semibold">{pick.lm.label}</div>
                    <div className="num mt-0.5 text-xs text-dim">
                      YES {fmtPct(pick.s.price)} · ends in {fmtTimeLeft(pick.s.secondsLeft)}
                    </div>
                  </div>
                  <span
                    className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
                      hedgeSide === "short" ? "border-short/40 bg-short-deep text-short" : "border-long/40 bg-long-deep text-long"
                    }`}
                  >
                    {hedgeSide === "short" ? "Short" : "Long"} “SOL &gt; ${K}” · {hedgeLev.toFixed(1)}x
                  </span>
                </div>

                <div className="rounded-lg border border-accent/30 bg-accent-deep/30 px-4 py-3 text-sm leading-relaxed text-ink">
                  {perpSide === "long" ? (
                    <>
                      Pays if SOL is below ${K} at the market&apos;s expiry. It does not pay if SOL only touches ${K} and recovers.
                    </>
                  ) : (
                    <>
                      Pays if SOL is above ${K} at the market&apos;s expiry. It does not pay if SOL only touches ${K} and falls back.
                    </>
                  )}
                </div>

                {plan?.quote && plan.collateral !== null ? (
                  <div className="rounded-lg border border-line bg-panel-2 px-3 py-2">
                    <Row label="Collateral (pre-filled)" value={`${fmtUsdc(plan.collateral)} mUSDC`} />
                    <Row label="If it pays at expiry" value={fmtSignedUsdc(plan.quote.profitIfWin)} tone="long" hint="(≈ your margin)" />
                    <Row label="Max loss" value={`${fmtUsdc(plan.quote.maxLoss)} mUSDC`} tone="short" />
                    <Row
                      label="Est. liquidation at 5% maintenance (YES)"
                      value={`${hedgeSide === "short" ? "≥" : "≤"} ${fmtPct(plan.quote.liqProb)}`}
                      hint={`(now ${fmtPct(plan.quote.yesPrice)})`}
                    />
                    <Row label="pm-AMM fees in + out" value={`≈ ${fmtUsdc(plan.quote.totalFeesEstimate)}`} tone="accent" />
                  </div>
                ) : (
                  <Notice tone="dim">
                    This market cannot pay your full margin: its liquidity is too thin (or its price too close to certain) for
                    a hedge this size. Try a smaller position, a higher hedge leverage, or another strike.
                  </Notice>
                )}

                {plan?.collateral && balances && plan.collateral > balances.usdc * 1_000_000 && (
                  <Notice tone="short">That is more mUSDC than your wallet holds ({fmtNum(balances.usdc)}).</Notice>
                )}

                {href ? (
                  <Link
                    href={href}
                    className="block w-full rounded-md bg-accent px-4 py-3 text-center text-sm font-semibold text-bg hover:brightness-110"
                  >
                    Open in the trade ticket →
                  </Link>
                ) : null}
                <p className="text-[11px] leading-snug text-faint">
                  Shield is a preset, not a separate product: it opens a normal Longshot position. Strike {K} is the closest
                  listed one to your liquidation price (${fmtNum(liq)}); the hedge settles on the pm-AMM outcome at expiry,
                  which can be before or after your perp would be liquidated.
                </p>
              </>
            )}
          </div>
        </Panel>

        <Panel title="Listed “SOL > $K” strikes">
          <ul className="divide-y divide-line">
            {CANDIDATES.map((lm, i) => {
              const m = markets.data?.[i] ?? null;
              const s = m && now ? marketState(m, now) : null;
              const chosen = pick?.lm.pmMarket === lm.pmMarket;
              return (
                <li key={lm.pmMarket} className={`flex items-center justify-between gap-3 px-4 py-2 text-sm ${chosen ? "bg-panel-2" : ""}`}>
                  <span className={`truncate ${chosen ? "text-ink" : "text-dim"}`}>
                    {chosen && <span className="mr-1.5 text-accent">●</span>}
                    {lm.label}
                  </span>
                  <span className="num shrink-0 text-xs text-faint">
                    {listings.data?.[i] === null ? "Unlisted on Longshot" : s ? (s.resolved || s.expired ? "closed" : `YES ${fmtPct(s.price)} · ${fmtTimeLeft(s.secondsLeft)}`) : "—"}
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function Field({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = `f-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs text-dim">
        {label}
      </label>
      <div className="flex items-center rounded-md border border-line-strong bg-bg focus-within:border-dim">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="num w-full bg-transparent px-3 py-2 text-ink outline-none"
        />
        <span className="pr-3 text-xs text-faint">{unit}</span>
      </div>
    </div>
  );
}
