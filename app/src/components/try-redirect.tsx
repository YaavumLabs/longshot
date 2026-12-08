"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { MarketAccount } from "@pm-amm/sdk";
import { LISTED_MARKETS } from "@/config/markets";
import { useListings, useMarkets } from "@/hooks/use-markets";
import { useNow } from "@/hooks/use-now";
import type { PerpMarket } from "@/lib/longshot/client";
import { marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";
import { Arrow } from "./ui";

const keys = LISTED_MARKETS.map((m) => m.pubkey);
/** 3x is allowed while more than a quarter of a market's life is left. Keep a margin over that line. */
const LIFE_LEFT_FOR_3X = 0.3;
/** New positions stop in the last tenth of a market's life. Keep a margin over that line too. */
const LIFE_LEFT_TO_OPEN = 0.12;

/**
 * The market to send a first-time visitor to: listed on Longshot, open for new positions, and with
 * odds as close to 50% as any, where a long and a short both have room to move. Returns undefined
 * while the reads are on their way and null when no market is open.
 */
function pickMarket(
  markets: (MarketAccount | null)[] | undefined,
  perps: (PerpMarket | null)[] | undefined,
  now: number | null,
): { href: string } | null | undefined {
  if (!markets || !perps || !now) return undefined;
  let best: { pm: string; leverage: number; score: number } | null = null;
  LISTED_MARKETS.forEach((lm, i) => {
    const market = markets[i];
    const perp = perps[i];
    if (!market || !perp || perp.status !== 0) return;
    const state = marketState(market, now);
    if (state.resolved || state.expired) return;
    const lifeLeft = (perp.endTs - now) / Math.max(1, perp.endTs - perp.startTs);
    if (lifeLeft < LIFE_LEFT_TO_OPEN) return;
    const leverage = lifeLeft >= LIFE_LEFT_FOR_3X ? 3 : 2;
    // A market that takes 3x beats one that does not; then the odds closest to 50%.
    const score = (leverage === 3 ? 0 : 1) + Math.abs(state.price - 0.5);
    if (!best || score < best.score) best = { pm: lm.pmMarket, leverage, score };
  });
  const found = best as { pm: string; leverage: number } | null;
  return found ? { href: `/market/${found.pm}?side=long&leverage=${found.leverage}` } : null;
}

export function TryRedirect() {
  const router = useRouter();
  const markets = useMarkets(keys);
  const listings = useListings(keys);
  const now = useNow();

  const notDeployed = listings.status?.ready === false;
  const pick = notDeployed ? null : pickMarket(markets.data ?? undefined, listings.data ?? undefined, now);
  const href = pick?.href ?? null;

  useEffect(() => {
    if (href) router.replace(href);
  }, [href, router]);

  const failed = !pick && (markets.error || listings.error);
  return (
    <div className="enter flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
      <h1 className="ls-display text-[30px] sm:text-[40px]">
        {pick === null ? "No market is open right now" : "Finding a market you can trade now"}
      </h1>
      <p className="max-w-md text-[15px] leading-relaxed text-dim">
        {pick === null
          ? "Every listed market is in its last stretch or has ended. The markets list shows when the next one opens."
          : failed
            ? "The market data is slow to arrive. Still trying."
            : "You land on its ticket with a long filled in. Nothing is sent until you press the button."}
      </p>
      <Link href="/markets" className="link inline-flex items-center gap-1.5 text-sm font-medium text-accent">
        See all markets <Arrow />
      </Link>
    </div>
  );
}
