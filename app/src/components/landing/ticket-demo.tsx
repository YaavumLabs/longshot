"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import NumberFlow from "@number-flow/react";
import { motion, useInView } from "motion/react";
import { EASE } from "./primitives";

/** A market listed on devnet, at the YES price read on Dec 7, 2026. */
const DEMO = { label: "SOL ≥ $54.5", closes: "Dec 16, 23:59 UTC", yes: 0.611 };
/** The program's constants (lib/longshot/math.ts), kept local so the landing page ships no SDK code. */
const FEE = 0.02;
const MAINTENANCE = 0.05;
const COLLATERAL = 25;
/** Leverage the demo steps through until someone touches it. */
const CYCLE = [3, 4, 5, 4, 3, 2];

type Side = "long" | "short";

/** Quote at a fixed price: no price impact, which the real ticket adds from the pm-AMM curve. */
export function demoQuote(side: Side, leverage: number, collateral = COLLATERAL) {
  const price = side === "long" ? DEMO.yes : 1 - DEMO.yes;
  const size = collateral * leverage;
  const debt = size - collateral;
  const feeIn = size * FEE;
  const tokens = (size - feeIn) / price;
  const liqSide = debt / (tokens * (1 - MAINTENANCE));
  return {
    size,
    debt,
    tokens,
    fees: feeIn + tokens * price * FEE,
    liqYes: side === "long" ? liqSide : 1 - liqSide,
    win: tokens - debt - collateral,
    winAt1x: (collateral * (1 - FEE)) / price - collateral,
  };
}

/* ---- chart geometry (SVG user units) */
const W = 640;
const H = 300;
const PLOT_W = 588;
const TOP = 14;
const PLOT_H = 258;
const LO = 0.2;
const HI = 0.9;
const TICKS = [0.3, 0.45, 0.6, 0.75];
const yOf = (v: number) => TOP + ((HI - v) / (HI - LO)) * PLOT_H;
const pct = (y: number) => `${((y / H) * 100).toFixed(2)}%`;

/** A fixed, made-up path of YES odds that ends on the real price. It only sets the scene. */
const SERIES = (() => {
  const n = 44;
  const raw = Array.from(
    { length: n },
    (_, i) => 0.47 + 0.14 * (i / (n - 1)) + 0.034 * Math.sin(i * 0.55) + 0.02 * Math.sin(i * 1.7 + 1.2),
  );
  const drift = raw[n - 1] - DEMO.yes;
  return raw.map((v, i) => v - drift * (i / (n - 1)));
})();
const STEP_PATH = SERIES.map((v, i) => {
  const x = ((i / (SERIES.length - 1)) * PLOT_W).toFixed(1);
  const y = yOf(v).toFixed(1);
  return i === 0 ? `M0 ${y}` : `H${x}V${y}`;
}).join("");
const AREA_PATH = `${STEP_PATH}V${TOP + PLOT_H}H0Z`;

const SPRING = { type: "spring", stiffness: 150, damping: 22 } as const;
const TWO_DP = { minimumFractionDigits: 2, maximumFractionDigits: 2 } as const;
const ONE_DP = { minimumFractionDigits: 1, maximumFractionDigits: 1 } as const;

/** The hero's product window: a working ticket. Drag the leverage and the liquidation line moves. */
export function TicketDemo() {
  const root = useRef<HTMLDivElement>(null);
  const inView = useInView(root, { amount: 0.35 });
  const [side, setSide] = useState<Side>("long");
  const [lev, setLev] = useState(3);
  const [touched, setTouched] = useState(false);
  const q = useMemo(() => demoQuote(side, lev), [side, lev]);

  // Plays by itself until someone takes over.
  useEffect(() => {
    if (touched || !inView) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let i = 0;
    const id = window.setInterval(() => {
      i = (i + 1) % CYCLE.length;
      setLev(CYCLE[i]);
      if (i === 0) setSide((s) => (s === "long" ? "short" : "long"));
    }, 2400);
    return () => window.clearInterval(id);
  }, [touched, inView]);

  const long = side === "long";
  const tone = long ? "var(--color-long)" : "var(--color-short)";
  const liqY = yOf(q.liqYes);
  const winner = long ? "YES" : "NO";

  return (
    <div ref={root} className="ls-frame-inner">
      <div className="flex h-11 items-center gap-3 border-b border-white/[0.07] px-4">
        <span className="flex gap-1.5" aria-hidden="true">
          <i className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <i className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <i className="h-2.5 w-2.5 rounded-full bg-white/15" />
        </span>
        <span className="num hidden truncate rounded-full bg-white/[0.05] px-3 py-1 text-[12px] text-dim sm:block">
          longshot / market / SOL-54.5
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-deep/40 px-2.5 py-0.5 text-[12px] font-medium text-accent">
          Example quote
        </span>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_372px]">
        {/* ---- market and chart */}
        <div className="p-5 text-left sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <div>
              <p className="text-[13px] text-dim">Closes {DEMO.closes}</p>
              <p className="mt-1 text-[24px] font-semibold tracking-tight sm:text-[28px]">{DEMO.label}</p>
            </div>
            <div className="flex gap-7">
              <Price label="YES" value={DEMO.yes} className="text-long" />
              <Price label="NO" value={1 - DEMO.yes} className="text-short" />
            </div>
          </div>

          <div className="relative mt-5">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="block h-auto w-full"
              role="img"
              aria-label={`YES odds for ${DEMO.label}, with the liquidation level of a ${lev}x ${side} drawn across.`}
            >
              <defs>
                <linearGradient id="ls-area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--color-long)" stopOpacity="0.3" />
                  <stop offset="1" stopColor="var(--color-long)" stopOpacity="0" />
                </linearGradient>
                <pattern id="ls-zone" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <line x1="0" y1="0" x2="0" y2="9" stroke={tone} strokeOpacity="0.4" strokeWidth="1.5" />
                </pattern>
                <clipPath id="ls-plot">
                  <rect x="0" y={TOP} width={PLOT_W} height={PLOT_H} />
                </clipPath>
              </defs>
              {TICKS.map((t) => (
                <line key={t} x1="0" x2={PLOT_W} y1={yOf(t)} y2={yOf(t)} stroke="rgba(255,255,255,0.07)" strokeDasharray="2 6" />
              ))}
              <g clipPath="url(#ls-plot)">
                <motion.path
                  d={AREA_PATH}
                  fill="url(#ls-area)"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 1.2, delay: 1.6 }}
                />
                <motion.path
                  d={STEP_PATH}
                  fill="none"
                  stroke="var(--color-long)"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 2.2, delay: 0.7, ease: EASE }}
                />
                <motion.g initial={false} animate={{ y: liqY }} transition={SPRING}>
                  <rect x="0" y={long ? 0 : -H} width={PLOT_W} height={H} fill={tone} opacity="0.07" />
                  <rect x="0" y={long ? 0 : -H} width={PLOT_W} height={H} fill="url(#ls-zone)" />
                  <line x1="0" x2={PLOT_W} y1="0" y2="0" stroke={tone} strokeWidth="1.5" strokeDasharray="7 5" />
                </motion.g>
              </g>
              <circle cx={PLOT_W} cy={yOf(DEMO.yes)} r="5" fill="var(--color-long)" className="ls-pulse" />
              <circle cx={PLOT_W} cy={yOf(DEMO.yes)} r="4.5" fill="var(--color-long)" stroke="var(--color-panel)" strokeWidth="2" />
            </svg>

            {/* Labels in HTML, so they keep their size when the chart scales. */}
            {TICKS.map((t) => (
              <span
                key={t}
                className="num absolute right-0 -translate-y-1/2 text-[12px] text-faint"
                style={{ top: pct(yOf(t)) }}
                aria-hidden="true"
              >
                {Math.round(t * 100)}%
              </span>
            ))}
            <motion.div
              className="pointer-events-none absolute left-3"
              initial={false}
              animate={{ top: pct(liqY) }}
              transition={SPRING}
              aria-hidden="true"
            >
              <span
                className={`num inline-flex h-7 items-center gap-1.5 rounded-full border bg-panel px-3 text-[12px] ${
                  long ? "translate-y-2 border-long/40 text-long" : "-translate-y-9 border-short/40 text-short"
                }`}
              >
                Liquidation · YES {long ? "≤" : "≥"} {(q.liqYes * 100).toFixed(1)}%
              </span>
            </motion.div>
          </div>
        </div>

        {/* ---- ticket */}
        <div
          onPointerDown={() => setTouched(true)}
          onKeyDown={() => setTouched(true)}
          className="border-t border-white/[0.07] bg-white/[0.015] p-5 text-left sm:p-6 lg:border-l lg:border-t-0"
        >
          <div className="relative grid grid-cols-2 rounded-full bg-white/[0.06] p-1" role="group" aria-label="Side">
            {(["long", "short"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={side === s}
                onClick={() => setSide(s)}
                className="relative h-10 rounded-full text-sm font-semibold"
              >
                {side === s && (
                  <motion.span
                    layoutId="ls-side"
                    className={`absolute inset-0 rounded-full ${s === "long" ? "bg-long" : "bg-short"}`}
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  />
                )}
                <span className={`relative transition-colors duration-200 ${side === s ? "text-bg" : "text-dim"}`}>
                  {s === "long" ? "Long · buys YES" : "Short · buys NO"}
                </span>
              </button>
            ))}
          </div>

          <div className="mt-6 flex items-baseline justify-between">
            <label htmlFor="ls-lev" className="text-[13px] font-medium text-dim">
              Leverage
            </label>
            <span className="num text-[30px] font-medium leading-none tracking-tight">
              <NumberFlow value={lev} format={ONE_DP} suffix="x" />
            </span>
          </div>
          <input
            id="ls-lev"
            type="range"
            min={2}
            max={5}
            step={0.5}
            value={lev}
            onChange={(e) => {
              setTouched(true);
              setLev(Number(e.target.value));
            }}
            className="ls-range mt-4"
            style={{ "--tone": tone, "--fill": `${((lev - 2) / 3) * 100}%` } as CSSProperties}
          />
          <div className="num mt-2.5 flex justify-between text-[12px] text-faint" aria-hidden="true">
            <span>2x</span>
            <span>3x</span>
            <span>4x</span>
            <span>5x</span>
          </div>

          <dl className="mt-5 divide-y divide-white/[0.06] text-sm">
            <Row label="Collateral">
              <NumberFlow value={COLLATERAL} format={TWO_DP} /> <span className="text-faint">mUSDC</span>
            </Row>
            <Row label="Borrowed from the pool">
              <NumberFlow value={q.debt} format={TWO_DP} />
            </Row>
            <Row label="Position size">
              <NumberFlow value={q.size} format={TWO_DP} />
            </Row>
            <Row label={`Liquidated if YES ${long ? "falls to" : "rises to"}`}>
              <span className={long ? "text-long" : "text-short"}>
                <NumberFlow value={q.liqYes * 100} format={ONE_DP} suffix="%" />
              </span>
            </Row>
            <Row label="pm-AMM fees, in and out">
              <NumberFlow value={q.fees} format={TWO_DP} />
            </Row>
            <Row label={`If ${winner} wins`}>
              <span className="text-long">
                <NumberFlow value={q.win} format={TWO_DP} prefix="+" />
              </span>{" "}
              <span className="text-faint">vs +{q.winAt1x.toFixed(2)} at 1x</span>
            </Row>
          </dl>

          <Link
            href="/markets"
            className={`mt-5 flex h-12 items-center justify-center gap-2 rounded-full text-[15px] font-semibold text-bg transition-transform duration-300 hover:-translate-y-0.5 active:scale-[0.98] ${
              long ? "bg-long" : "bg-short"
            }`}
          >
            Open a {side} in the app
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
          <p className="mt-3 text-[12px] leading-relaxed text-faint">
            Example at a fixed price, before price impact. The ticket in the app quotes the pm-AMM curve.
          </p>
        </div>
      </div>
    </div>
  );
}

function Price({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <div>
      <p className="text-[13px] text-dim">{label}</p>
      <p className={`num mt-1 text-[24px] font-medium tracking-tight sm:text-[28px] ${className}`}>{(value * 100).toFixed(1)}%</p>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-dim">{label}</dt>
      <dd className="num text-right text-ink">{children}</dd>
    </div>
  );
}
