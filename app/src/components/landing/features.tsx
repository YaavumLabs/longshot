"use client";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import NumberFlow from "@number-flow/react";
import { motion, useInView } from "motion/react";
import { Card, EASE, Reveal, SectionHead } from "./primitives";

const IN_VIEW = { once: true, margin: "0px 0px -15% 0px" } as const;

/* ------------------------------------------------------------------ features: a bento of small working pictures */

export function Features() {
  return (
    <section id="features" className="relative mx-auto max-w-[1220px] px-5 py-24 sm:px-8 lg:py-36">
      <SectionHead
        index="02"
        eyebrow="Features"
        title={
          <>
            Built so the <em>risk</em> is on the screen.
          </>
        }
        lead="Leverage on odds only works if you can see where it ends. Each part of Longshot is there to show that, or to keep it honest."
      />

      <div className="mt-14 grid gap-4 md:grid-cols-6 lg:mt-20">
        <Reveal className="md:col-span-4">
          <Tile
            title="The liquidation level, before you open"
            body="The ticket draws how far the YES price can move against you. The buffer shrinks as you add leverage."
            className="min-h-[380px]"
          >
            <LiquidationTrack />
          </Tile>
        </Reveal>
        <Reveal className="md:col-span-2" delay={0.08}>
          <Tile title="Max loss is your collateral" body="Lose it all and the debt stops there. The pool carries the rest." className="min-h-[380px]">
            <PayoffFloor />
          </Tile>
        </Reveal>

        <Reveal className="md:col-span-2">
          <Tile title="Marked by an on-chain TWAP" body="update_twap reads the pm-AMM reserves. No price keeper, no off-chain oracle.">
            <TwapLines />
          </Tile>
        </Reveal>
        <Reveal className="md:col-span-2" delay={0.08}>
          <Tile title="Backed by real YES and NO" body="Each position holds pm-AMM tokens in program custody, redeemed 1:1 at settlement.">
            <Tokens />
          </Tile>
        </Reveal>
        <Reveal className="md:col-span-2" delay={0.16}>
          <Tile title="Leverage tapers into expiry" body="Max leverage steps down as jump risk grows, then the market goes close-only.">
            <Taper />
          </Tile>
        </Reveal>

        <Reveal className="md:col-span-3">
          <Tile
            title="Shield, for a SOL perp"
            body="Enter your perp's liquidation price. Shield pre-fills a short on the nearest SOL market, paid if SOL ends below it."
            href="/shield"
            cta="Open Shield"
          >
            <ShieldPreset />
          </Tile>
        </Reveal>
        <Reveal className="md:col-span-3" delay={0.08}>
          <Tile title="Anyone can turn the crank" body="Marking, liquidating and settling are permissionless instructions. Nobody sets the price.">
            <Crank />
          </Tile>
        </Reveal>
      </div>
    </section>
  );
}

function Tile({
  title,
  body,
  children,
  className = "",
  href,
  cta,
}: {
  title: string;
  body: string;
  children: ReactNode;
  className?: string;
  href?: string;
  cta?: string;
}) {
  return (
    <Card className={`flex h-full flex-col ${className}`}>
      <div className="flex min-h-[190px] flex-1 items-center justify-center px-6 pt-8 sm:px-8">{children}</div>
      <div className="px-6 pb-7 pt-6 sm:px-8">
        <h3 className="text-[19px] font-semibold tracking-tight text-ink">{title}</h3>
        <p className="mt-2 text-[15px] leading-relaxed text-dim">{body}</p>
        {href && cta && (
          <Link href={href} className="group mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accent">
            {cta}
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="transition-transform duration-300 group-hover:translate-x-1">
              <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        )}
      </div>
    </Card>
  );
}

/* ---- the pictures */

const LOOP = { duration: 9, ease: "easeInOut", repeat: Infinity } as const;

/** YES axis from 0 to 100%: the hatched zone is liquidation, the amber bar is the buffer left. */
function LiquidationTrack() {
  return (
    <div className="w-full max-w-[560px]" aria-hidden="true">
      <div className="mb-10 flex items-baseline justify-between">
        <span className="text-[13px] text-dim">Long 3x on SOL ≥ $54.5</span>
        <span className="num text-[13px] text-faint">YES price</span>
      </div>
      <div className="relative h-3 rounded-full bg-white/[0.07]">
        <span className="ls-hatch absolute inset-y-0 left-0 w-[43.8%] rounded-l-full bg-short/15 text-short/50" />
        <motion.span
          className="absolute inset-y-0 left-[43.8%] rounded-r-full bg-gradient-to-r from-accent/40 to-accent"
          animate={{ width: ["17.3%", "9.2%", "3.4%", "12.6%", "17.3%"] }}
          transition={LOOP}
        />
        <span className="absolute -bottom-2 -top-2 left-[43.8%] w-px bg-short" />
        <span className="num absolute left-[43.8%] top-6 -translate-x-1/2 whitespace-nowrap text-[12px] text-short">
          Liquidation 43.8%
        </span>
        <motion.span
          className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_5px_rgba(245,184,61,0.25),0_6px_16px_rgba(0,0,0,0.5)]"
          animate={{ left: ["61.1%", "53%", "47.2%", "56.4%", "61.1%"] }}
          transition={LOOP}
        />
        <motion.span
          className="num absolute -top-8 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[12px] text-ink"
          animate={{ left: ["61.1%", "53%", "47.2%", "56.4%", "61.1%"] }}
          transition={LOOP}
        >
          YES now
        </motion.span>
      </div>
      <div className="num mt-12 flex justify-between text-[12px] text-faint">
        <span>0%</span>
        <span>50%</span>
        <span>100%</span>
      </div>
    </div>
  );
}

/** Profit against the final YES price: it falls no further than the collateral. */
function PayoffFloor() {
  return (
    <div className="w-full max-w-[280px]" aria-hidden="true">
      <svg viewBox="0 0 280 150" className="block h-auto w-full overflow-visible">
        <line x1="0" x2="280" y1="74" y2="74" stroke="rgba(255,255,255,0.12)" strokeDasharray="2 5" />
        <rect x="0" y="118" width="120" height="32" fill="var(--color-accent)" opacity="0.08" />
        <motion.path
          d="M0 118 H120 L280 8"
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={IN_VIEW}
          transition={{ duration: 1.6, ease: EASE, delay: 0.2 }}
        />
        <circle cx="120" cy="118" r="4" fill="var(--color-bg)" stroke="var(--color-accent)" strokeWidth="2" />
      </svg>
      <div className="mt-3 flex items-baseline justify-between">
        <span className="num text-[13px] text-accent">−25.00 floor</span>
        <span className="text-[12px] text-faint">profit vs final YES price</span>
      </div>
    </div>
  );
}

/** A jumpy spot price and the time-weighted average that marks positions. */
function TwapLines() {
  const draw = { initial: { pathLength: 0 }, whileInView: { pathLength: 1 }, viewport: IN_VIEW } as const;
  return (
    <div className="w-full max-w-[300px]" aria-hidden="true">
      <svg viewBox="0 0 300 120" className="block h-auto w-full overflow-visible">
        <motion.path
          d="M0 82 L22 70 L40 88 L58 52 L76 76 L96 38 L114 66 L134 30 L152 58 L172 44 L190 72 L210 34 L230 50 L250 22 L270 46 L300 28"
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.5"
          strokeLinejoin="round"
          {...draw}
          transition={{ duration: 1.8, ease: EASE }}
        />
        <motion.path
          d="M0 84 C60 78 90 62 140 54 S230 42 300 34"
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          {...draw}
          transition={{ duration: 1.8, ease: EASE, delay: 0.35 }}
        />
      </svg>
      <div className="mt-4 flex gap-5 text-[12px]">
        <span className="flex items-center gap-2 text-dim">
          <i className="h-0.5 w-4 rounded-full bg-white/30" /> pm-AMM price
        </span>
        <span className="flex items-center gap-2 text-accent">
          <i className="h-0.5 w-4 rounded-full bg-accent" /> TWAP mark
        </span>
      </div>
    </div>
  );
}

function Tokens() {
  return (
    <div className="group/t flex items-center justify-center" aria-hidden="true">
      <span className="ls-display grid h-28 w-28 place-items-center rounded-full bg-long/10 text-[34px] text-long shadow-[inset_0_0_0_1.5px_rgba(47,208,138,0.6),0_18px_40px_-18px_rgba(47,208,138,0.6)] transition-transform duration-500 ease-(--ease-ui) [.ls-card:hover_&]:-translate-x-3 [.ls-card:hover_&]:-rotate-6">
        YES
      </span>
      <span className="ls-display -ml-7 grid h-28 w-28 place-items-center rounded-full bg-[#1b0d12] text-[34px] text-short shadow-[inset_0_0_0_1.5px_rgba(255,88,115,0.6),0_18px_40px_-18px_rgba(255,88,115,0.6)] transition-transform duration-500 ease-(--ease-ui) [.ls-card:hover_&]:translate-x-3 [.ls-card:hover_&]:rotate-6">
        NO
      </span>
    </div>
  );
}

const TAPER = [
  { label: "5x", h: 100 },
  { label: "3x", h: 62 },
  { label: "2x", h: 42 },
  { label: "Close only", h: 14 },
];

function Taper() {
  return (
    <div className="w-full max-w-[300px]" aria-hidden="true">
      <div className="flex h-[120px] items-end gap-2.5">
        {TAPER.map((t, i) => (
          <motion.div
            key={t.label}
            initial={{ scaleY: 0 }}
            whileInView={{ scaleY: 1 }}
            viewport={IN_VIEW}
            transition={{ duration: 0.8, ease: EASE, delay: 0.12 * i }}
            style={{ height: `${t.h}%` }}
            className={`flex-1 origin-bottom rounded-t-xl ${i === 3 ? "ls-hatch bg-short/15 text-short/60" : "bg-gradient-to-t from-accent/25 to-accent"}`}
          />
        ))}
      </div>
      <div className="mt-3 flex gap-2.5 text-center text-[12px]">
        {TAPER.map((t) => (
          <span key={t.label} className="flex-1 whitespace-nowrap text-dim">
            {t.label}
          </span>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 text-[12px] text-faint">
        <span>Listed</span>
        <span className="h-px flex-1 bg-gradient-to-r from-white/20 to-white/5" />
        <span>Expiry</span>
      </div>
    </div>
  );
}

function ShieldPreset() {
  return (
    <div className="flex w-full max-w-[440px] flex-col items-stretch gap-3 sm:flex-row sm:items-center" aria-hidden="true">
      <div className="flex-1 rounded-2xl bg-white/[0.05] p-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]">
        <p className="text-[12px] text-dim">Your perp liquidates at</p>
        <p className="num mt-1.5 text-[26px] font-medium tracking-tight text-ink">$52.00</p>
        <p className="mt-1 text-[12px] text-faint">Example input</p>
      </div>
      <div className="relative mx-auto h-8 w-px bg-white/15 sm:h-px sm:w-10">
        <span className="ls-run absolute -top-[3px] hidden h-[7px] w-[7px] -translate-x-1/2 rounded-full bg-accent shadow-[0_0_12px_2px_rgba(245,184,61,0.7)] sm:block" />
      </div>
      <div className="flex-1 rounded-2xl bg-short/10 p-4 shadow-[inset_0_0_0_1px_rgba(255,88,115,0.4)]">
        <p className="text-[12px] text-short">Shield pre-fills</p>
        <p className="mt-1.5 text-[19px] font-semibold tracking-tight text-ink">Short SOL ≥ $52</p>
        <p className="mt-1 text-[12px] text-dim">Pays if SOL ends below</p>
      </div>
    </div>
  );
}

const CRANK = [
  ["update_twap", "reads the pm-AMM reserves"],
  ["liquidate", "equity under maintenance"],
  ["settle_market", "redeems winners 1:1"],
  ["settle_position", "pays each position"],
];

function Crank() {
  return (
    <ul className="num w-full max-w-[440px] space-y-2 text-[13px]" aria-hidden="true">
      {CRANK.map(([ix, what], i) => (
        <motion.li
          key={ix}
          initial={{ opacity: 0, x: -14 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={IN_VIEW}
          transition={{ duration: 0.6, ease: EASE, delay: 0.14 * i }}
          className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3.5 py-2.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)]"
        >
          <span className="text-accent">{ix}</span>
          <span className="hidden truncate text-dim sm:inline">{what}</span>
          <span className="ml-auto flex items-center gap-1.5 text-long">
            <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
              <path d="M2.5 7.5 5.5 10.5 11.5 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            anyone
          </span>
        </motion.li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ risk: the costs, counted up */

const COSTS: { value: number; dp?: number; prefix?: string; suffix: string; label: string; body: string }[] = [
  {
    value: 2,
    suffix: "%",
    label: "pm-AMM fee on every swap",
    body: "It is charged on the full position size. At 5x that is about 10% of your collateral to open, and again to close.",
  },
  {
    value: 5,
    suffix: "%",
    label: "Maintenance margin",
    body: "Equity under this at the TWAP and anyone can liquidate. It rises toward 20% as expiry nears.",
  },
  {
    value: 5,
    suffix: "x",
    label: "Max leverage, tapering",
    body: "It steps from 5x to 3x to 2x, then the market is close-only. Open interest per side is capped to the pm-AMM pool value.",
  },
  {
    value: 1,
    suffix: ":1",
    label: "Settlement",
    body: "After the market resolves, winning tokens redeem one for one. A losing position ends at zero, and the pool takes the loan beyond your collateral.",
  },
];

export function Risk() {
  return (
    <section id="risk" className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" aria-hidden="true" />
      <div className="mx-auto max-w-[1220px] px-5 py-24 sm:px-8 lg:py-36">
        <SectionHead
          index="03"
          eyebrow="Risk"
          title={
            <>
              Read the <em>costs</em> before the upside.
            </>
          }
          lead="Leverage on a thin market is expensive and it can end early. These four numbers decide how a position goes."
        />
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:mt-20 lg:grid-cols-4">
          {COSTS.map((c, i) => (
            <Reveal key={c.label} delay={0.08 * i} className="h-full">
              <Card className="flex h-full flex-col p-7">
                <CountUp value={c.value} suffix={c.suffix} />
                <h3 className="mt-6 text-[17px] font-semibold tracking-tight text-ink">{c.label}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-dim">{c.body}</p>
              </Card>
            </Reveal>
          ))}
        </div>
        <Reveal className="mt-4">
          <Card hover={false} className="flex flex-col gap-3 p-7 sm:flex-row sm:items-center sm:gap-6">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent/10 text-accent shadow-[inset_0_0_0_1px_rgba(245,184,61,0.4)]" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path d="M9 5.5v4.5M9 12.6v.1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="9" cy="9" r="7.2" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </span>
            <p className="text-[15px] leading-relaxed text-dim">
              <span className="font-semibold text-ink">Price manipulation is reduced, not solved.</span> The mark is a time-weighted
              average and a liquidation sale must fill near it, but a well-funded trader can still move a thin market. Longshot is on
              devnet with play money for that reason.
            </p>
          </Card>
        </Reveal>
      </div>
    </section>
  );
}

function CountUp({ value, suffix }: { value: number; suffix: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -15% 0px" });
  return (
    <p ref={ref} className="text-[68px] font-medium leading-none tracking-[-0.05em] text-ink">
      <NumberFlow value={seen ? value : 0} suffix={suffix} transformTiming={{ duration: 900, easing: "cubic-bezier(0.22,1,0.36,1)" }} spinTiming={{ duration: 900, easing: "cubic-bezier(0.22,1,0.36,1)" }} />
    </p>
  );
}
