import Link from "next/link";
import { Suspense } from "react";
import { NAV_ITEMS } from "@/config/nav";
import { NavLinks } from "./nav-links";
import { SolTicker } from "./sol-ticker";
import { WalletChip } from "./wallet-chip";

/** Opaque bar, 1px hairline from the first paint; no blur, no shrink. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg">
      <div className="mx-auto flex h-(--nav) max-w-[1280px] items-center gap-4 px-4 sm:gap-8 sm:px-6 lg:px-8">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full page load: the landing page brings its own kit scripts and <html> attributes. */}
        <a href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Longshot home">
          <Logo />
          <span className="text-[17px] font-semibold tracking-tight">Longshot</span>
        </a>
        <nav aria-label="App" className="hidden h-full items-center gap-6 md:flex">
          <Suspense fallback={<StaticNav />}>
            <NavLinks />
          </Suspense>
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <SolTicker />
          <span className="hidden h-6 items-center rounded-sm border border-accent/30 bg-accent-deep/40 px-2 text-[13px] font-medium text-accent lg:inline-flex">
            Devnet
          </span>
          <WalletChip />
        </div>
      </div>
      <nav aria-label="App" className="flex h-11 items-center gap-6 overflow-x-auto border-t border-line px-4 [scrollbar-width:none] md:hidden">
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
        <Link key={i.href} href={i.href} className="nav-word flex h-full items-center text-[15px] font-medium text-dim">
          {i.label}
        </Link>
      ))}
    </>
  );
}

function Logo() {
  // A long-odds arrow breaking out of its box.
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="3" stroke="var(--color-line-strong)" />
      <path d="M6 17 L11 12 L13.5 14.5 L19 7" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 7 H19 V11" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
