import { PublicKey } from "@solana/web3.js";

/** Public devnet RPC. Rate-limits hard: poll >= 15 s and batch reads. */
export const DEFAULT_RPC_URL = "https://api.devnet.solana.com";

// NEXT_PUBLIC_* values are inlined at build time, so they must be read with
// the literal `process.env.NEXT_PUBLIC_X` expression (no dynamic lookup).
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || DEFAULT_RPC_URL;
export const LONGSHOT_PROGRAM_ID_STR = process.env.NEXT_PUBLIC_LONGSHOT_PROGRAM_ID || "";
export const STATS_URL = process.env.NEXT_PUBLIC_STATS_URL || "";

/** pm-AMM program on devnet (same id on mainnet). */
export const PM_AMM_PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
/** Mock USDC (mUSDC) on devnet, 6 decimals. */
export const USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
export const USDC_DECIMALS = 6;

/** Polling interval for chain reads. Never go below 15 s on the public RPC. */
export const POLL_MS = 15_000;
/** Positions use getProgramAccounts (heavier), so poll them less often. */
export const POSITIONS_POLL_MS = 30_000;

/** Longshot program id, or null when the env var is missing / invalid. */
export function longshotProgramId(): PublicKey | null {
  if (!LONGSHOT_PROGRAM_ID_STR) return null;
  try {
    return new PublicKey(LONGSHOT_PROGRAM_ID_STR);
  } catch {
    return null;
  }
}

export const CLUSTER = "devnet" as const;
