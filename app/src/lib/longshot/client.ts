/**
 * Longshot program client (Anchor).
 *
 * The IDL is loaded from `./idl/longshot.json` IF that file exists. Until the
 * program is built, every call throws IDL_MISSING_MESSAGE and the UI shows the
 * ticket with the submit button disabled.
 *
 *   cp target/idl/longshot.json app/src/lib/longshot/idl/longshot.json
 *
 * Accounts are passed explicitly per instruction, matching the program's
 * `#[derive(Accounts)]` structs (programs/longshot/src/instructions/*.rs).
 * Swaps go through the nested `pm` composite (PmTrade in pm.rs).
 */
import {
  AnchorProvider,
  BN,
  Program,
  type Idl,
} from "@anchor-lang/core";
import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  type Transaction,
  type TransactionInstruction,
  type VersionedTransaction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  PROTOCOL_DAO,
  deriveMarketVault,
  deriveNoMint,
  deriveYesMint,
  randomU48,
  type MarketAccount,
} from "@pm-amm/sdk";
import { PM_AMM_PROGRAM_ID, USDC_MINT, longshotProgramId } from "@/config/env";
import type { Side } from "./math";
import { authorityPda, configPda, perpMarketPda, poolPda, positionPda } from "./pdas";

export const IDL_MISSING_MESSAGE =
  "Longshot IDL not generated yet: run anchor build and copy target/idl/longshot.json here";
export const PROGRAM_ID_MISSING_MESSAGE =
  "NEXT_PUBLIC_LONGSHOT_PROGRAM_ID is not set (or invalid): add the deployed Longshot program id to app/.env.local";

/** The pm-AMM swap inside the CPI is heavy; same budget the pm-AMM SDK uses for swaps. */
const CU_LIMIT = 1_400_000;

// ---- IDL / program ----------------------------------------------------------

let idlPromise: Promise<Idl> | null = null;

/**
 * Turbopack's `import.meta.glob` maps the files that exist at build time, so
 * a missing IDL is `{}` here instead of a build error. After copying the IDL
 * in, restart `next dev` / rebuild so it is picked up.
 */
const IDL_FILES = import.meta.glob("./idl/longshot.json");

function importIdlFile(): Promise<unknown> {
  const load = IDL_FILES["./idl/longshot.json"];
  return load ? load() : Promise.reject(new Error(IDL_MISSING_MESSAGE));
}

export function loadLongshotIdl(): Promise<Idl> {
  if (!idlPromise) {
    idlPromise = importIdlFile()
      .then((mod) => {
        const idl = ((mod as { default?: unknown }).default ?? mod) as Idl;
        if (!idl || !Array.isArray(idl.instructions)) throw new Error("invalid IDL");
        return idl;
      })
      .catch(() => {
        idlPromise = null;
        throw new Error(IDL_MISSING_MESSAGE);
      });
  }
  return idlPromise;
}

export function requireProgramId(): PublicKey {
  const id = longshotProgramId();
  if (!id) throw new Error(PROGRAM_ID_MISSING_MESSAGE);
  return id;
}

export type LongshotStatus = { ready: true; programId: PublicKey } | { ready: false; reason: string };

/** Is the client usable (IDL present + program id configured)? Never throws. */
export async function getLongshotStatus(): Promise<LongshotStatus> {
  try {
    await loadLongshotIdl();
    return { ready: true, programId: requireProgramId() };
  } catch (e) {
    return { ready: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

/** The provider's wallet interface (the exported `Wallet` is the Node-only NodeWallet). */
type AnchorWallet = ConstructorParameters<typeof AnchorProvider>[1];

/** Wallet that can only read (fetching accounts needs a provider, not a signer). */
function readOnlyWallet(): AnchorWallet {
  const fail = async (): Promise<never> => {
    throw new Error("read-only Longshot client: connect a wallet to sign");
  };
  return {
    publicKey: PublicKey.default,
    signTransaction: fail as <T extends Transaction | VersionedTransaction>(tx: T) => Promise<T>,
    signAllTransactions: fail as <T extends Transaction | VersionedTransaction>(txs: T[]) => Promise<T[]>,
  };
}

export async function getLongshotProgram(
  connectionOrProvider: Connection | AnchorProvider,
): Promise<Program> {
  const programId = requireProgramId();
  const idl = await loadLongshotIdl();
  const provider =
    connectionOrProvider instanceof AnchorProvider
      ? connectionOrProvider
      : new AnchorProvider(connectionOrProvider, readOnlyWallet(), { commitment: "confirmed" });
  return new Program({ ...idl, address: programId.toBase58() } as Idl, provider);
}

// ---- decoded accounts -------------------------------------------------------

export interface PerpMarket {
  publicKey: PublicKey;
  pmMarket: PublicKey;
  yesMint: PublicKey;
  noMint: PublicKey;
  startTs: number;
  endTs: number;
  /** TWAP of the YES price, 0..1 (on-chain 1e6 = 1.0). */
  twap: number;
  lastSpot: number;
  lastUpdateTs: number;
  /** Raw 6-dp. */
  longNotional: number;
  shortNotional: number;
  /** 0 active, 1 settled. */
  status: number;
  winningSide: number;
}

export interface Position {
  publicKey: PublicKey;
  owner: PublicKey;
  perpMarket: PublicKey;
  positionId: string;
  side: Side;
  /** Raw 6-dp amounts. */
  collateral: number;
  debt: number;
  tokens: number;
  /** Side price at entry, 0..1 (on-chain 1e6 = 1.0). */
  entryPrice: number;
  openedAt: number;
}

type Num = BN | number | bigint | string;
const toNum = (v: unknown): number => {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "bigint") return Number(v);
  if (BN.isBN(v)) return Number((v as BN).toString());
  return Number(String(v));
};
const toStr = (v: unknown): string => (BN.isBN(v) ? (v as BN).toString() : String(v ?? ""));

/** Accepts `0 | 1` (u8) or an Anchor enum `{ long: {} }` / `{ short: {} }`. */
function decodeSide(v: unknown): Side {
  if (typeof v === "number") return v === 1 ? "short" : "long";
  if (v && typeof v === "object") return "short" in (v as object) ? "short" : "long";
  return "long";
}

/** Spec says u8; tolerate an Anchor enum too (`{ settled: {} }` → 1). */
const ENUM_INDEX: Record<string, number> = { active: 0, settled: 1, none: 0, yes: 1, no: 2, long: 0, short: 1 };
function decodeEnumIndex(v: unknown): number {
  if (v && typeof v === "object" && !BN.isBN(v)) {
    const k = Object.keys(v as object)[0]?.toLowerCase() ?? "";
    return ENUM_INDEX[k] ?? 0;
  }
  return toNum(v);
}

function decodePerpMarket(publicKey: PublicKey, a: Record<string, unknown>): PerpMarket {
  return {
    publicKey,
    pmMarket: a.pmMarket as PublicKey,
    yesMint: a.yesMint as PublicKey,
    noMint: a.noMint as PublicKey,
    startTs: toNum(a.startTs),
    endTs: toNum(a.endTs),
    twap: toNum(a.twap) / 1_000_000,
    lastSpot: toNum(a.lastSpot) / 1_000_000,
    lastUpdateTs: toNum(a.lastUpdateTs),
    longNotional: toNum(a.longNotional),
    shortNotional: toNum(a.shortNotional),
    status: decodeEnumIndex(a.status),
    winningSide: decodeEnumIndex(a.winningSide),
  };
}

function decodePosition(publicKey: PublicKey, a: Record<string, unknown>): Position {
  return {
    publicKey,
    owner: a.owner as PublicKey,
    perpMarket: a.perpMarket as PublicKey,
    positionId: toStr(a.positionId),
    side: decodeSide(a.side),
    collateral: toNum(a.collateral),
    debt: toNum(a.debt),
    tokens: toNum(a.tokens),
    entryPrice: toNum(a.entryPrice) / 1_000_000,
    openedAt: toNum(a.openedAt),
  };
}

interface AccountClient {
  fetchNullable(a: PublicKey): Promise<Record<string, unknown> | null>;
  fetchMultiple(a: PublicKey[]): Promise<(Record<string, unknown> | null)[]>;
  all(filters?: unknown[]): Promise<{ publicKey: PublicKey; account: Record<string, unknown> }[]>;
}
function accountClient(program: Program, name: "perpMarket" | "position"): AccountClient {
  const ns = program.account as unknown as Record<string, AccountClient | undefined>;
  const c = ns[name];
  if (!c) throw new Error(`Longshot IDL has no "${name}" account`);
  return c;
}

export async function fetchPerpMarket(connection: Connection, pmMarket: PublicKey): Promise<PerpMarket | null> {
  const program = await getLongshotProgram(connection);
  const pda = perpMarketPda(program.programId, pmMarket);
  const a = await accountClient(program, "perpMarket").fetchNullable(pda);
  return a ? decodePerpMarket(pda, a) : null;
}

/** Many perp markets in one RPC call (null where not initialized). */
export async function fetchPerpMarkets(
  connection: Connection,
  pmMarkets: PublicKey[],
): Promise<(PerpMarket | null)[]> {
  const program = await getLongshotProgram(connection);
  const pdas = pmMarkets.map((m) => perpMarketPda(program.programId, m));
  const accs = await accountClient(program, "perpMarket").fetchMultiple(pdas);
  return accs.map((a, i) => (a ? decodePerpMarket(pdas[i], a) : null));
}

export async function fetchPosition(connection: Connection, position: PublicKey): Promise<Position | null> {
  const program = await getLongshotProgram(connection);
  const a = await accountClient(program, "position").fetchNullable(position);
  return a ? decodePosition(position, a) : null;
}

/**
 * All positions of `owner` (optionally on one perp market). One
 * getProgramAccounts call with memcmp filters: Position starts with
 * discriminator (8) | owner (32) | perpMarket (32).
 */
export async function fetchPositions(
  connection: Connection,
  owner: PublicKey,
  perpMarket?: PublicKey,
): Promise<Position[]> {
  const program = await getLongshotProgram(connection);
  const filters: unknown[] = [{ memcmp: { offset: 8, bytes: owner.toBase58() } }];
  if (perpMarket) filters.push({ memcmp: { offset: 40, bytes: perpMarket.toBase58() } });
  const rows = await accountClient(program, "position").all(filters);
  return rows
    .map((r) => decodePosition(r.publicKey, r.account))
    .sort((a, b) => b.openedAt - a.openedAt);
}

// ---- account resolution -----------------------------------------------------

const ata = (mint: PublicKey, owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true);

/**
 * Accounts of the program's `pm` composite: everything the CPI into the
 * pm-AMM `swap` needs. Mirrors `PmTrade` in programs/longshot/src/pm.rs.
 */
function pmTradeAccounts(programId: PublicKey, pmMarket: PublicKey, creator: PublicKey) {
  const authority = authorityPda(programId);
  const yesMint = deriveYesMint(PM_AMM_PROGRAM_ID, pmMarket);
  const noMint = deriveNoMint(PM_AMM_PROGRAM_ID, pmMarket);
  return {
    authority,
    pmMarket,
    collateralMint: USDC_MINT,
    yesMint,
    noMint,
    pmVault: deriveMarketVault(PM_AMM_PROGRAM_ID, pmMarket),
    poolVault: ata(USDC_MINT, authority),
    custodyYes: ata(yesMint, authority),
    custodyNo: ata(noMint, authority),
    daoUsdc: ata(USDC_MINT, PROTOCOL_DAO),
    creatorUsdc: ata(USDC_MINT, creator),
    pmAmmProgram: PM_AMM_PROGRAM_ID,
    tokenProgram: TOKEN_PROGRAM_ID,
  };
}

/** The pm-AMM fee accounts must exist before the swap CPI (idempotent create). */
function feeAccountIxs(payer: PublicKey, creator: PublicKey): TransactionInstruction[] {
  return [PROTOCOL_DAO, creator].map((owner) =>
    createAssociatedTokenAccountIdempotentInstruction(payer, ata(USDC_MINT, owner), owner, USDC_MINT),
  );
}

type AccountMap = Record<string, unknown>;

interface MethodsBuilderLike {
  accountsPartial(a: AccountMap): MethodsBuilderLike;
  preInstructions(ixs: TransactionInstruction[]): MethodsBuilderLike;
  rpc(): Promise<string>;
}

async function send(
  program: Program,
  ixName: string,
  args: unknown[],
  accounts: AccountMap,
  pre: TransactionInstruction[] = [],
): Promise<string> {
  const methods = program.methods as unknown as Record<string, ((...a: unknown[]) => MethodsBuilderLike) | undefined>;
  const m = methods[ixName];
  if (!m) throw new Error(`Longshot IDL has no "${ixName}" instruction`);
  return m(...args)
    .accountsPartial(accounts)
    .preInstructions([ComputeBudgetProgram.setComputeUnitLimit({ units: CU_LIMIT }), ...pre])
    .rpc();
}

async function signerProgram(provider: AnchorProvider) {
  const program = await getLongshotProgram(provider);
  return { program, signer: provider.wallet.publicKey };
}

const bn = (v: Num) => new BN(v.toString());

async function requireCreator(connection: Connection, pmMarket: PublicKey, known?: PublicKey) {
  const creator = known ?? (await fetchMarketCreator(connection, pmMarket));
  if (!creator) throw new Error(`pm-AMM market ${pmMarket.toBase58()} not found`);
  return creator;
}

// ---- instructions -----------------------------------------------------------

export interface OpenPositionParams {
  provider: AnchorProvider;
  pmMarket: PublicKey;
  /** pm-AMM market (for the creator fee account). Fetched if omitted. */
  market?: MarketAccount;
  side: Side;
  /** Raw 6-dp mUSDC. */
  collateral: Num;
  /** 50_000 = 5x. */
  leverageBps: number;
  /** Raw 6-dp YES/NO tokens (slippage floor for the CPI swap). */
  minTokensOut: Num;
  /** Random u48 if omitted. */
  positionId?: number | bigint;
}

export async function openPosition(p: OpenPositionParams) {
  const { program, signer: trader } = await signerProgram(p.provider);
  const positionId = p.positionId ?? randomU48();
  const perpMarket = perpMarketPda(program.programId, p.pmMarket);
  const position = positionPda(program.programId, perpMarket, trader, positionId);
  const creator = await requireCreator(p.provider.connection, p.pmMarket, p.market?.authority);
  const signature = await send(
    program,
    "openPosition",
    [bn(positionId), p.side === "long" ? { long: {} } : { short: {} }, bn(p.collateral), p.leverageBps, bn(p.minTokensOut)],
    {
      trader,
      config: configPda(program.programId),
      pool: poolPda(program.programId),
      perpMarket,
      position,
      traderUsdc: ata(USDC_MINT, trader),
      pm: pmTradeAccounts(program.programId, p.pmMarket, creator),
    },
    feeAccountIxs(trader, creator),
  );
  return { signature, position, perpMarket, positionId: positionId.toString() };
}

export interface PositionTarget {
  provider: AnchorProvider;
  /** Position address, or the decoded position (saves an RPC call). */
  position: PublicKey | Position;
}

async function positionCtx(program: Program, target: PublicKey | Position, connection: Connection) {
  const pos =
    target instanceof PublicKey
      ? decodePosition(target, (await accountClient(program, "position").fetchNullable(target)) ?? throwNotFound(target))
      : target;
  const pm = await accountClient(program, "perpMarket").fetchNullable(pos.perpMarket);
  if (!pm) throw new Error(`perp market ${pos.perpMarket.toBase58()} not found`);
  const pmMarket = pm.pmMarket as PublicKey;
  const creator = await requireCreator(connection, pmMarket);
  const base = {
    config: configPda(program.programId),
    pool: poolPda(program.programId),
    perpMarket: pos.perpMarket,
    position: pos.publicKey,
  };
  return { pos, pmMarket, creator, base };
}

function throwNotFound(a: PublicKey): never {
  throw new Error(`position ${a.toBase58()} not found`);
}

export async function closePosition(p: PositionTarget & { minUsdcOut: Num }) {
  const { program, signer: owner } = await signerProgram(p.provider);
  const { pmMarket, creator, base } = await positionCtx(program, p.position, p.provider.connection);
  return send(
    program,
    "closePosition",
    [bn(p.minUsdcOut)],
    { ...base, owner, ownerUsdc: ata(USDC_MINT, owner), pm: pmTradeAccounts(program.programId, pmMarket, creator) },
    feeAccountIxs(owner, creator),
  );
}

export async function liquidate(p: PositionTarget) {
  const { program, signer: liquidator } = await signerProgram(p.provider);
  const { pos, pmMarket, creator, base } = await positionCtx(program, p.position, p.provider.connection);
  return send(
    program,
    "liquidate",
    [],
    {
      ...base,
      liquidator,
      owner: pos.owner,
      ownerUsdc: ata(USDC_MINT, pos.owner),
      liquidatorUsdc: ata(USDC_MINT, liquidator),
      pm: pmTradeAccounts(program.programId, pmMarket, creator),
    },
    feeAccountIxs(liquidator, creator),
  );
}

/** Permissionless: anyone can pay out a position once its market is settled. */
export async function settlePosition(p: PositionTarget) {
  const { program, signer: caller } = await signerProgram(p.provider);
  const { pos, base } = await positionCtx(program, p.position, p.provider.connection);
  const authority = authorityPda(program.programId);
  return send(program, "settlePosition", [], {
    ...base,
    caller,
    owner: pos.owner,
    ownerUsdc: ata(USDC_MINT, pos.owner),
    authority,
    collateralMint: USDC_MINT,
    poolVault: ata(USDC_MINT, authority),
    tokenProgram: TOKEN_PROGRAM_ID,
  });
}

export async function updateTwap(p: { provider: AnchorProvider; pmMarket: PublicKey }) {
  const { program } = await signerProgram(p.provider);
  return send(program, "updateTwap", [], {
    config: configPda(program.programId),
    perpMarket: perpMarketPda(program.programId, p.pmMarket),
    pmMarket: p.pmMarket,
  });
}

export async function settleMarket(p: { provider: AnchorProvider; pmMarket: PublicKey }) {
  const { program, signer: caller } = await signerProgram(p.provider);
  const creator = await requireCreator(p.provider.connection, p.pmMarket);
  const { pmAmmProgram, tokenProgram, ...trade } = pmTradeAccounts(program.programId, p.pmMarket, creator);
  return send(program, "settleMarket", [], {
    caller,
    config: configPda(program.programId),
    pool: poolPda(program.programId),
    perpMarket: perpMarketPda(program.programId, p.pmMarket),
    authority: trade.authority,
    pmMarket: p.pmMarket,
    collateralMint: USDC_MINT,
    yesMint: trade.yesMint,
    noMint: trade.noMint,
    pmVault: trade.pmVault,
    poolVault: trade.poolVault,
    custodyYes: trade.custodyYes,
    custodyNo: trade.custodyNo,
    pmAmmProgram,
    tokenProgram,
  });
}

// ---- helpers ----------------------------------------------------------------

/** pm-AMM market creator: bytes 8..40 of the Market account (`authority`). */
async function fetchMarketCreator(connection: Connection, pmMarket: PublicKey): Promise<PublicKey | undefined> {
  const info = await connection.getAccountInfo(pmMarket);
  if (!info || info.data.length < 40) return undefined;
  return new PublicKey(info.data.subarray(8, 40));
}
