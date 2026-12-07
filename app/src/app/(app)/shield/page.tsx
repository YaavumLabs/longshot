import type { Metadata } from "next";
import { ShieldView } from "@/components/shield-view";

export const metadata: Metadata = { title: "Shield" };

export default function ShieldPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="enter max-w-3xl border-b border-line pb-8">
        <h1 className="text-[32px] leading-[1.1] font-semibold tracking-tight sm:text-[40px]">Shield for a SOL perp</h1>
        <p className="mt-3 text-base leading-relaxed text-dim">
          Enter your perp and its liquidation price. Shield finds the nearest listed “SOL &gt; $K” market and pre-fills a
          Longshot trade that pays roughly your margin if SOL finishes on the wrong side of $K at the market&apos;s expiry.
        </p>
      </div>
      <ShieldView />
    </div>
  );
}
