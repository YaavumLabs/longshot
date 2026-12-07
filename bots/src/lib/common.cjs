// Shared setup: RPC, wallets, pm-AMM client, Longshot program, PDAs, logging.
// CommonJS on purpose: @anchor-lang/core is CJS (per the pm-AMM kit).
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ROOT } = require("./env.cjs");
const {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
} = require("@solana/web3.js");
const { AnchorProvider, Program } = require("@anchor-lang/core");
const {
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
} = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");

const PM_AMM_PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"); // devnet mUSDC
const PM_PROTOCOL_DAO = new PublicKey("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");
const RPC_URL = process.env.RPC_URL || "https://api.devnet.solana.com";
const DATA_DIR = path.join(ROOT, "bots", "data");
const MARKETS_JSON = path.join(ROOT, "app", "src", "config", "markets.json");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nowSecs = () => Math.floor(Date.now() / 1000);

function expandHome(p) {
  return p && p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p;
}

function loadKeypair(envVar = "KEYPAIR_PATH") {
  const p = expandHome(process.env[envVar] || process.env.KEYPAIR_PATH || "~/.config/solana/id.json");
  if (!fs.existsSync(p)) throw new Error(`keypair not found: ${p} (set ${envVar})`);
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}

/** Anchor wallet backed by a local keypair. */
function keypairWallet(kp) {
  const sign = (tx) => {
    if (tx instanceof VersionedTransaction) tx.sign([kp]);
    else tx.partialSign(kp);
    return tx;
  };
  return {
    publicKey: kp.publicKey,
    payer: kp,
    signTransaction: async (tx) => sign(tx),
    signAllTransactions: async (txs) => txs.map(sign),
  };
}

function setup(envVar = "KEYPAIR_PATH") {
  const connection = new Connection(RPC_URL, "confirmed");
  const keypair = loadKeypair(envVar);
  const provider = new AnchorProvider(connection, keypairWallet(keypair), { commitment: "confirmed" });
  const pm = PmAmmClient.fromProvider(provider, PM_AMM_PROGRAM_ID, USDC_MINT);
  return { connection, keypair, provider, pm };
}

/**
 * Longshot program from its IDL: LONGSHOT_IDL if set, else the committed
 * idls/longshot.json (regenerate with `pnpm idl`).
 */
function loadLongshot(provider) {
  const idlPath = path.resolve(path.join(ROOT, "bots"), process.env.LONGSHOT_IDL || "../idls/longshot.json");
  if (!fs.existsSync(idlPath)) {
    throw new Error(`Longshot IDL not found at ${idlPath}. Run \`pnpm idl\` from the repo root.`);
  }
  const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));
  if (process.env.LONGSHOT_PROGRAM_ID) idl.address = process.env.LONGSHOT_PROGRAM_ID;
  return new Program(idl, provider);
}

function pdas(programId) {
  const find = (...seeds) => PublicKey.findProgramAddressSync(seeds, programId)[0];
  return {
    config: find(Buffer.from("config")),
    pool: find(Buffer.from("pool")),
    authority: find(Buffer.from("authority")),
    perpMarket: (pmMarket) => find(Buffer.from("perp_market"), pmMarket.toBuffer()),
    position: (perpMarket, owner, id) => {
      const le = Buffer.alloc(8);
      le.writeBigUInt64LE(BigInt(id));
      return find(Buffer.from("position"), perpMarket.toBuffer(), owner.toBuffer(), le);
    },
  };
}

const ata = (mint, owner) => getAssociatedTokenAddressSync(mint, owner, true);

/**
 * Every account the Longshot `pm` composite needs for a pm-AMM swap.
 * Also returns idempotent ATA-create instructions for the fee accounts, which
 * must exist before the CPI (the program does not create them).
 */
/** Idempotent create of `owner`'s mUSDC ATA, paid by `payer`. */
function createAtaIx(payer, owner) {
  return createAssociatedTokenAccountIdempotentInstruction(payer, ata(USDC_MINT, owner), owner, USDC_MINT);
}

const BPF_LOADER_UPGRADEABLE = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");

/** ProgramData account of an upgradeable program (holds its upgrade authority). */
function programDataAddress(programId) {
  return PublicKey.findProgramAddressSync([programId.toBuffer()], BPF_LOADER_UPGRADEABLE)[0];
}

function pmTradeAccounts(programId, payer, pmMarketPk, market) {
  const { authority } = pdas(programId);
  const daoUsdc = ata(USDC_MINT, PM_PROTOCOL_DAO);
  const creatorUsdc = ata(USDC_MINT, market.authority);
  const pre = [
    createAssociatedTokenAccountIdempotentInstruction(payer, daoUsdc, PM_PROTOCOL_DAO, USDC_MINT),
    createAssociatedTokenAccountIdempotentInstruction(payer, creatorUsdc, market.authority, USDC_MINT),
  ];
  const accounts = {
    authority,
    pmMarket: pmMarketPk,
    collateralMint: USDC_MINT,
    yesMint: market.yesMint,
    noMint: market.noMint,
    pmVault: market.vault,
    poolVault: ata(USDC_MINT, authority),
    custodyYes: ata(market.yesMint, authority),
    custodyNo: ata(market.noMint, authority),
    daoUsdc,
    creatorUsdc,
    pmAmmProgram: PM_AMM_PROGRAM_ID,
    tokenProgram: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"),
  };
  return { accounts, pre };
}

/** Heavy txs (pm-AMM swaps cost ~500-700k CU) get the full budget. */
const heavyCu = () => ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 });

function appendJsonl(file, record) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.appendFileSync(path.join(DATA_DIR, file), JSON.stringify({ at: new Date().toISOString(), ...record }) + "\n");
}

function readListedMarkets() {
  if (!fs.existsSync(MARKETS_JSON)) return [];
  return JSON.parse(fs.readFileSync(MARKETS_JSON, "utf8"));
}

function writeListedMarkets(list) {
  fs.mkdirSync(path.dirname(MARKETS_JSON), { recursive: true });
  fs.writeFileSync(MARKETS_JSON, JSON.stringify(list, null, 2) + "\n");
}

/** Retry on public-RPC 429s with backoff. */
async function withRetry(fn, label = "rpc", tries = 5) {
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      const msg = String(e && e.message);
      if (!/429|Too Many|timed out|ECONNRESET|fetch failed/i.test(msg) || i === tries - 1) throw e;
      await sleep(1500 * (i + 1));
    }
  }
  throw new Error(`${label}: retries exhausted`);
}

const solscanTx = (sig) => `https://solscan.io/tx/${sig}?cluster=devnet`;

module.exports = {
  PM_AMM_PROGRAM_ID,
  USDC_MINT,
  PM_PROTOCOL_DAO,
  RPC_URL,
  DATA_DIR,
  MARKETS_JSON,
  Transaction,
  sleep,
  nowSecs,
  setup,
  loadKeypair,
  loadLongshot,
  pdas,
  ata,
  createAtaIx,
  programDataAddress,
  pmTradeAccounts,
  heavyCu,
  appendJsonl,
  readListedMarkets,
  writeListedMarkets,
  withRetry,
  solscanTx,
};
