import type { Metadata } from "next";
import { Closing, Questions } from "@/components/landing/closing";
import { Features, Risk } from "@/components/landing/features";
import { Hero } from "@/components/landing/hero";
import { LandingNav } from "@/components/landing/nav";
import { LandingShell } from "@/components/landing/shell";
import { How, Statement } from "@/components/landing/story";

const SHARE_ALT = "Longshot: go 2-5x long or short on pm-AMM prediction markets on Solana";
const TITLE = "Longshot: leveraged trading on Solana prediction markets";
const DESCRIPTION =
  "Go 2x to 5x long or short on pm-AMM odds on Solana devnet. Real YES and NO tokens, an on-chain TWAP mark, and a max loss of your collateral.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    title: TITLE,
    description: "Long buys YES, short buys NO, at 2x to 5x on the Solana pm-AMM. Devnet only, mock USDC.",
    // This page sets its own openGraph, which replaces the root one, so it names the share card itself.
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: SHARE_ALT }],
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

/** The Longshot landing page. Sections live in components/landing. */
export default function Landing() {
  return (
    <LandingShell>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-bg"
      >
        Skip to content
      </a>
      <LandingNav />
      <main id="main">
        <span id="top" className="absolute top-0" aria-hidden="true" />
        <Hero />
        <Statement />
        <How />
        <Features />
        <Risk />
        <Questions />
      </main>
      <Closing />
    </LandingShell>
  );
}
