import Link from "next/link";
import { Suspense } from "react";
import { NAV_ITEMS } from "@/config/nav";
import { NavLinks } from "./nav-links";
import { WalletChip } from "./wallet-chip";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:gap-6 sm:px-6">
        <Link href="/" className="group flex items-center gap-2" aria-label="Longshot home">
          <Logo />
          <span className="text-[15px] font-semibold tracking-tight">Longshot</span>
          <span className="hidden rounded border border-accent/30 bg-accent-deep/50 px-1.5 py-px text-[10px] font-medium uppercase tracking-wider text-accent sm:inline">
            devnet
          </span>
        </Link>
        <nav className="hidden items-center gap-1 md:flex">
          <Suspense fallback={<StaticNav />}>
            <NavLinks />
          </Suspense>
        </nav>
        <div className="ml-auto">
          <WalletChip />
        </div>
      </div>
      <nav className="flex items-center gap-1 overflow-x-auto border-t border-line px-3 py-1.5 md:hidden">
        <Suspense fallback={<StaticNav />}>
          <NavLinks />
        </Suspense>
      </nav>
    </header>
  );
}

function StaticNav() {
  return (
    <>
      {NAV_ITEMS.map((i) => (
        <Link key={i.href} href={i.href} className="rounded px-2.5 py-1.5 text-sm text-dim hover:text-ink">
          {i.label}
        </Link>
      ))}
    </>
  );
}

function Logo() {
  // A long-odds arrow: a thin line breaking out of a box.
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="4" stroke="currentColor" className="text-line-strong" />
      <path d="M6 17 L11 12 L13.5 14.5 L19 7" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 7 H19 V11" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
