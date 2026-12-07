"use client";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { AnimatePresence, motion, useScroll, useTransform } from "motion/react";
import { Cta, EASE, GITHUB, GithubIcon, LogoMark, Reveal, SectionHead } from "./primitives";

/* ------------------------------------------------------------------ questions */

const FAQ = [
  {
    q: "Is this real money?",
    a: "No. Longshot runs on Solana devnet with mock USDC (mUSDC) from the pm-AMM faucet. The app makes a burner wallet in your browser and funds it.",
  },
  {
    q: "What does a position cost?",
    a: "The pm-AMM charges 2% on every swap, on the full position size. At 5x that is about 10% of your collateral to open and again to close. The ticket shows both fees before you open.",
  },
  {
    q: "Are these perpetuals?",
    a: "No. Each position ends when its market resolves, so these are dated futures that settle to 0 or 1, traded like a perp.",
  },
  {
    q: "Who decides how a market resolves?",
    a: "Its creator, after expiry, by the Phoenix SOL mark at the end time. Longshot then redeems the winning tokens through the pm-AMM, so nobody on Longshot sets the final price.",
  },
  {
    q: "Can someone push the price to liquidate me?",
    a: "It is harder, not impossible. Positions are marked by a time-weighted average, and a liquidation sale must fill near that value. A well-funded trader can still move a thin market.",
  },
  {
    q: "What if a liquidation cannot fill?",
    a: "The sale has to land near the TWAP value, so in a thin market it can revert until the price recovers.",
  },
  {
    q: "Why build on the pm-AMM?",
    a: "Its price is computable on-chain from one account, so the mark needs no oracle. Its pool depth shrinks toward expiry, so the open-interest cap tightens as jump risk grows.",
  },
];

export function Questions() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="mx-auto max-w-[1220px] px-5 py-24 sm:px-8 lg:py-36">
      <div className="grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-20">
        <div className="lg:sticky lg:top-32 lg:self-start">
          <SectionHead
            index="04"
            eyebrow="Questions"
            title={
              <>
                Asked <em>before</em> the first trade.
              </>
            }
            lead="The rest is in the README, with the trust assumptions written out."
          />
          <Reveal className="mt-8" delay={0.1}>
            <a href={`${GITHUB}#readme`} target="_blank" rel="noreferrer" className="ls-btn ls-btn--ghost ls-btn--sm">
              <GithubIcon />
              <span>Open the README</span>
            </a>
          </Reveal>
        </div>

        <Reveal>
          <ul className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {FAQ.map((item, i) => {
              const on = open === i;
              return (
                <li key={item.q}>
                  <h3>
                    <button
                      type="button"
                      aria-expanded={on}
                      aria-controls={`ls-faq-${i}`}
                      onClick={() => setOpen(on ? null : i)}
                      className="group flex w-full items-center gap-5 py-6 text-left"
                    >
                      <span className="num w-7 text-[13px] text-faint">{String(i + 1).padStart(2, "0")}</span>
                      <span className={`flex-1 text-[19px] font-medium tracking-tight transition-colors duration-300 sm:text-[21px] ${on ? "text-ink" : "text-dim group-hover:text-ink"}`}>
                        {item.q}
                      </span>
                      <span
                        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition-all duration-500 ease-(--ease-ui) ${
                          on ? "rotate-45 bg-accent text-bg" : "bg-white/[0.06] text-ink group-hover:bg-white/[0.12]"
                        }`}
                        aria-hidden="true"
                      >
                        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                          <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                        </svg>
                      </span>
                    </button>
                  </h3>
                  <AnimatePresence initial={false}>
                    {on && (
                      <motion.div
                        id={`ls-faq-${i}`}
                        key="a"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.45, ease: EASE }}
                        className="overflow-hidden"
                      >
                        <p className="max-w-[620px] pb-7 pl-12 text-[16px] leading-relaxed text-dim">{item.a}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </li>
              );
            })}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ closing call and footer */

const COLUMNS: { title: string; links: { label: string; href: string; external?: boolean }[] }[] = [
  {
    title: "App",
    links: [
      { label: "Markets", href: "/markets" },
      { label: "Shield", href: "/shield" },
      { label: "Stats", href: "/stats" },
    ],
  },
  {
    title: "Learn",
    links: [
      { label: "How it works", href: "#how" },
      { label: "Features", href: "#features" },
      { label: "Risk", href: "#risk" },
      { label: "Questions", href: "#faq" },
    ],
  },
  {
    title: "Code",
    links: [
      { label: "GitHub", href: GITHUB, external: true },
      { label: "README", href: `${GITHUB}#readme`, external: true },
      { label: "MIT license", href: `${GITHUB}/blob/main/LICENSE`, external: true },
      { label: "pm-AMM", href: "https://predict-pm-amm.dev", external: true },
    ],
  },
];

export function Closing() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  // The wordmark rises out of the floor as the page ends.
  const markY = useTransform(scrollYProgress, [0.35, 1], ["42%", "0%"]);
  const markOpacity = useTransform(scrollYProgress, [0.35, 1], [0.2, 1]);

  return (
    <footer ref={ref} className="relative overflow-hidden">
      <div className="mx-auto max-w-[1220px] px-5 pt-10 sm:px-8">
        {/* ---- call */}
        <Reveal>
          <div className="ls-card relative grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
            <span className="ls-beam" aria-hidden="true" />
            <div className="pointer-events-none absolute inset-0 z-0" aria-hidden="true">
              <div className="ls-glow absolute left-[-160px] top-[-320px] h-[520px] w-[760px] max-w-none opacity-70" />
            </div>
            <div className="px-7 pt-10 text-center sm:px-12 sm:pt-14 lg:py-16 lg:pl-16 lg:pr-4 lg:text-left">
              <h2 className="ls-display text-[clamp(34px,4.8vw,64px)]">
                Take the <em>long shot.</em>
              </h2>
              <p className="mx-auto mt-5 max-w-[440px] text-[17px] leading-relaxed text-dim lg:mx-0">
                Devnet only. One tap makes a burner wallet with mUSDC from the pm-AMM faucet, and you can open a position a minute later.
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
                <Cta href="/markets">Open a position</Cta>
                <Cta href="/shield" variant="ghost">
                  Hedge with Shield
                </Cta>
              </div>
            </div>
            {/* The dart close up, heading for its mark. Its left edge fades, so it comes out of the dark. */}
            <div
              className="pointer-events-none relative aspect-[2.2/1] overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_38%)] lg:aspect-auto lg:min-h-[400px]"
              aria-hidden="true"
            >
              <Image
                src="/brand/long-shot.webp"
                alt=""
                width={1819}
                height={1024}
                sizes="(min-width: 1024px) 1200px, 200vw"
                className="absolute left-[-80%] top-[-48%] h-auto w-[200%] max-w-none lg:top-[-12%]"
              />
            </div>
          </div>
        </Reveal>

        {/* ---- footer */}
        <div className="mt-20 grid gap-12 pb-14 lg:mt-28 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)]">
          <div>
            <a href="#top" className="inline-flex items-center gap-2.5" aria-label="Longshot, back to top">
              <LogoMark size={28} />
              <span className="text-[19px] font-semibold tracking-tight">Longshot</span>
            </a>
            <p className="mt-5 max-w-[360px] text-[15px] leading-relaxed text-dim">
              Leveraged long and short positions on pm-AMM odds, built for the Solana Perps &amp; Prediction Markets Hackathon.
            </p>
            <p className="mt-6 inline-flex h-9 items-center rounded-full bg-white/[0.05] px-4 text-[13px] text-dim shadow-[inset_0_0_0_1px_rgba(255,255,255,0.09)]">
              Solana devnet, play money
            </p>
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-10 sm:grid-cols-3">
            {COLUMNS.map((col) => (
              <div key={col.title}>
                <h3 className="text-[13px] font-medium text-faint">{col.title}</h3>
                <ul className="mt-4 space-y-3 text-[15px]">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      {l.external ? (
                        <a href={l.href} target="_blank" rel="noreferrer" className="ls-link">
                          {l.label}
                        </a>
                      ) : l.href.startsWith("#") ? (
                        <a href={l.href} className="ls-link">
                          {l.label}
                        </a>
                      ) : (
                        <Link href={l.href} className="ls-link">
                          {l.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="flex flex-col gap-3 border-t border-white/[0.08] py-6 text-[13px] text-faint sm:flex-row sm:items-center sm:justify-between">
          <p>Mock USDC (mUSDC) on devnet. Not financial advice.</p>
          <a href="#top" className="ls-link inline-flex items-center gap-2 self-start sm:self-auto">
            Back to top
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M6 10V2M2.5 5.5 6 2l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </div>
      </div>

      <motion.p style={{ y: markY, opacity: markOpacity }} className="ls-wordmark ls-tilt pointer-events-none -mb-[0.16em] text-center" aria-hidden="true">
        Longshot
      </motion.p>
    </footer>
  );
}
