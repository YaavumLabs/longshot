import Link from "next/link";
import { MarketList } from "@/components/market-list";

export default function Markets() {
  return <div className="space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Prediction markets</h1>
        <p className="mt-2 text-sm text-dim">Compare pm-AMM odds with fair value before opening a leveraged position.</p>
      </div>
      <Link href="/shield" className="text-sm font-medium text-accent hover:underline">Hedge with Shield →</Link>
    </header>
    <MarketList />
  </div>;
}
