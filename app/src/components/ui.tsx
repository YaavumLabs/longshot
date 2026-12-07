"use client";
import type { ReactNode } from "react";
import { useNow } from "@/hooks/use-now";

/** "LIVE · 12s ago" indicator for polled data. */
export function LiveBadge({ updatedAt, error }: { updatedAt: number | null; error: string | null }) {
  const now = useNow();
  const age = updatedAt && now ? Math.max(0, now - Math.floor(updatedAt / 1000)) : null;
  if (error) {
    return (
      <span className="flex items-center gap-1.5 text-[11px] text-short" title={error}>
        <span className="h-1.5 w-1.5 rounded-full bg-short" aria-hidden="true" />
        RPC error · retrying
      </span>
    );
  }
  return (
    <span className="num flex items-center gap-1.5 text-[11px] text-faint">
      <span
        className={`h-1.5 w-1.5 rounded-full ${updatedAt ? "live-dot bg-long" : "bg-faint"}`}
        aria-hidden="true"
      />
      {age === null ? "connecting" : `live · ${age}s ago`}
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
    <section className={`rounded-xl border border-line bg-panel ${className}`}>
      {(title || right) && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="text-sm font-medium text-ink">{title}</h2>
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
  tone,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "long" | "short" | "accent" | "dim";
}) {
  const color =
    tone === "long" ? "text-long" : tone === "short" ? "text-short" : tone === "accent" ? "text-accent" : tone === "dim" ? "text-dim" : "text-ink";
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="text-xs text-dim">
        {label}
        {hint && <span className="ml-1 text-faint">{hint}</span>}
      </span>
      <span className={`num text-right text-sm ${color}`}>{value}</span>
    </div>
  );
}

export function Notice({ children, tone = "accent" }: { children: ReactNode; tone?: "accent" | "short" | "dim" }) {
  const cls =
    tone === "short"
      ? "border-short/30 bg-short-deep/40 text-short"
      : tone === "dim"
        ? "border-line bg-panel-2 text-dim"
        : "border-accent/30 bg-accent-deep/40 text-accent";
  return <div className={`rounded-md border px-3 py-2 text-xs leading-relaxed ${cls}`}>{children}</div>;
}
