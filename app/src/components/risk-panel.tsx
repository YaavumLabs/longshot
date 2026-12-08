"use client";
import type { MarketAccount } from "@pm-amm/sdk";
import type { MarketSnapshot } from "@/lib/longshot/client";
import { sizeLimits, taperSchedule } from "@/lib/longshot/math";
import { fmtPct, fmtUsdc, fmtUtcDateTime } from "@/lib/format";
import { marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";
import { Panel, Row } from "./ui";

interface Props {
  market: MarketAccount | null;
  now: number | null;
  snapshot: MarketSnapshot | null;
}

/**
 * What the program checks before and after a trade, read from its accounts: the mark it liquidates
 * at, how much open interest each side may hold, and how leverage steps down toward the end.
 */
export function RiskPanel({ market, now, snapshot }: Props) {
  if (!market || !now || !snapshot) return null;
  const state = marketState(market, now);
  if (state.resolved || state.expired || snapshot.perp.status !== 0) return null;

  const { perp } = snapshot;
  const params = snapshot.config.params;
  const limits = sizeLimits(state, params, 0);
  const markAge = Math.max(0, now - perp.lastUpdateTs);

  const life = Math.max(1, perp.endTs - perp.startTs);
  const elapsed = Math.min(1, Math.max(0, (now - perp.startTs) / life));
  const schedule = taperSchedule(params, perp);
  const current = schedule.find((s) => now >= s.from && now < s.to) ?? schedule[schedule.length - 1];
  const closeOnly = schedule.find((s) => s.maxLeverage === 0);

  return (
    <Panel title="Risk engine" right={<span className="text-[13px] text-faint">Read from the program&apos;s accounts</span>}>
      <div className="grid gap-x-10 gap-y-5 px-5 py-4 md:grid-cols-2">
        <div>
          <h3 className="label mb-1">Mark price</h3>
          <Row label="pm-AMM spot (YES)" value={fmtPct(state.price, 2)} />
          <Row label="On-chain TWAP (YES)" value={fmtPct(perp.twap, 2)} hint={`(${markAge}s old)`} />
          <p className="pt-1.5 text-[13px] leading-snug text-faint">
            The program computes the TWAP from the pm-AMM&apos;s reserves. Liquidations use it, never the spot. No oracle and no keeper sets
            the price.
          </p>
        </div>

        <div>
          <h3 className="label mb-1">Open interest against the cap</h3>
          <CapBar side="long" used={perp.longNotional} cap={limits.sideCap} />
          <CapBar side="short" used={perp.shortNotional} cap={limits.sideCap} />
          <p className="pt-1.5 text-[13px] leading-snug text-faint">
            Each side can hold {fmtPct(params.oiCapBps / 10_000, 0)} of the pm-AMM pool value, now{" "}
            <span className="num text-dim">{fmtUsdc(limits.depth)}</span> mUSDC. That value shrinks as √(T − t), so the cap tightens toward the end.
            One position: up to <span className="num text-dim">{fmtUsdc(limits.positionCap)}</span>.
          </p>
        </div>
      </div>

      <div className="border-t border-white/[0.07] px-5 py-4">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h3 className="label">Leverage over the market&apos;s life</h3>
          <span className="num text-[13px] text-dim">{current.maxLeverage ? `Up to ${current.maxLeverage}x now` : "Close-only now"}</span>
        </div>
        <div className="relative" aria-hidden="true">
          <div className="flex h-7 gap-0.5 overflow-hidden rounded-md">
            {schedule.map((s) => (
              <div
                key={s.from}
                style={{ width: `${((s.to - s.from) / life) * 100}%` }}
                className={`num flex items-center justify-center text-[12px] ${
                  s.maxLeverage === 0 ? "hatch bg-white/[0.04] text-faint" : s === current ? "bg-white/[0.16] text-ink" : "bg-white/[0.07] text-dim"
                }`}
              >
                {s.maxLeverage ? `${s.maxLeverage}x` : ""}
              </div>
            ))}
          </div>
          <span className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-accent" style={{ left: `calc(${elapsed * 100}% - 1px)` }} />
        </div>
        <div className="num mt-1.5 flex justify-between text-[13px] text-faint">
          <span>{fmtUtcDateTime(perp.startTs)}</span>
          <span>{fmtUtcDateTime(perp.endTs)}</span>
        </div>
        {closeOnly && (
          <p className="pt-2 text-[13px] leading-snug text-faint">
            The hatched part is close-only, from <span className="num text-dim">{fmtUtcDateTime(closeOnly.from)}</span>.
            {closeOnly.repay ? " There the keeper repays every loan from its position, so no loan is left when the market resolves." : ""}
          </p>
        )}
      </div>
    </Panel>
  );
}

function CapBar({ side, used, cap }: { side: "long" | "short"; used: number; cap: number }) {
  const share = cap > 0 ? Math.min(1, used / cap) : 0;
  return (
    <div className="py-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] text-dim">{side === "long" ? "Long" : "Short"}</span>
        <span className="num text-sm text-ink">
          {fmtUsdc(used)} <span className="text-faint">of {fmtUsdc(cap)}</span>
        </span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden="true">
        <div className={`h-full rounded-full transition-[width] duration-500 ${side === "long" ? "bg-long" : "bg-short"}`} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}
