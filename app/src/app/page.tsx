import Link from "next/link";
import { MarketList } from "@/components/market-list";
import { MAINTENANCE_MARGIN, MAX_LEVERAGE, MIN_LEVERAGE, PM_AMM_FEE_RATE } from "@/lib/longshot/math";

export default function Home() {
  return (
    <div className="flex flex-col gap-6">
      <section className="grid-bg rounded-xl border border-line px-5 py-6 sm:px-7 sm:py-8">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-accent">Leveraged odds · pm-AMM · Solana devnet</p>
        <h1 className="mt-2 max-w-2xl text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
          Go {MIN_LEVERAGE}–{MAX_LEVERAGE}x long or short on the probability.
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-dim">
          Long buys real YES tokens, short buys real NO tokens, on the pm-AMM, with leverage lent by the Longshot LP pool.
          Your max loss is your collateral. Fees are real: the pm-AMM charges {PM_AMM_FEE_RATE * 100}% on the way in and{" "}
          {PM_AMM_FEE_RATE * 100}% on the way out, on the full leveraged size.
        </p>
        <div className="mt-5 flex flex-wrap gap-2 text-xs">
          <Fact k="Leverage" v={`${MIN_LEVERAGE}x – ${MAX_LEVERAGE}x`} />
          <Fact k="Backing" v="real YES / NO tokens" />
          <Fact k="Maintenance" v={`${MAINTENANCE_MARGIN * 100}% (placeholder)`} />
          <Link href="/shield" className="rounded-md border border-accent/40 px-3 py-1.5 text-accent hover:bg-accent-deep/40">
            Hedge a perp with Shield →
          </Link>
        </div>
      </section>

      <MarketList />
    </div>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <span className="rounded-md border border-line bg-panel px-3 py-1.5">
      <span className="text-faint">{k} </span>
      <span className="text-ink">{v}</span>
    </span>
  );
}
