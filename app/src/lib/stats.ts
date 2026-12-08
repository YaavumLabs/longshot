/**
 * Shape of the JSON served at NEXT_PUBLIC_STATS_URL (written by the bots).
 * Amounts are human mUSDC (not raw). Every field is optional: missing → "—".
 *
 * {
 *   "updatedAt": "2026-12-08T12:00:00Z",
 *   "human": { "users": 42, "trades": 310, "volume": 18250.5, "pmAmmFees": 365.01 },
 *   "team":  { "wallets": 5, "trades": 17, "volume": 52.07,   "pmAmmFees": 1.05 },
 *   "bot":   { "users": 3,  "trades": 920, "volume": 51000,   "pmAmmFees": 1020 }
 * }
 *
 * human = Longshot positions from wallets outside the team. team = builder and test wallets
 * (end-to-end checks). bot = the Fair-Value Vault's own swaps on the pm-AMM, not Longshot positions.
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
  team?: StatsBucket;
  bot?: StatsBucket;
}

export function parseStats(json: unknown): StatsPayload {
  if (!json || typeof json !== "object") return {};
  const o = json as Record<string, unknown>;
  const bucket = (v: unknown): StatsBucket | undefined => {
    if (!v || typeof v !== "object") return undefined;
    const b = v as Record<string, unknown>;
    const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
    // The team bucket counts "wallets" where the others count "users".
    return { users: n(b.users) ?? n(b.wallets), trades: n(b.trades), volume: n(b.volume), pmAmmFees: n(b.pmAmmFees) };
  };
  return {
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : undefined,
    human: bucket(o.human),
    team: bucket(o.team),
    bot: bucket(o.bot),
  };
}
