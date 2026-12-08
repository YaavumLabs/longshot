"use client";
import { useRef, useState, type ReactNode } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import { Card, EASE, SectionHead } from "./primitives";

/* ------------------------------------------------------------------ statement: words light up with the scroll */

const STATEMENT: [string, boolean?][] = [
  ["A"], ["prediction"], ["market"], ["gives"], ["you"], ["the"], ["odds,"], ["but"], ["only"], ["at"], ["1x.", true],
  ["Longshot"], ["adds"], ["what"], ["perp"], ["traders"], ["expect:"],
  ["leverage,", true], ["a"], ["liquidation", true], ["price", true], ["and"], ["one-click"], ["long", true], ["or"], ["short.", true],
];

export function Statement() {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.88", "end 0.5"] });
  const n = STATEMENT.length;
  return (
    <section className="mx-auto max-w-[1120px] px-5 py-28 sm:px-8 lg:py-44" aria-label="Why Longshot">
      <p ref={ref} className="ls-display text-[clamp(28px,4.3vw,62px)] font-medium leading-[1.12]">
        {STATEMENT.map(([word, accent], i) => (
          <Word key={i} progress={scrollYProgress} from={i / n} to={(i + 1) / n} accent={accent}>
            {word}
          </Word>
        ))}
      </p>
    </section>
  );
}

function Word({
  children,
  progress,
  from,
  to,
  accent,
}: {
  children: string;
  progress: MotionValue<number>;
  from: number;
  to: number;
  accent?: boolean;
}) {
  const opacity = useTransform(progress, [from, to], [0.14, 1]);
  return (
    <>
      <motion.span style={{ opacity }} className={accent ? "text-accent" : undefined}>
        {children}
      </motion.span>{" "}
    </>
  );
}

/* ------------------------------------------------------------------ how it works: steps on the left, a pinned stage on the right */

const STEPS: { title: string; body: string; scene: () => ReactNode }[] = [
  {
    title: "Pick a market and a side",
    body: "Each market is one question about SOL: at or above a strike at expiry, or not. Long is a bet that the odds rise, so it buys YES. Short buys NO.",
    scene: SceneSide,
  },
  {
    title: "Post collateral, choose 2x to 5x",
    body: "You put up mUSDC. The Longshot pool lends the rest of the position. Whatever happens next, your collateral is the most you can lose.",
    scene: SceneLoan,
  },
  {
    title: "The program buys on the pm-AMM",
    body: "Collateral and loan go through the pm-AMM swap in one transaction. The YES or NO tokens stay in program custody, so every position is backed by real tokens.",
    scene: SceneSwap,
  },
  {
    title: "Close, get liquidated, or settle",
    body: "Sell back at any time. If your equity at the TWAP falls under maintenance, anyone can liquidate. Near the end the loan is repaid from the position, and after the market resolves the winning tokens left redeem 1:1.",
    scene: SceneExit,
  },
];

export function How() {
  const ref = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.55", "end 0.55"] });
  const fill = useSpring(scrollYProgress, { stiffness: 120, damping: 28, mass: 0.4 });
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    setActive(Math.max(0, Math.min(STEPS.length - 1, Math.floor(v * STEPS.length))));
  });
  const Scene = STEPS[active].scene;

  return (
    <section id="how" className="relative mx-auto max-w-[1220px] px-5 py-24 sm:px-8 lg:py-36">
      <SectionHead
        index="01"
        eyebrow="How it works"
        title={
          <>
            One position, <em>four</em> on-chain steps.
          </>
        }
        lead="Nothing happens off-chain. The Longshot program does each step by calling the pm-AMM."
      />

      <div className="mt-14 grid gap-12 lg:mt-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-20">
        <ol ref={ref} className="relative">
          {/* the rail fills as you read */}
          <span className="absolute bottom-0 left-[19px] top-0 hidden w-px bg-white/10 lg:block" aria-hidden="true">
            <motion.span style={{ scaleY: fill }} className="absolute inset-0 origin-top bg-accent" />
          </span>
          {STEPS.map((s, i) => {
            const on = i === active;
            const StepScene = s.scene;
            return (
              <li key={s.title} className="relative lg:flex lg:min-h-[62vh] lg:items-center lg:pl-20">
                <span
                  className={`num absolute left-0 top-1/2 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full text-sm transition-all duration-500 lg:grid ${
                    on || i < active
                      ? "bg-accent text-bg"
                      : "bg-panel-2 text-faint shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]"
                  }`}
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <div className={`py-8 transition-opacity duration-500 lg:py-0 ${on ? "lg:opacity-100" : "lg:opacity-30"}`}>
                  <p className="num text-[13px] text-accent lg:hidden">Step {i + 1}</p>
                  <h3 className="ls-display mt-2 text-[28px] leading-[1.08] sm:text-[36px] lg:mt-0">{s.title}</h3>
                  <p className="mt-4 max-w-[480px] text-[17px] leading-relaxed text-dim">{s.body}</p>
                  {/* on phones each step carries its own picture */}
                  <Card hover={false} className="mt-6 p-5 lg:hidden">
                    <StepScene />
                  </Card>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="hidden lg:block">
          <div className="sticky top-[calc(50vh-230px)]">
            <Card hover={false} className="h-[460px] p-8">
              <div className="flex items-center justify-between text-[13px] text-dim">
                <span>
                  Step <span className="num text-ink">{active + 1}</span> of {STEPS.length}
                </span>
                <span className="flex gap-1.5" aria-hidden="true">
                  {STEPS.map((s, i) => (
                    <span
                      key={s.title}
                      className={`h-1 rounded-full transition-all duration-500 ${i === active ? "w-8 bg-accent" : "w-3 bg-white/15"}`}
                    />
                  ))}
                </span>
              </div>
              <div className="relative mt-6 h-[350px]">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={active}
                    initial={{ opacity: 0, y: 22, filter: "blur(8px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -18, filter: "blur(8px)" }}
                    transition={{ duration: 0.45, ease: EASE }}
                    className="absolute inset-0 flex flex-col justify-center"
                  >
                    <Scene />
                  </motion.div>
                </AnimatePresence>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---- the four pictures */

function SceneSide() {
  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <SideTile side="Long" buys="buys YES" price="61.1%" up />
        <SideTile side="Short" buys="buys NO" price="38.9%" />
      </div>
      <div className="mt-6">
        <div className="flex justify-between text-[13px] text-dim">
          <span>SOL ≥ $54.5 at Dec 16, 23:59 UTC</span>
          <span className="num">YES + NO = 100%</span>
        </div>
        <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-short">
          <motion.span
            initial={{ width: "0%" }}
            whileInView={{ width: "61.1%" }}
            viewport={{ once: true }}
            transition={{ duration: 1, ease: EASE, delay: 0.15 }}
            className="rounded-full bg-long"
          />
        </div>
      </div>
    </div>
  );
}

/** Neutral tile; the side shows as a solid badge and as the colour of its price. */
function SideTile({ side, buys, price, up }: { side: string; buys: string; price: string; up?: boolean }) {
  return (
    <div className="rounded-2xl bg-white/[0.04] p-5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
      <div className="flex items-center gap-2.5">
        <span className={`grid h-7 w-7 place-items-center rounded-lg text-bg ${up ? "bg-long" : "bg-short"}`} aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className={up ? undefined : "rotate-180"}>
            <path d="M7 11.5v-9M3 6.5l4-4 4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="text-[15px] font-semibold text-ink">{side}</span>
      </div>
      <p className="ls-display mt-4 text-[30px] text-ink">{buys}</p>
      <p className={`num mt-2 text-sm ${up ? "text-long" : "text-short"}`}>{price}</p>
    </div>
  );
}

function SceneLoan() {
  return (
    <div>
      <div className="flex justify-between text-[13px] text-dim">
        <span>Position size at 3x</span>
        <span className="num text-ink">75.00 mUSDC</span>
      </div>
      <div className="mt-3 flex h-20 gap-1.5">
        <div className="flex w-1/3 flex-col justify-between rounded-2xl bg-accent p-3 text-bg">
          <span className="text-[13px] font-semibold">You</span>
          <span className="num text-lg font-medium">25.00</span>
        </div>
        <motion.div
          initial={{ scaleX: 0, opacity: 0 }}
          whileInView={{ scaleX: 1, opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.9, ease: EASE, delay: 0.2 }}
          className="relative flex flex-1 origin-left flex-col justify-between overflow-hidden rounded-2xl bg-white/[0.06] p-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]"
        >
          <span className="ls-hatch absolute inset-0 text-white/10" aria-hidden="true" />
          <span className="relative text-[13px] font-semibold text-ink">Longshot pool lends</span>
          <span className="num relative text-lg font-medium text-ink">50.00</span>
        </motion.div>
      </div>
      <dl className="mt-6 divide-y divide-white/[0.07] text-sm">
        <div className="flex justify-between py-3">
          <dt className="text-dim">Most you can lose</dt>
          <dd className="num text-ink">25.00, your collateral</dd>
        </div>
        <div className="flex justify-between py-3">
          <dt className="text-dim">If the market resolves against you</dt>
          <dd className="text-ink">The pool carries the loan</dd>
        </div>
      </dl>
    </div>
  );
}

function SceneSwap() {
  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center">
        <Node title="Longshot" sub="program" />
        <Wire label="swap 75.00" />
        <Node title="pm-AMM" sub="market" accent />
        <Wire label="120.29 YES" />
        <Node title="Custody" sub="held for you" />
      </div>
      <p className="num mt-7 rounded-2xl bg-white/[0.04] px-4 py-3 text-[13px] leading-relaxed text-dim shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)]">
        <span className="text-accent">open_position</span> → CPI <span className="text-ink">pm_amm::swap</span> (usdcToYes)
        <br />
        fee <span className="text-ink">2%</span> to the pm-AMM · tokens stay in program custody
      </p>
    </div>
  );
}

function Node({ title, sub, accent }: { title: string; sub: string; accent?: boolean }) {
  return (
    <div
      className={`rounded-2xl px-3.5 py-3 text-center sm:shrink-0 ${
        accent ? "bg-accent" : "bg-white/[0.05] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]"
      }`}
    >
      <p className={`text-sm font-semibold ${accent ? "text-bg" : "text-ink"}`}>{title}</p>
      <p className={`mt-0.5 text-[12px] ${accent ? "font-medium text-bg" : "text-dim"}`}>{sub}</p>
    </div>
  );
}

function Wire({ label }: { label: string }) {
  return (
    <div className="relative mx-auto h-9 w-px bg-white/15 sm:mx-2 sm:h-px sm:w-auto sm:min-w-6 sm:flex-1">
      <span className="num absolute left-3 top-1/2 -translate-y-1/2 whitespace-nowrap text-[12px] text-dim sm:-top-6 sm:left-1/2 sm:-translate-x-1/2 sm:translate-y-0">
        {label}
      </span>
      <span
        className="ls-run absolute -top-[3px] hidden h-[7px] w-[7px] -translate-x-1/2 rounded-full bg-accent shadow-[0_0_12px_2px_var(--color-accent)] sm:block"
        aria-hidden="true"
      />
    </div>
  );
}

const EXITS = [
  { name: "Close", who: "You, any time", what: "Sell on the pm-AMM, repay the pool, keep the rest.", tone: "text-ink" },
  { name: "Liquidate", who: "Anyone", what: "When equity at the TWAP is under maintenance.", tone: "text-short" },
  { name: "Settle", who: "Anyone, after it resolves", what: "Winning tokens redeem 1:1 and positions are paid.", tone: "text-long" },
];

function SceneExit() {
  return (
    <ul className="space-y-3">
      {EXITS.map((e, i) => (
        <motion.li
          key={e.name}
          initial={{ opacity: 0, x: 18 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6, ease: EASE, delay: 0.1 + i * 0.1 }}
          className="rounded-2xl bg-white/[0.04] p-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
        >
          <div className="flex items-baseline justify-between gap-3">
            <p className={`text-base font-semibold ${e.tone}`}>{e.name}</p>
            <p className="text-[12px] text-faint">{e.who}</p>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-dim">{e.what}</p>
        </motion.li>
      ))}
    </ul>
  );
}
