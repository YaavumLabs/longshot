"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useNow } from "@/hooks/use-now";

/** "Live · 12s ago" indicator for polled data. */
export function LiveBadge({ updatedAt, error }: { updatedAt: number | null; error: string | null }) {
  const now = useNow();
  const age = updatedAt && now ? Math.max(0, now - Math.floor(updatedAt / 1000)) : null;
  if (error) {
    return (
      <span className="flex items-center gap-1.5 text-[13px] text-short" title={error}>
        <span className="h-1.5 w-1.5 rounded-full bg-short" aria-hidden="true" />
        RPC error, retrying
      </span>
    );
  }
  return (
    <span className="num flex items-center gap-1.5 text-[13px] text-faint">
      <span className={`h-1.5 w-1.5 rounded-full ${updatedAt ? "live-dot bg-long" : "bg-faint"}`} aria-hidden="true" />
      {age === null ? "Connecting" : `Live · ${age}s ago`}
    </span>
  );
}

export function Panel({
  title,
  right,
  children,
  className = "",
}: {
  title?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-lg border border-line bg-panel ${className}`}>
      {(title || right) && (
        <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          {typeof title === "string" ? <h2 className="text-sm font-medium text-ink">{title}</h2> : title}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Row({
  label,
  value,
  hint,
  tooltip,
  tone,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tooltip?: string;
  tone?: "long" | "short" | "accent" | "dim";
}) {
  const color =
    tone === "long" ? "text-long" : tone === "short" ? "text-short" : tone === "accent" ? "text-accent" : tone === "dim" ? "text-dim" : "text-ink";
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="text-[13px] text-dim">
        {tooltip ? <Help label={label} text={tooltip} /> : label}
        {hint && <span className="ml-1 text-faint">{hint}</span>}
      </span>
      <span className={`num text-right text-sm ${color}`}>{value}</span>
    </div>
  );
}

export function Notice({ children, tone = "accent" }: { children: ReactNode; tone?: "accent" | "short" | "dim" }) {
  const cls =
    tone === "short"
      ? "border-short/30 bg-short-deep/30 text-ink"
      : tone === "dim"
        ? "border-line bg-panel-2 text-dim"
        : "border-accent/30 bg-accent-deep/30 text-ink";
  const bar = tone === "short" ? "bg-short" : tone === "dim" ? "bg-line-strong" : "bg-accent";
  return (
    <div className={`relative overflow-hidden rounded-md border py-2.5 pr-3 pl-4 text-[13px] leading-relaxed ${cls}`}>
      <span className={`absolute inset-y-0 left-0 w-0.5 ${bar}`} aria-hidden="true" />
      {children}
    </div>
  );
}

export function Help({ label, text }: { label: ReactNode; text: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-block">
      <button
        type="button"
        className="cursor-help underline decoration-line-strong decoration-dotted underline-offset-4 hover:decoration-dim"
        aria-describedby={open ? id : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
        onPointerEnter={() => setOpen(true)}
        onPointerLeave={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
      >
        {label}
      </button>
      {open && (
        <span
          role="tooltip"
          id={id}
          className="absolute bottom-full left-0 z-20 mb-2 w-56 rounded-md border border-line-strong bg-panel-3 p-2.5 text-[13px] leading-snug text-ink shadow-xl shadow-black/50"
        >
          {text}
        </span>
      )}
    </span>
  );
}

type Tone = "neutral" | "long" | "short" | "accent";
const indicatorTone: Record<Tone, string> = {
  neutral: "bg-panel-3 border-line-strong",
  long: "bg-long-deep border-long/40",
  short: "bg-short-deep border-short/40",
  accent: "bg-accent-deep border-accent/40",
};
const activeText: Record<Tone, string> = {
  neutral: "text-ink",
  long: "text-long",
  short: "text-short",
  accent: "text-accent",
};

/**
 * Segmented control with one indicator that slides to the chosen option
 * (the Motion Primitives "animated background" pattern; 240ms travel curve).
 */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  size = "md",
  className = "",
}: {
  value: T;
  options: { value: T; label: ReactNode; tone?: Tone; disabled?: boolean }[];
  onChange: (v: T) => void;
  label: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  const h = size === "lg" ? "h-11 text-[15px]" : size === "sm" ? "h-8 text-[13px]" : "h-9 text-sm";
  return (
    <div role="group" aria-label={label} className={`flex rounded-md border border-line bg-bg p-0.5 ${className}`}>
      {options.map((o) => {
        const on = o.value === value;
        const tone = o.tone ?? "neutral";
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={`relative isolate flex flex-1 items-center justify-center gap-1.5 rounded-sm px-3 font-medium whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${h} ${
              on ? activeText[tone] : "text-dim hover:text-ink"
            }`}
          >
            {on && (
              <motion.span
                layoutId={`seg-${id}`}
                aria-hidden="true"
                className={`absolute inset-0 -z-10 rounded-sm border ${indicatorTone[tone]}`}
                transition={reduce ? { duration: 0 } : { type: "tween", duration: 0.24, ease: [0.65, 0, 0.35, 1] }}
              />
            )}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The signature visual: a 0-100% track with the pool's YES price as a bar and
 * fair value as an amber tick. The space between them is hatched: that is the
 * mispricing a trader can take.
 */
export function OddsBar({ price, fair, className = "" }: { price: number | null | undefined; fair: number | null | undefined; className?: string }) {
  const p = price == null ? null : Math.min(1, Math.max(0, price));
  const f = fair == null ? null : Math.min(1, Math.max(0, fair));
  const lo = p !== null && f !== null ? Math.min(p, f) : null;
  const hi = p !== null && f !== null ? Math.max(p, f) : null;
  const cheap = p !== null && f !== null && f > p;
  return (
    <div className={`relative h-2 w-full rounded-xs bg-line ${className}`} aria-hidden="true">
      {[0.25, 0.5, 0.75].map((t) => (
        <span key={t} className="absolute inset-y-0 w-px bg-bg/80" style={{ left: `${t * 100}%` }} />
      ))}
      {p !== null && (
        <span
          className="absolute inset-y-0 left-0 rounded-l-xs bg-long/80 transition-[width] duration-700 ease-(--ease-ui)"
          style={{ width: `${p * 100}%` }}
        />
      )}
      {lo !== null && hi !== null && hi - lo > 0.002 && (
        <span
          className={`hatch absolute inset-y-0 transition-[left,width] duration-700 ease-(--ease-ui) ${cheap ? "text-long/45" : "text-short/60"}`}
          style={{ left: `${lo * 100}%`, width: `${(hi - lo) * 100}%` }}
        />
      )}
      {f !== null && (
        <span
          className="absolute -inset-y-1 w-0.5 rounded-full bg-accent transition-[left] duration-700 ease-(--ease-ui)"
          style={{ left: `calc(${f * 100}% - 1px)` }}
        />
      )}
    </div>
  );
}

/** Gap chip: fair minus YES price in percentage points. */
export function GapChip({ price, fair }: { price: number | null | undefined; fair: number | null | undefined }) {
  if (price == null || fair == null) return <span className="num text-sm text-faint">—</span>;
  const gap = (fair - price) * 100;
  const flat = Math.abs(gap) < 0.5;
  const cls = flat
    ? "border-line text-dim"
    : gap > 0
      ? "border-long/30 bg-long-deep/50 text-long"
      : "border-short/30 bg-short-deep/50 text-short";
  return (
    <span className={`num inline-flex h-6 items-center rounded-sm border px-1.5 text-[13px] ${cls}`}>
      {gap > 0 ? "+" : gap < 0 ? "−" : ""}
      {Math.abs(gap).toFixed(1)} pp
    </span>
  );
}

/** Wraps a live number and flashes its ground green or red when it moves. */
export function Tick({ value, children, className = "" }: { value: number | null | undefined; children: ReactNode; className?: string }) {
  const prev = useRef(value);
  const [dir, setDir] = useState<"up" | "down" | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const before = prev.current;
    prev.current = value;
    if (before == null || value == null || before === value) return;
    setDir(value > before ? "up" : "down");
    setN((k) => k + 1);
  }, [value]);
  return (
    <span key={n} className={`-mx-1 rounded-xs px-1 ${dir === "up" ? "tick-up" : dir === "down" ? "tick-down" : ""} ${className}`}>
      {children}
    </span>
  );
}

/** One figure in a stat strip. */
export function Stat({ label, value, tone, sub }: { label: ReactNode; value: ReactNode; tone?: "long" | "short" | "accent"; sub?: ReactNode }) {
  const color = tone === "long" ? "text-long" : tone === "short" ? "text-short" : tone === "accent" ? "text-accent" : "text-ink";
  return (
    <div className="min-w-max px-4 first:pl-0 last:pr-0">
      <div className="label">{label}</div>
      <div className={`num mt-0.5 text-lg font-medium ${color}`}>{value}</div>
      {sub && <div className="num text-[13px] text-faint">{sub}</div>}
    </div>
  );
}

export function Arrow() {
  return (
    <svg className="m-arrow" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
