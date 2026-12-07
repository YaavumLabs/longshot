"use client";
import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/** One motion policy for the page: transforms are skipped for people who ask for reduced motion. */
export function LandingShell({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
