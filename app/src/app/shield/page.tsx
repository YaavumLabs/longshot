import type { Metadata } from "next";
import { ShieldView } from "@/components/shield-view";

export const metadata: Metadata = { title: "Shield" };

export default function ShieldPage() {
  return (
    <div className="flex flex-col gap-5">
      <div className="max-w-3xl">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-accent">Shield · hedge my perp</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">Hedge a Phoenix perp with a Longshot position</h1>
        <p className="mt-2 text-sm leading-relaxed text-dim">
          Enter your perp and its liquidation price. Shield finds the nearest listed “SOL &gt; $K” market and pre-fills a
          Longshot trade that pays roughly your margin if SOL finishes on the wrong side of $K at the market&apos;s expiry.
        </p>
      </div>
      <ShieldView />
    </div>
  );
}
