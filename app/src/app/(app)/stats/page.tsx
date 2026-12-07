import type { Metadata } from "next";
import { StatsView } from "@/components/stats-view";

export const metadata: Metadata = { title: "Stats" };

export default function StatsPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="enter max-w-3xl border-b border-line pb-8">
        <h1 className="text-[32px] leading-[1.1] font-semibold tracking-tight sm:text-[40px]">Volume through the pm-AMM</h1>
        <p className="mt-3 text-base leading-relaxed text-dim">
          Every Longshot position is a pm-AMM swap on open and again on close. Human traders and our bots are counted apart.
        </p>
      </div>
      <StatsView />
    </div>
  );
}
