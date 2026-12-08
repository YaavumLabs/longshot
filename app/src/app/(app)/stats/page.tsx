import type { Metadata } from "next";
import { StatsView } from "@/components/stats-view";

export const metadata: Metadata = { title: "Stats" };

export default function StatsPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="enter max-w-3xl pb-2">
        <h1 className="ls-display text-[38px] sm:text-[54px]">Volume through the pm-AMM</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-dim">
          Every Longshot position is a pm-AMM swap on open and again on close. Traders, our own tests and our bot are counted apart.
        </p>
      </div>
      <StatsView />
    </div>
  );
}
