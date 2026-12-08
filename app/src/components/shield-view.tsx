"use client";
import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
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
import { Arrow, LiveBadge, Notice, Panel, Row, Segmented } from "./ui";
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
    <div className="grid gap-6 lg:grid-cols-[404px_minmax(0,1fr)]">
      <Panel title="Your Phoenix perp">
        <div className="space-y-5 p-5">
          <Segmented
            label="Perp side"
            value={perpSide}
            onChange={setPerpSide}
            options={[
              { value: "long", label: "Long SOL-PERP", tone: "long" },
              { value: "short", label: "Short SOL-PERP", tone: "short" },
            ]}
          />
          <Field label="Position size" unit="USD" value={sizeStr} onChange={setSizeStr} />
          <Field label="Perp leverage" unit="x" value={perpLevStr} onChange={setPerpLevStr} />
          <Field label="Liquidation price of SOL" unit="USD" value={liqStr} onChange={setLiqStr} />
          <div className="border-y border-line py-1">
            <Row label="Margin at risk" value={margin > 0 ? `$${fmtNum(margin)}` : "—"} hint="(size ÷ leverage)" />
          </div>
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <label htmlFor="hedge-lev" className="label">
                Hedge leverage (Longshot)
              </label>
              <span className={`num text-[24px] leading-none font-medium tracking-tight ${hedgeSide === "long" ? "text-long" : "text-short"}`}>{hedgeLev.toFixed(1)}x</span>
            </div>
            <input
              id="hedge-lev"
              type="range"
              className="ls-range mt-2"
              min={MIN_LEVERAGE}
              max={MAX_LEVERAGE}
              step={LEVERAGE_STEP}
              value={hedgeLev}
              onChange={(e) => setHedgeLev(clampLeverage(Number(e.target.value)))}
              style={
                {
                  "--tone": `var(--color-${hedgeSide})`,
                  "--fill": `${((hedgeLev - MIN_LEVERAGE) / (MAX_LEVERAGE - MIN_LEVERAGE)) * 100}%`,
                } as CSSProperties
              }
            />
            <p className="mt-4 text-[13px] text-faint">Lower leverage makes it less likely the hedge is liquidated before it pays.</p>
          </div>
        </div>
      </Panel>

      <div className="flex min-w-0 flex-col gap-6">
        <Panel title="Suggested hedge" right={<LiveBadge updatedAt={markets.updatedAt} error={markets.error} />}>
          <div className="space-y-5 p-5">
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
                    <div className="label">Nearest listed strike to ${fmtNum(liq)}</div>
                    <div className="mt-1 text-lg font-semibold">{pick.lm.label}</div>
                    <div className="num mt-1 text-[13px] text-dim">
                      YES {fmtPct(pick.s.price)} · ends in {fmtTimeLeft(pick.s.secondsLeft)}
                    </div>
                  </div>
                  <span
                    className={`inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold text-bg ${
                      hedgeSide === "short" ? "bg-short" : "bg-long"
                    }`}
                  >
                    {hedgeSide === "short" ? "Short" : "Long"} “SOL &gt; ${K}” · {hedgeLev.toFixed(1)}x
                  </span>
                </div>

                <div className="relative overflow-hidden rounded-md border border-line bg-panel-2 py-3 pr-4 pl-5 text-[15px] leading-relaxed text-ink">
                  <span className="absolute inset-y-0 left-0 w-0.5 bg-accent" aria-hidden="true" />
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
                  <div className="border-y border-line py-1">
                    <Row label="Collateral (pre-filled)" value={`${fmtUsdc(plan.collateral)} mUSDC`} />
                    <Row label="If it pays at expiry, up to" value={fmtSignedUsdc(plan.quote.profitIfWin)} tone="long" hint="(≈ your margin)" />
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
                    className="app-cta bg-accent text-bg"
                  >
                    Open the hedge in the ticket <Arrow />
                  </Link>
                ) : null}
                <p className="text-[13px] leading-relaxed text-faint">
                  Shield is a preset, not a separate product: it opens a normal Longshot position. Strike {K} is the closest
                  listed one to your liquidation price (${fmtNum(liq)}); the hedge settles on the pm-AMM outcome at expiry,
                  which can be before or after your perp would be liquidated.
                </p>
              </>
            )}
          </div>
        </Panel>

        <Panel title="Listed “SOL > $K” strikes">
          <ul className="divide-y divide-white/[0.06]">
            {CANDIDATES.map((lm, i) => {
              const m = markets.data?.[i] ?? null;
              const s = m && now ? marketState(m, now) : null;
              return { lm, i, s, closed: !!s && (s.resolved || s.expired) };
            })
              // Open strikes first; ended ones sink to the bottom.
              .sort((a, b) => Number(a.closed) - Number(b.closed))
              .map(({ lm, i, s }) => {
              const chosen = pick?.lm.pmMarket === lm.pmMarket;
              return (
                <li key={lm.pmMarket} className={`relative flex min-h-12 flex-col justify-center gap-0.5 px-5 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3 ${chosen ? "bg-white/[0.05]" : ""}`}>
                  <span className={`sm:truncate ${chosen ? "text-ink" : "text-dim"}`}>
                    {chosen && <span className="absolute inset-y-0 left-0 w-0.5 bg-accent" aria-hidden="true" />}
                    {lm.label}
                  </span>
                  <span className="num shrink-0 text-[13px] text-faint">
                    {listings.data?.[i] === null ? "Not listed on Longshot" : s ? (s.resolved || s.expired ? "Closed" : `YES ${fmtPct(s.price)} · ${fmtTimeLeft(s.secondsLeft)}`) : "—"}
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
      <label htmlFor={id} className="label mb-2 block">
        {label}
      </label>
      <div className="app-field h-14">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="num w-full bg-transparent px-4 text-xl font-medium text-ink outline-none"
        />
        <span className="app-pill mr-3 text-dim">{unit}</span>
      </div>
    </div>
  );
}
