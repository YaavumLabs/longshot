import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { NAV_ITEMS } from "@/config/nav";
import { NavLinks } from "./nav-links";
import { SolTicker } from "./sol-ticker";
import { WalletChip } from "./wallet-chip";

/** Floating glass bar, the landing page's nav at working density. On phones the tabs sit in a bar at the bottom. */
export function SiteHeader() {
  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 flex justify-center px-3 pt-3 sm:pt-4">
        <div className="app-nav flex h-14 w-full max-w-[1280px] items-center gap-2 pl-4 pr-2">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 pr-2" aria-label="Longshot home">
            <Image src="/brand/mark.png" alt="" width={26} height={26} priority />
            <span className="text-[17px] font-semibold tracking-tight">Longshot</span>
          </Link>
          <nav aria-label="App" className="ml-3 hidden items-center md:flex">
            <Suspense fallback={<StaticNav />}>
              <NavLinks />
            </Suspense>
          </nav>
          <div className="ml-auto flex items-center gap-2.5">
            <SolTicker />
            <span className="app-pill hidden text-accent lg:inline-flex">Devnet</span>
            <WalletChip />
          </div>
        </div>
      </header>
      <nav aria-label="App" className="app-nav fixed inset-x-3 bottom-3 z-40 grid h-14 grid-cols-3 p-1.5 md:hidden">
        <Suspense fallback={<StaticNav tab />}>
          <NavLinks tab />
        </Suspense>
      </nav>
    </>
  );
}

function StaticNav({ tab }: { tab?: boolean }) {
  return (
    <>
      {NAV_ITEMS.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          className={`flex items-center justify-center rounded-full text-sm font-medium text-dim ${tab ? "h-full" : "h-10 px-4"}`}
        >
          {i.label}
        </Link>
      ))}
    </>
  );
}
