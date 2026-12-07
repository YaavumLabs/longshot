import type { Metadata } from "next";
import { preinit, preloadModule } from "react-dom";
import { PAGE_CSS, ROOT_CSS } from "./landing-css";
import { FOOTER_HTML, MAIN_HTML, NAV_HTML } from "./landing-html";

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
    images: [{ url: "/share.jpg" }],
  },
  twitter: { card: "summary_large_image" },
  icons: { icon: [{ url: "/assets/favicon.svg", type: "image/svg+xml" }] },
  // The page kind for the design kit's checks (taste skill): page-type and site-kind.
  other: { "page-type": "software", "site-kind": "software" },
};

/* The kit (public/assets) in the order its README gives; React hoists them into <head>. */
const KIT_CSS = [
  "/assets/system.css",
  "/assets/ui/cards.css",
  "/assets/motion/motion.css",
  "/assets/backgrounds/backgrounds.css",
  "/assets/layout/layout.css",
  "/assets/icons/icon.css",
  "/assets/ui/base.css",
  "/assets/ui/window/fragment.css",
  "/assets/diagrams/diagram.css",
];
const MOMENT_MODULES = [
  "/assets/moments/moments.js",
  "/assets/moments/lib.js",
  "/assets/moments/liquid-type/moment.js",
  "/assets/moments/iris-opens/moment.js",
];

/*
  Set on <html> before the first paint (the root layout owns that element): the page type, radius,
  lit ground, button look and motion layer the kit reads, the dark mode backgrounds.js would set, and
  the entrance and moment guards with their time-outs.
*/
const HEAD_JS = `(function(){var h=document.documentElement,a={"data-type":"software","data-radius":"sharp","data-ground":"sand","data-buttons":"arrow","data-motion":"","data-mode":"dark"};for(var k in a)h.setAttribute(k,a[k]);h.classList.add("m-enter","mo-js");setTimeout(function(){h.classList.add("m-enter-done")},700);setTimeout(function(){h.classList.add("mo-safe")},2500)})();`;

/** The Longshot landing page: static markup, styled and animated by the taste-skill kit in public/assets. */
export default function Landing() {
  for (const href of KIT_CSS) preinit(href, { as: "style", precedence: "taste-kit" });
  for (const href of MOMENT_MODULES) preloadModule(href);

  return (
    <>
      <style href="longshot-root" precedence="taste-page">
        {ROOT_CSS}
      </style>
      <style href="longshot-page" precedence="taste-page">
        {PAGE_CSS}
      </style>
      <script dangerouslySetInnerHTML={{ __html: HEAD_JS }} />
      {/* The kit's scripts can mark up these trees before React hydrates; their changes are meant to stay. */}
      <header className="nav" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: NAV_HTML }} />
      <main id="top" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: MAIN_HTML }} />
      <footer
        className="footer closing footer--dark ground-inverse g2m"
        id="contact"
        aria-labelledby="close-h"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: FOOTER_HTML }}
      />
      <script src="/assets/backgrounds/backgrounds.js" defer />
      <script type="module" src="/assets/system.js" defer />
      <script type="module" src="/assets/motion/motion.js" defer />
      <script type="module" src="/assets/layout/layout.js" defer />
      <script type="module" src="/assets/diagrams/mount.js" defer />
    </>
  );
}
