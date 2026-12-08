// Traction numbers for the stats page and the submission, from on-chain events.
// Output shape matches app/src/lib/stats.ts (amounts in human mUSDC).
// Human activity (Longshot positions) and bot activity (vault-trades.jsonl)
// are counted separately.
//
//   node src/stats.cjs        writes bots/data/stats.json and app/public/stats.json
require("./lib/env.cjs");
const fs = require("fs");
const path = require("path");
const { Connection } = require("@solana/web3.js");
const { AnchorProvider, BN, EventParser } = require("@anchor-lang/core");
const c = require("./lib/common.cjs");
const { ROOT } = require("./lib/env.cjs");

const FEE_BPS = 200;
const CACHE = path.join(c.DATA_DIR, "stats-cache.json");
/** Write the cache every this many fetched transactions, so a failed run keeps its progress. */
const CACHE_SAVE_EVERY = 50;

/** Event data with BN as decimal strings and PublicKey as base58. */
function plain(data) {
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (BN.isBN(v)) out[k] = v.toString(10);
    else if (v && typeof v.toBase58 === "function") out[k] = v.toBase58();
    else out[k] = v;
  }
  return out;
}

/** TEAM_WALLETS (comma-separated) plus the builder wallet from KEYPAIR_PATH. */
function teamWalletSet() {
  const set = new Set((process.env.TEAM_WALLETS || "").split(",").map((w) => w.trim()).filter(Boolean));
  if (process.env.KEYPAIR_PATH) {
    try {
      set.add(c.loadKeypair("KEYPAIR_PATH").publicKey.toBase58());
    } catch (e) {
      console.warn(`stats: cannot read KEYPAIR_PATH (${e.message}); the builder wallet is not excluded`);
    }
  }
  return set;
}

async function main() {
  const connection = new Connection(c.RPC_URL, "confirmed");
  const readOnlyWallet = { publicKey: c.PM_AMM_PROGRAM_ID, signTransaction: async (t) => t, signAllTransactions: async (t) => t };
  const program = c.loadLongshot(new AnchorProvider(connection, readOnlyWallet, {}));
  const parser = new EventParser(program.programId, program.coder);

  const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, "utf8")) : { seen: {}, events: [] };
  fs.mkdirSync(c.DATA_DIR, { recursive: true });
  const saveCache = () => fs.writeFileSync(CACHE, JSON.stringify(cache));
  // Every instruction that emits a counted event (open, close, liquidate,
  // liquidate_partial, settle_position) takes the pool account; the keeper's
  // update_twap cranks do not. Scanning the pool skips thousands of cranks an
  // hour that would otherwise be fetched one by one on a rate-limited RPC.
  const scanAddress = c.pdas(program.programId).pool;
  let before;
  try {
    for (;;) {
      const sigs = await c.withRetry(() => connection.getSignaturesForAddress(scanAddress, { before, limit: 1000 }));
      if (!sigs.length) break;
      let fresh = 0;
      for (const s of sigs) {
        if (s.err || cache.seen[s.signature]) continue;
        const tx = await c.withRetry(() =>
          connection.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }),
        );
        cache.seen[s.signature] = true;
        fresh++;
        for (const ev of parser.parseLogs(tx?.meta?.logMessages ?? [])) {
          cache.events.push({ name: ev.name, sig: s.signature, data: plain(ev.data) });
        }
        if (fresh % CACHE_SAVE_EVERY === 0) saveCache();
        await c.sleep(120);
      }
      if (!fresh || sigs.length < 1000) break;
      before = sigs[sigs.length - 1].signature;
    }
  } finally {
    // Keep what was fetched even when the RPC gives up part way (429s).
    saveCache();
  }

  const n = (v) => Number(v);
  const users = new Set();
  const blank = () => ({ opens: 0, closes: 0, liquidations: 0, settlements: 0, volume: 0, pmFees: 0 });
  const human = blank();
  // Builder and test wallets (e2e.cjs) are counted apart, never as human activity.
  const teamWallets = teamWalletSet();
  const team = blank();
  for (const e of cache.events) {
    const b = teamWallets.has(e.data.owner) ? team : human;
    if (e.name === "positionOpened") {
      if (b === human) users.add(e.data.owner);
      b.opens++;
      b.volume += n(e.data.notional);
      b.pmFees += Math.floor((n(e.data.notional) * FEE_BPS) / 10_000);
    } else if (e.name === "positionClosed") {
      const reason = n(e.data.reason);
      if (reason === 0) b.closes++;
      if (reason === 1) b.liquidations++;
      if (reason === 2) b.settlements++;
      if (reason !== 2) {
        // Sell fee is 2% of the gross curve output: proceeds = 0.98 × gross.
        b.volume += n(e.data.proceeds);
        b.pmFees += Math.round((n(e.data.proceeds) * FEE_BPS) / (10_000 - FEE_BPS));
      }
    } else if (e.name === "positionReduced") {
      // A partial liquidation: one more pm-AMM sell, the position stays open.
      b.liquidations++;
      b.volume += n(e.data.proceeds);
      b.pmFees += Math.round((n(e.data.proceeds) * FEE_BPS) / (10_000 - FEE_BPS));
    }
  }

  const bot = { trades: 0, volume: 0, pmFees: 0, wallets: new Set() };
  const vaultLog = path.join(c.DATA_DIR, "vault-trades.jsonl");
  if (fs.existsSync(vaultLog)) {
    for (const line of fs.readFileSync(vaultLog, "utf8").split("\n").filter(Boolean)) {
      const t = JSON.parse(line);
      bot.trades++;
      bot.volume += t.amountIn;
      bot.pmFees += t.fee;
      bot.wallets.add(t.wallet);
    }
  }

  const usdc = (v) => +(v / 1e6).toFixed(2);
  const stats = {
    updatedAt: new Date().toISOString(),
    program: program.programId.toBase58(),
    human: {
      users: users.size,
      trades: human.opens + human.closes + human.liquidations,
      opens: human.opens,
      closes: human.closes,
      liquidations: human.liquidations,
      settlements: human.settlements,
      volume: usdc(human.volume),
      pmAmmFees: usdc(human.pmFees),
    },
    team: {
      wallets: teamWallets.size,
      trades: team.opens + team.closes + team.liquidations,
      volume: usdc(team.volume),
      pmAmmFees: usdc(team.pmFees),
    },
    bot: {
      users: bot.wallets.size,
      trades: bot.trades,
      volume: usdc(bot.volume),
      pmAmmFees: usdc(bot.pmFees),
    },
    method:
      "Human = Longshot program events (every open/close/liquidation is a pm-AMM swap via CPI). " +
      "Fees = 2% of the USDC leg. Team = builder and test wallets (end-to-end checks), not counted as human. " +
      "Bot = Fair-Value Vault wallet swaps, logged by the bot.",
  };
  fs.writeFileSync(path.join(c.DATA_DIR, "stats.json"), JSON.stringify(stats, null, 2));
  const pub = path.join(ROOT, "app", "public");
  if (fs.existsSync(pub)) fs.writeFileSync(path.join(pub, "stats.json"), JSON.stringify(stats, null, 2));
  console.log(JSON.stringify(stats, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
