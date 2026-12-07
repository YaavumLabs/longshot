"use client";
import { useSyncExternalStore } from "react";

/** Client-side YES price samples per market (pm-AMM has no price history API). */
export interface Sample {
  /** Unix ms. */
  t: number;
  /** YES price 0..1. */
  p: number;
}

const MAX_SAMPLES = 480; // 2 h at 15 s
const MAX_AGE_MS = 24 * 3600 * 1000;
const EMPTY: Sample[] = [];
const cache = new Map<string, Sample[]>();
const listeners = new Set<() => void>();
const storageKey = (pm: string) => `longshot:samples:${pm}`;

function load(pm: string): Sample[] {
  try {
    const raw = localStorage.getItem(storageKey(pm));
    if (!raw) return EMPTY;
    const arr = JSON.parse(raw) as Sample[];
    const cutoff = Date.now() - MAX_AGE_MS;
    return Array.isArray(arr) ? arr.filter((s) => s && s.t > cutoff && Number.isFinite(s.p)) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function read(pm: string): Sample[] {
  let s = cache.get(pm);
  if (!s) {
    s = load(pm);
    cache.set(pm, s);
  }
  return s;
}

export function addSample(pm: string, t: number, p: number) {
  const prev = read(pm);
  const last = prev[prev.length - 1];
  if (last && last.t >= t) return;
  const next = [...prev, { t, p }].slice(-MAX_SAMPLES);
  cache.set(pm, next);
  try {
    localStorage.setItem(storageKey(pm), JSON.stringify(next));
  } catch {
    // storage full / blocked: keep in memory only
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function usePriceSamples(pm: string): Sample[] {
  return useSyncExternalStore(
    subscribe,
    () => read(pm),
    () => EMPTY,
  );
}
