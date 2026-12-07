"use client";
import Link from "next/link";
import { motion } from "motion/react";
import type { PointerEvent, ReactNode } from "react";

export const GITHUB = "https://github.com/YaavumLabs/longshot";
export const EASE = [0.22, 1, 0.36, 1] as const;

/** Rises into place the first time it scrolls into view. */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 26,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y, filter: "blur(10px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "0px 0px -12% 0px" }}
      transition={{ duration: 0.9, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/** Glass card. The spotlight and the border glow follow the cursor (see .ls-card). */
export function Card({
  children,
  className = "",
  hover = true,
}: {
  children: ReactNode;
  className?: string;
  hover?: boolean;
}) {
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  return (
    <div onPointerMove={hover ? onMove : undefined} className={`ls-card ${hover ? "ls-card--hover" : ""} ${className}`}>
      {children}
    </div>
  );
}

function ArrowSvg() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Pill button. The primary one carries the arrow badge; both swap the arrow on hover. */
export function Cta({
  href,
  children,
  variant = "primary",
  size = "md",
  external,
  arrow = true,
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "ghost";
  size?: "sm" | "md";
  external?: boolean;
  arrow?: boolean;
}) {
  const cls = `ls-btn ls-btn--${variant} ${size === "sm" ? "ls-btn--sm" : ""}`;
  const inner = (
    <>
      <span>{children}</span>
      {arrow && (
        <span className="ls-arrow" aria-hidden="true">
          <ArrowSvg />
          <ArrowSvg />
        </span>
      )}
    </>
  );
  if (external || href.startsWith("#")) {
    return (
      <a className={cls} href={href} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
        {inner}
      </a>
    );
  }
  return (
    <Link className={cls} href={href}>
      {inner}
    </Link>
  );
}

export function Eyebrow({ index, children }: { index: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-[13px] font-medium text-dim">
      <span className="num text-accent">{index}</span>
      <span className="h-px w-8 bg-white/15" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

export function SectionHead({
  index,
  eyebrow,
  title,
  lead,
  center,
}: {
  index: string;
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  center?: boolean;
}) {
  return (
    <Reveal className={center ? "mx-auto flex max-w-[760px] flex-col items-center text-center" : "max-w-[760px]"}>
      <Eyebrow index={index}>{eyebrow}</Eyebrow>
      <h2 className="ls-display mt-5 text-[clamp(38px,5.4vw,72px)]">{title}</h2>
      {lead && <p className="mt-5 max-w-[600px] text-[17px] leading-relaxed text-dim sm:text-lg">{lead}</p>}
    </Reveal>
  );
}

/** A long-odds arrow breaking out of its box. */
export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="6" stroke="rgba(255,255,255,0.22)" />
      <path d="M6 17 L11 12 L13.5 14.5 L19 7" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 7 H19 V11" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function GithubIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
    </svg>
  );
}
