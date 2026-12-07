import type { Metadata } from "next";
import Link from "next/link";
import { MarketList } from "@/components/market-list";
import { SolTicker } from "@/components/sol-ticker";
import { Arrow } from "@/components/ui";

export const metadata: Metadata = { title: "Markets" };

export default function Markets() {
  return (
    <div className="space-y-8">
      <header className="enter flex flex-wrap items-end justify-between gap-x-10 gap-y-6 border-b border-line pb-8">
        <div className="max-w-2xl">
          <h1 className="text-[32px] leading-[1.1] font-semibold tracking-tight sm:text-[40px]">SOL strike ladders</h1>
          <p className="mt-3 text-base leading-relaxed text-dim">
            Each row is a pm-AMM market that pays 1 mUSDC per YES token if SOL closes above the strike. Take it 2–5x long or short, with
            the liquidation level shown before you open.
          </p>
          <Link href="/shield" className="link mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent">
            Hedge a perp with Shield <Arrow />
          </Link>
        </div>
        <SolTicker size="lg" />
      </header>
      <MarketList />
    </div>
  );
}
