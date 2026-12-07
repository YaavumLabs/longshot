/**
 * Shape of the JSON served at NEXT_PUBLIC_STATS_URL (written by the bots).
 * Amounts are human mUSDC (not raw). Every field is optional: missing → "—".
 *
 * {
 *   "updatedAt": "2026-12-08T12:00:00Z",
 *   "human": { "users": 42, "trades": 310, "volume": 18250.5, "pmAmmFees": 365.01 },
 *   "bot":   { "users": 3,  "trades": 920, "volume": 51000,   "pmAmmFees": 1020 }
 * }
 */
export interface StatsBucket {
  users?: number;
  trades?: number;
  /** Notional traded through pm-AMM, mUSDC. */
  volume?: number;
  /** 2% swap fees paid to pm-AMM, mUSDC. */
  pmAmmFees?: number;
}

export interface StatsPayload {
  updatedAt?: string;
  human?: StatsBucket;
  bot?: StatsBucket;
}

export function parseStats(json: unknown): StatsPayload {
  if (!json || typeof json !== "object") return {};
  const o = json as Record<string, unknown>;
  const bucket = (v: unknown): StatsBucket | undefined => {
    if (!v || typeof v !== "object") return undefined;
    const b = v as Record<string, unknown>;
    const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
    return { users: n(b.users), trades: n(b.trades), volume: n(b.volume), pmAmmFees: n(b.pmAmmFees) };
  };
  return {
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : undefined,
    human: bucket(o.human),
    bot: bucket(o.bot),
  };
}
