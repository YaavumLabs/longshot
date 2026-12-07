"use client";
import Image from "next/image";
import { useRef, type CSSProperties } from "react";
import { motion, useScroll, useSpring, useTransform } from "motion/react";
import { Cta, GITHUB, GithubIcon } from "./primitives";
import { TicketDemo } from "./ticket-demo";

const RAILS = [
  { left: "8%", d: "9s", delay: "-2s" },
  { left: "24%", d: "7s", delay: "-5s" },
  { left: "76%", d: "8s", delay: "-1s" },
  { left: "92%", d: "10s", delay: "-6s" },
];

/** Devnet odds read on Dec 7, 2026, for the four markets that close on Dec 16. */
const TAPE = [
  { label: "SOL ≥ $62.5", yes: 28.6 },
  { label: "SOL ≥ $54.5", yes: 61.1 },
  { label: "SOL ≥ $52", yes: 70.8 },
  { label: "SOL ≥ $49", yes: 82.6 },
];

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const p = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.5 });
  // The product window starts tipped back and lies flat as the page scrolls.
  const rotateX = useTransform(p, [0, 0.38], [20, 0]);
  const scale = useTransform(p, [0, 0.38], [0.92, 1]);
  const lift = useTransform(p, [0, 0.38], [0, -36]);
  const copyY = useTransform(p, [0, 1], [0, -90]);
  const haze = useTransform(p, [0, 0.5], [1, 0.35]);

  return (
    <section ref={ref} className="relative pb-10 pt-32 sm:pt-40 lg:pt-44">
      {/* ---- ground: grid, falling sparks, amber light, grain */}
      <div className="pointer-events-none absolute inset-0 -z-0 overflow-hidden" aria-hidden="true">
        <div className="ls-grid absolute inset-0" />
        {RAILS.map((r) => (
          <span key={r.left} className="ls-rail hidden sm:block" style={{ left: r.left, "--d": r.d, "--delay": r.delay } as CSSProperties} />
        ))}
        <motion.div style={{ opacity: haze }} className="absolute inset-0">
          <div className="ls-glow absolute left-1/2 top-[-340px] h-[780px] w-[1240px] max-w-none -translate-x-1/2" />
        </motion.div>
        <div className="ls-noise absolute inset-0" />
      </div>

      <motion.div style={{ y: copyY }} className="relative mx-auto flex max-w-[980px] flex-col items-center px-5 text-center">
        <a
          href="#how"
          className="ls-rise group inline-flex h-9 items-center gap-2.5 rounded-full bg-white/[0.05] px-4 text-[13px] font-medium text-dim shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur transition-colors duration-300 hover:text-ink"
          style={{ "--i": -2 } as CSSProperties}
        >
          Live on Solana devnet
          <span className="h-3.5 w-px bg-white/15" aria-hidden="true" />
          <span className="text-ink">See how it works</span>
        </a>

        <h1 className="ls-display mt-7 text-[clamp(56px,11.6vw,152px)] leading-[0.98]">
          <span className="ls-line">
            <span style={{ "--i": 0 } as CSSProperties}>Leverage</span>
          </span>
          <span className="ls-line">
            <span style={{ "--i": 1 } as CSSProperties}>
              the <em>odds.</em>
            </span>
          </span>
        </h1>

        <p className="ls-rise mt-7 max-w-[640px] text-[17px] leading-relaxed text-dim sm:text-[19px]" style={{ "--i": 2 } as CSSProperties}>
          Go 2x to 5x long or short on the odds of a Solana prediction market. Long buys YES, short buys NO, the Longshot
          pool lends the rest, and your collateral is the most you can lose.
        </p>

        <div className="ls-rise mt-9 flex flex-col items-center gap-3 sm:flex-row" style={{ "--i": 3 } as CSSProperties}>
          <Cta href="/markets">Open a position</Cta>
          <a href={GITHUB} target="_blank" rel="noreferrer" className="ls-btn ls-btn--ghost">
            <GithubIcon />
            <span>Read the code</span>
          </a>
        </div>

        <ul
          className="ls-rise mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] text-faint"
          style={{ "--i": 4 } as CSSProperties}
        >
          {["2x to 5x leverage", "Mark from an on-chain TWAP", "Max loss is your collateral"].map((t) => (
            <li key={t} className="flex items-center gap-2">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M2.5 7.5 5.5 10.5 11.5 4" stroke="var(--color-accent)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {t}
            </li>
          ))}
        </ul>
      </motion.div>

      {/* ---- the product window */}
      <div className="ls-rise relative mx-auto mt-16 max-w-[1220px] px-3 sm:mt-20 sm:px-6" style={{ perspective: 1800, "--i": 5 } as CSSProperties}>
        {/* A trajectory that passes behind the window. Its low point sits on the window's top edge. */}
        <div
          className="pointer-events-none absolute left-1/2 top-0 hidden w-[112%] max-w-[1500px] -translate-x-1/2 -translate-y-[80%] md:block"
          aria-hidden="true"
        >
          <Image src="/brand/hero.webp" alt="" width={1819} height={1024} sizes="(min-width: 768px) 112vw, 1px" className="h-auto w-full" priority />
        </div>
        <motion.div style={{ rotateX, scale, y: lift, transformOrigin: "50% 0%" }} className="ls-frame ls-tilt">
          <span className="ls-beam" aria-hidden="true" />
          <TicketDemo />
        </motion.div>
      </div>

      <Tape />
    </section>
  );
}

function Tape() {
  const row = [...TAPE, ...TAPE, ...TAPE];
  return (
    <div className="relative mx-auto mt-16 max-w-[1220px] px-3 sm:mt-24 sm:px-6">
      <p className="text-center text-[13px] text-faint">Strike ladders on devnet. Odds read on Dec 7, 2026.</p>
      <div className="ls-tape-wrap mt-5 overflow-hidden">
        <div className="ls-tape">
          {[0, 1].map((copy) => (
            <ul key={copy} className="flex shrink-0" aria-hidden={copy === 1}>
              {row.map((m, i) => (
                <li key={`${m.label}-${i}`} className="mx-2 flex h-12 items-center gap-4 rounded-full bg-white/[0.04] px-5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)]">
                  <span className="text-sm font-medium text-ink">{m.label}</span>
                  <span className="relative h-1.5 w-16 overflow-hidden rounded-full bg-short" aria-hidden="true">
                    <span className="absolute inset-y-0 left-0 rounded-full bg-long" style={{ width: `${m.yes}%` }} />
                  </span>
                  <span className="num text-[13px] text-long">YES {m.yes.toFixed(1)}%</span>
                  <span className="num text-[13px] text-short">NO {(100 - m.yes).toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </div>
  );
}
