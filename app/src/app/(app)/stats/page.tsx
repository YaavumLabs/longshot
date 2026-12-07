import type { Metadata } from "next";
import { StatsView } from "@/components/stats-view";

export const metadata: Metadata = { title: "Stats" };

export default function StatsPage() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Stats</h1>
        <p className="mt-1 text-sm text-dim">What Longshot sends through the pm-AMM, humans and bots shown separately.</p>
      </div>
      <StatsView />
    </div>
  );
}
