import type { Metadata } from "next";
import { Suspense } from "react";
import { MarketView } from "@/components/market-view";

export const metadata: Metadata = { title: "Market" };

export default function MarketPage({ params, searchParams }: PageProps<"/market/[pm]">) {
  // params / searchParams are request data: unwrap them inside Suspense so the
  // rest of the route can be prerendered (Cache Components).
  return (
    <Suspense fallback={<MarketSkeleton />}>
      <MarketView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function MarketSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <div className="h-14 w-2/3 animate-pulse rounded-lg bg-panel" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="h-72 animate-pulse rounded-xl bg-panel" />
        <div className="h-[520px] animate-pulse rounded-xl bg-panel" />
      </div>
    </div>
  );
}
