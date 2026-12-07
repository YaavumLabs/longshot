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
  SystemProgram,
  type Transaction,
  type TransactionInstruction,
  type VersionedTransaction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  unpackAccount,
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
import idl from "./idl/longshot.json";
import type { RiskConfig, Side } from "./math";
import { authorityPda, configPda, perpMarketPda, poolPda, positionPda } from "./pdas";

export const PROGRAM_ID_MISSING_MESSAGE =
  "Trading opens when Longshot is live on devnet.";

/** The pm-AMM swap inside the CPI is heavy; same budget the pm-AMM SDK uses for swaps. */
const CU_LIMIT = 1_400_000;

export function requireProgramId(): PublicKey {
  const id = longshotProgramId();
  if (!id) {
    if (process.env.NODE_ENV === "development") console.debug("Set NEXT_PUBLIC_LONGSHOT_PROGRAM_ID to the deployed devnet address.");
    throw new Error(PROGRAM_ID_MISSING_MESSAGE);
  }
  return id;
}

export type LongshotStatus = { ready: true; programId: PublicKey } | { ready: false; reason: string };

/** Is the client usable (program id configured)? Never throws. */
export async function getLongshotStatus(): Promise<LongshotStatus> {
  try {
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
    status: toNum(a.status),
    winningSide: toNum(a.winningSide),
  };
}

function decodePosition(publicKey: PublicKey, a: Record<string, unknown>): Position {
  return {
    publicKey,
    owner: a.owner as PublicKey,
    perpMarket: a.perpMarket as PublicKey,
    positionId: toStr(a.positionId),
    side: a.side === 1 ? "short" : "long",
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

/** Read a consistent market, config and lending-pool snapshot in one RPC. */
export async function fetchMarketSnapshot(connection: Connection, pmMarket: PublicKey) {
  const program = await getLongshotProgram(connection);
  const id = program.programId;
  const perp = perpMarketPda(id, pmMarket);
  const vault = ata(USDC_MINT, authorityPda(id));
  const [marketInfo, configInfo, poolInfo, vaultInfo] = await connection.getMultipleAccountsInfo([perp, configPda(id), poolPda(id), vault]);
  if (!marketInfo) return null;
  if (!configInfo || !poolInfo || !vaultInfo) throw new Error("Longshot lending pool or config is unavailable.");
  const coder = program.coder.accounts;
  const config = coder.decode<{ paused: boolean; params: RiskConfig }>("config", configInfo.data);
  const pool = coder.decode<{ totalBorrowed: BN }>("pool", poolInfo.data);
  return {
    perp: decodePerpMarket(perp, coder.decode("perpMarket", marketInfo.data)),
    config,
    borrowed: toNum(pool.totalBorrowed),
    liquidity: Number(unpackAccount(vault, vaultInfo).amount),
  };
}
export type MarketSnapshot = NonNullable<Awaited<ReturnType<typeof fetchMarketSnapshot>>>;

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
  accountsStrict(a: AccountMap): MethodsBuilderLike;
  preInstructions(ixs: TransactionInstruction[]): MethodsBuilderLike;
  instruction(): Promise<TransactionInstruction>;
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
    .accountsStrict(accounts)
    .preInstructions([ComputeBudgetProgram.setComputeUnitLimit({ units: CU_LIMIT }), ...pre])
    .rpc();
}

/** The permissionless TWAP crank as an instruction, to put in front of a trade. */
async function updateTwapIx(program: Program, pmMarket: PublicKey): Promise<TransactionInstruction> {
  const methods = program.methods as unknown as Record<string, ((...a: unknown[]) => MethodsBuilderLike) | undefined>;
  const m = methods.updateTwap;
  if (!m) throw new Error('Longshot IDL has no "updateTwap" instruction');
  return m()
    .accountsStrict({
      config: configPda(program.programId),
      perpMarket: perpMarketPda(program.programId, pmMarket),
      pmMarket,
    })
    .instruction();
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
  /**
   * Run update_twap first, in the same transaction. The program rejects an open when the mark is
   * older than max_staleness_secs, and rejects update_twap sooner than twap_min_interval_secs after
   * the last sample, so set this only when the mark is old enough to need it.
   */
  refreshTwap?: boolean;
}

export async function openPosition(p: OpenPositionParams) {
  const { program, signer: trader } = await signerProgram(p.provider);
  const positionId = p.positionId ?? randomU48();
  const perpMarket = perpMarketPda(program.programId, p.pmMarket);
  const position = positionPda(program.programId, perpMarket, trader, positionId);
  const creator = await requireCreator(p.provider.connection, p.pmMarket, p.market?.authority);
  const crank = p.refreshTwap ? [await updateTwapIx(program, p.pmMarket)] : [];
  const signature = await send(
    program,
    "openPosition",
    [bn(positionId), p.side === "long" ? { long: {} } : { short: {} }, bn(p.collateral), p.leverageBps, bn(p.minTokensOut)],
    {
      trader,
      systemProgram: SystemProgram.programId,
      config: configPda(program.programId),
      pool: poolPda(program.programId),
      perpMarket,
      position,
      traderUsdc: ata(USDC_MINT, trader),
      pm: pmTradeAccounts(program.programId, p.pmMarket, creator),
    },
    [...crank, ...feeAccountIxs(trader, creator)],
  );
  return { signature, position, perpMarket, positionId: positionId.toString() };
}

export interface PositionTarget {
  provider: AnchorProvider;
  /** Position address, or the decoded position (saves an RPC call). */
  position: PublicKey | Position;
}

async function positionCtx(program: Program, target: PublicKey | Position) {
  const pos =
    target instanceof PublicKey
      ? decodePosition(target, (await accountClient(program, "position").fetchNullable(target)) ?? throwNotFound(target))
      : target;
  const base = {
    config: configPda(program.programId),
    pool: poolPda(program.programId),
    perpMarket: pos.perpMarket,
    position: pos.publicKey,
  };
  return { pos, base };
}

async function swapContext(program: Program, p: PositionTarget) {
  const { pos, base } = await positionCtx(program, p.position);
  const pm = await accountClient(program, "perpMarket").fetchNullable(pos.perpMarket);
  if (!pm) throw new Error(`perp market ${pos.perpMarket.toBase58()} not found`);
  const pmMarket = pm.pmMarket as PublicKey;
  const creator = await requireCreator(p.provider.connection, pmMarket);
  return { pos, base, pmMarket, creator };
}

function throwNotFound(a: PublicKey): never {
  throw new Error(`position ${a.toBase58()} not found`);
}

export async function closePosition(p: PositionTarget & { minUsdcOut: Num }) {
  const { program, signer: owner } = await signerProgram(p.provider);
  const { pmMarket, creator, base } = await swapContext(program, p);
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
  const { pos, pmMarket, creator, base } = await swapContext(program, p);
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
  const { pos, base } = await positionCtx(program, p.position);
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
  const authority = authorityPda(program.programId);
  const yesMint = deriveYesMint(PM_AMM_PROGRAM_ID, p.pmMarket);
  const noMint = deriveNoMint(PM_AMM_PROGRAM_ID, p.pmMarket);
  return send(program, "settleMarket", [], {
    caller,
    config: configPda(program.programId),
    pool: poolPda(program.programId),
    perpMarket: perpMarketPda(program.programId, p.pmMarket),
    authority,
    pmMarket: p.pmMarket,
    collateralMint: USDC_MINT,
    yesMint,
    noMint,
    pmVault: deriveMarketVault(PM_AMM_PROGRAM_ID, p.pmMarket),
    poolVault: ata(USDC_MINT, authority),
    custodyYes: ata(yesMint, authority),
    custodyNo: ata(noMint, authority),
    pmAmmProgram: PM_AMM_PROGRAM_ID,
    tokenProgram: TOKEN_PROGRAM_ID,
  });
}

// ---- helpers ----------------------------------------------------------------

/** pm-AMM market creator: bytes 8..40 of the Market account (`authority`). */
async function fetchMarketCreator(connection: Connection, pmMarket: PublicKey): Promise<PublicKey | undefined> {
  const info = await connection.getAccountInfo(pmMarket);
  if (!info || info.data.length < 40) return undefined;
  return new PublicKey(info.data.subarray(8, 40));
}
