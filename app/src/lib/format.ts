/** Display helpers. Raw amounts are 6-dp integers (1_000_000 = 1 mUSDC). */

const nf = (min: number, max: number) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: min, maximumFractionDigits: max });
const nf2 = nf(2, 2);
const nf0 = nf(0, 0);

export const RAW = 1_000_000;

export function fmtUsdc(raw: number | null | undefined, dp = 2): string {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return "—";
  return (dp === 2 ? nf2 : nf(dp, dp)).format(raw / RAW);
}

export function fmtSignedUsdc(raw: number | null | undefined, dp = 2): string {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return "—";
  const s = fmtUsdc(Math.abs(raw), dp);
  return raw > 0 ? `+${s}` : raw < 0 ? `−${s}` : s;
}

/** Human number (already in units), e.g. a balance. */
export function fmtNum(x: number | null | undefined, dp = 2): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  return dp === 0 ? nf0.format(x) : nf(dp, dp).format(x);
}

/** 0.6363 → "63.6%". */
export function fmtPct(x: number | null | undefined, dp = 1): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  return `${(x * 100).toFixed(dp)}%`;
}

export function fmtSignedPct(x: number | null | undefined, dp = 1): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  const s = `${Math.abs(x * 100).toFixed(dp)}%`;
  return x > 0 ? `+${s}` : x < 0 ? `−${s}` : s;
}

/** Price as cents-like decimal: 0.6363 → "0.636". */
export function fmtPrice(x: number | null | undefined, dp = 3): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "—";
  return x.toFixed(dp);
}

export function shortAddr(a: string, n = 4): string {
  return a.length <= n * 2 + 1 ? a : `${a.slice(0, n)}…${a.slice(-n)}`;
}

/** Unix seconds → "Dec 8, 18:00 UTC". */
export function fmtUtcDateTime(ts: number): string {
  const d = new Date(ts * 1000);
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${date}, ${time} UTC`;
}

/** 93784 → "1d 2h", 5400 → "1h 30m", 75 → "1m 15s". */
export function fmtTimeLeft(secs: number | null | undefined): string {
  if (secs === null || secs === undefined || !Number.isFinite(secs)) return "—";
  if (secs <= 0) return "expired";
  const d = Math.floor(secs / 86_400);
  const h = Math.floor((secs % 86_400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

/** "12.5" (mUSDC) → 12_500_000 raw. Invalid → 0. */
export function toRawUsdc(human: string | number): number {
  const n = typeof human === "number" ? human : Number(human.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * RAW) : 0;
}

/** The error text as thrown, for matching on program error names. */
export function rawError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** True when a swap missed its minimum output because the price moved. */
export function isSlippage(e: unknown): boolean {
  return /SlippageExceeded|Slippage tolerance exceeded/i.test(rawError(e));
}

/** An error as a sentence a trader can act on. Anchor errors are cut down to their message. */
export function errorMessage(e: unknown): string {
  const raw = rawError(e);
  if (isSlippage(e)) return "The price moved before the trade landed. Try again.";
  const anchor = /Error Message: (.+?)\.?\s*$/.exec(raw);
  return anchor ? `${anchor[1]}.` : raw;
}
