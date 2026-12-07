/**
 * Longshot PDAs. Seeds must match programs/longshot (Anchor):
 *   config         ["config"]
 *   pool           ["pool"]
 *   authority      ["authority"]            signs the pm-AMM CPIs, owns the token accounts
 *   perp market    ["perp_market", pmMarket]
 *   position       ["position", perpMarket, owner, positionId (u64 LE, 8 bytes)]
 */
import { BN } from "@anchor-lang/core";
import { PublicKey } from "@solana/web3.js";

export const SEEDS = {
  CONFIG: "config",
  POOL: "pool",
  AUTHORITY: "authority",
  PERP_MARKET: "perp_market",
  POSITION: "position",
} as const;

const enc = (s: string) => new TextEncoder().encode(s);

/**
 * u64 little-endian, 8 bytes. Uses BN instead of Buffer.writeBigUInt64LE,
 * which the browser Buffer polyfill does not implement.
 */
export function u64Le(id: number | bigint | BN): Uint8Array {
  const bn = BN.isBN(id) ? id : new BN(id.toString());
  return Uint8Array.from(bn.toArray("le", 8));
}

export function configPda(programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([enc(SEEDS.CONFIG)], programId)[0];
}

export function poolPda(programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([enc(SEEDS.POOL)], programId)[0];
}

export function authorityPda(programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([enc(SEEDS.AUTHORITY)], programId)[0];
}

export function perpMarketPda(programId: PublicKey, pmMarket: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([enc(SEEDS.PERP_MARKET), pmMarket.toBytes()], programId)[0];
}

export function positionPda(
  programId: PublicKey,
  perpMarket: PublicKey,
  owner: PublicKey,
  positionId: number | bigint | BN,
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [enc(SEEDS.POSITION), perpMarket.toBytes(), owner.toBytes(), u64Le(positionId)],
    programId,
  )[0];
}
