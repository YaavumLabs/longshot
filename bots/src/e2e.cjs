// End-to-end go/no-go on devnet: open a leveraged long, push the pm-AMM price
// down until the position is under maintenance, wait for the keeper to
// liquidate it, then sell the pushed NO tokens back. Prints a Solscan link for
// every step. Re-run after every fix.
//
//   node src/e2e.cjs [pmMarket] [--collateral 5] [--leverage 5] [--chunk 100]
//                    [--max-push 2000] [--timeout 15] [--keeper] [--dry-run]
//
// --keeper   run `keeper.cjs --once` on every poll instead of waiting for an
//            already-running keeper (ops.cjs).
// --dry-run  preflight only: balances, pool liquidity, chosen market, sizes.
//
// The builder wallet (KEYPAIR_PATH) trades here. stats.cjs counts its trades
// as team tests, never as human activity. Exit code 0 = liquidated.
require("./lib/env.cjs");
const { spawnSync } = require("child_process");
const path = require("path");
const { PublicKey } = require("@solana/web3.js");
const { BN } = require("@anchor-lang/core");
const c = require("./lib/common.cjs");
const { quoteSwap, minOutput, marketState } = require("./lib/pm-amm-helpers.cjs");
const { phi } = require("@pm-amm/sdk/math");
const { positionHealth, tokenValue, sidePrice } = require("./lib/longshot-math.cjs");

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? def : Number(process.argv[i + 1]);
}
const has = (flag) => process.argv.includes(flag);
const DRY = has("--dry-run");
const COLLATERAL = Math.round(arg("collateral", 5) * 1e6);
const LEVERAGE_BPS = Math.round(arg("leverage", 5) * 10_000);
const CHUNK = Math.round(arg("chunk", 100) * 1e6);
const MAX_PUSH = Math.round(arg("max-push", 2000) * 1e6);
const TIMEOUT_MS = arg("timeout", 15) * 60_000;
const POLL_MS = 20_000;
const OPEN_SLIPPAGE_BPS = 300;
/** Push spot this far below the liquidation price so the TWAP gets there too. */
const PUSH_MARGIN = 0.97;

const steps = [];
function record(step, signature, extra = {}) {
  console.log(`  ${step}: ${c.solscanTx(signature)}`);
  steps.push({ step, signature });
  c.appendJsonl("e2e.jsonl", { ts: new Date().toISOString(), step, signature, ...extra });
}

const usdc = (raw) => (Number(raw) / 1e6).toFixed(2);

async function tokenBalance(connection, ata) {
  const info = await connection.getTokenAccountBalance(ata).catch(() => null);
  return info ? Number(info.value.amount) : 0;
}

/**
 * The market named on the command line, else the first live listed market,
 * our own ladder rungs first so the push does not move other people's markets.
 */
async function pickMarket(program, pm, ids, wallet) {
  const named = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : null;
  const listed = c.readListedMarkets();
  const ordered = [...listed.filter((m) => m.creator === wallet), ...listed.filter((m) => m.creator !== wallet)];
  const candidates = named ? [named] : ordered.map((m) => m.pmMarket);
  for (const addr of candidates) {
    const pmMarket = new PublicKey(addr);
    const perpMarket = ids.perpMarket(pmMarket);
    const mk = await program.account.perpMarket.fetchNullable(perpMarket);
    const m = await pm.fetchMarket(pmMarket);
    if (!mk || !m || mk.status !== 0 || m.resolved) continue;
    // Leave room for the push and the keeper: at least 30 minutes of life.
    if (mk.endTs.toNumber() - c.nowSecs() < 1800) continue;
    return { pmMarket, perpMarket, mk, m };
  }
  throw new Error(named ? `${named} is not a live listed market` : "no live listed market with 30+ minutes left");
}

async function preflight(ctx, program, ids, market) {
  const { connection, keypair } = ctx;
  const notional = Math.floor((COLLATERAL * LEVERAGE_BPS) / 10_000);
  const pool = await program.account.pool.fetch(ids.pool);
  const vault = await tokenBalance(connection, c.ata(c.USDC_MINT, ids.authority));
  const free = vault - Number(pool.reserved);
  const wallet = await tokenBalance(connection, c.ata(c.USDC_MINT, keypair.publicKey));
  const sol = (await connection.getBalance(keypair.publicKey)) / 1e9;
  const s = marketState(market.m);
  console.log(`market ${market.pmMarket.toBase58()} YES ${(s.price * 100).toFixed(1)}%, ${Math.round(s.secondsLeft / 60)} min left`);
  console.log(`wallet ${keypair.publicKey.toBase58()}: ${sol.toFixed(3)} SOL, ${usdc(wallet)} mUSDC`);
  console.log(`pool: ${usdc(vault)} mUSDC in vault, ${usdc(free)} free; loan needed ${usdc(notional - COLLATERAL)}`);
  const problems = [];
  if (sol < 0.05) problems.push("wallet needs at least 0.05 SOL for fees");
  if (free < notional - COLLATERAL) problems.push("pool has too little free liquidity: node src/admin.cjs seed <usdc>");
  if (wallet < COLLATERAL + CHUNK) problems.push(`wallet needs at least ${usdc(COLLATERAL + CHUNK)} mUSDC (collateral + one push chunk)`);
  problems.push(...capProblems(market, s, notional, await program.account.config.fetch(ids.config)));
  // The keeper cannot liquidate its own position: liquidator_usdc would be the
  // owner's account too (ConstraintDuplicateMutableAccount).
  const keeper = c.loadKeypair("KEEPER_KEYPAIR_PATH").publicKey;
  const keeperSol = (await connection.getBalance(keeper)) / 1e9;
  console.log(`keeper ${keeper.toBase58()}: ${keeperSol.toFixed(3)} SOL`);
  if (keeper.equals(keypair.publicKey)) problems.push("set KEEPER_KEYPAIR_PATH to a wallet other than KEYPAIR_PATH (a trader cannot liquidate itself)");
  else if (keeperSol < 0.01) problems.push("keeper wallet needs at least 0.01 SOL for fees");
  return { notional, problems };
}

/** The open_position size limits: open interest per side and size per position, both from V(P). */
function capProblems(market, s, notional, config) {
  const { oiCapBps, positionCapBps, minCollateral } = config.params;
  const depth = s.lEff * phi((s.y - s.x) / s.lEff);
  const sideCap = Math.floor((depth * oiCapBps) / 10_000);
  const positionCap = Math.floor((sideCap * positionCapBps) / 10_000);
  const room = Math.min(sideCap - Number(market.mk.longNotional), positionCap);
  const maxCollateral = Math.floor((room * 10_000) / LEVERAGE_BPS) / 1e6;
  console.log(`caps: V(P) ${usdc(depth)}, side ${usdc(sideCap)}, position ${usdc(positionCap)}; notional ${usdc(notional)}`);
  if (notional <= room) return [];
  if (maxCollateral * 1e6 < Number(minCollateral)) return ["market too shallow for the minimum collateral at this leverage"];
  return [`notional over the market caps: use --collateral ${maxCollateral.toFixed(2)} or less`];
}

async function open(ctx, program, ids, market) {
  const me = ctx.keypair.publicKey;
  const notional = Math.floor((COLLATERAL * LEVERAGE_BPS) / 10_000);
  const q = quoteSwap(market.m, "usdcToYes", notional);
  const positionId = new BN(Date.now());
  const position = ids.position(market.perpMarket, me, positionId.toString());
  const { accounts, pre } = c.pmTradeAccounts(program.programId, me, market.pmMarket, market.m);
  // A fresh or idle market has a stale TWAP and open_position rejects it
  // (StaleFeed): crank it in the same transaction.
  const crank = await program.methods
    .updateTwap()
    .accountsPartial({ config: ids.config, perpMarket: market.perpMarket, pmMarket: market.pmMarket })
    .instruction();
  const sig = await c.withRetry(() =>
    program.methods
      .openPosition(positionId, { long: {} }, new BN(COLLATERAL), LEVERAGE_BPS, new BN(minOutput(q, OPEN_SLIPPAGE_BPS)))
      .accountsPartial({
        trader: me,
        config: ids.config,
        pool: ids.pool,
        perpMarket: market.perpMarket,
        position,
        traderUsdc: c.ata(c.USDC_MINT, me),
        pm: accounts,
      })
      .preInstructions([c.heavyCu(), crank, ...pre])
      .rpc(),
  );
  record("open", sig, { position: position.toBase58(), market: market.pmMarket.toBase58() });
  return position;
}

/** Buys NO in chunks until YES spot is below the position's liquidation price. */
async function pushDown(ctx, program, ids, market, position) {
  const config = await program.account.config.fetch(ids.config);
  const pos = await program.account.position.fetch(position);
  const mk = await program.account.perpMarket.fetch(market.perpMarket);
  const { mm } = positionHealth(pos, mk, config.params, c.nowSecs());
  const liqPrice = Number(pos.debt) / (Number(pos.tokens) * (1 - mm / 10_000));
  const target = liqPrice * PUSH_MARGIN;
  console.log(`  liquidation at YES ${(liqPrice * 100).toFixed(1)}%, pushing spot below ${(target * 100).toFixed(1)}%`);

  let pushed = 0;
  for (;;) {
    const m = await ctx.pm.fetchMarket(market.pmMarket);
    const price = marketState(m).price;
    if (price <= target) return { pushed, price };
    if (pushed + CHUNK > MAX_PUSH) throw new Error(`spot still ${(price * 100).toFixed(1)}% after ${usdc(pushed)} mUSDC (--max-push)`);
    const q = quoteSwap(m, "usdcToNo", CHUNK);
    const sig = await c.withRetry(() => ctx.pm.send.swap(market.pmMarket, "usdcToNo", CHUNK, minOutput(q, 300)));
    pushed += CHUNK;
    record(`push ${usdc(pushed)} mUSDC`, sig, { market: market.pmMarket.toBase58() });
    await c.sleep(1500);
  }
}

function runKeeperOnce() {
  const r = spawnSync(process.execPath, [path.join(__dirname, "keeper.cjs"), "--once"], {
    cwd: path.join(__dirname, ".."),
    encoding: "utf8",
  });
  for (const line of `${r.stdout}${r.stderr}`.split(/\r?\n/)) {
    if (/liquidat|failed/i.test(line)) console.log(`  keeper: ${line.trim()}`);
  }
}

/** Waits until the position account is gone (fully liquidated). */
async function awaitLiquidation(ctx, program, ids, market, position) {
  const config = await program.account.config.fetch(ids.config);
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (has("--keeper")) runKeeperOnce();
    const pos = await c.withRetry(() => program.account.position.fetchNullable(position));
    if (!pos) return true;
    const mk = await c.withRetry(() => program.account.perpMarket.fetch(market.perpMarket));
    const h = positionHealth(pos, mk, config.params, c.nowSecs());
    const value = tokenValue(pos.tokens, sidePrice(pos.side, mk.twap));
    console.log(
      `  twap ${(Number(mk.twap) / 1e4).toFixed(2)}%  value ${usdc(value)}  debt ${usdc(pos.debt)}  ` +
        `${h.liquidatable ? "LIQUIDATABLE" : "healthy"}`,
    );
    await c.sleep(POLL_MS);
  }
  return false;
}

/** Signatures on the position account after the open: the liquidation(s). */
async function liquidationSignatures(connection, position) {
  const sigs = await c.withRetry(() => connection.getSignaturesForAddress(position, { limit: 20 }));
  const opened = new Set(steps.map((s) => s.signature));
  return sigs.filter((s) => !s.err && !opened.has(s.signature)).reverse();
}

/** Sells the NO tokens the push bought, so the market and the wallet recover. */
async function restore(ctx, market, noBefore) {
  const m = await ctx.pm.fetchMarket(market.pmMarket);
  const noAta = c.ata(m.noMint, ctx.keypair.publicKey);
  const extra = (await tokenBalance(ctx.connection, noAta)) - noBefore;
  if (extra <= 0) return;
  const q = quoteSwap(m, "noToUsdc", extra);
  const sig = await c.withRetry(() => ctx.pm.send.swap(market.pmMarket, "noToUsdc", extra, minOutput(q, 300)));
  record(`restore: sold ${usdc(extra)} NO for ~${usdc(q.out)} mUSDC`, sig, { market: market.pmMarket.toBase58() });
}

async function main() {
  const ctx = c.setup();
  const program = c.loadLongshot(ctx.provider);
  const ids = c.pdas(program.programId);
  const market = await pickMarket(program, ctx.pm, ids, ctx.keypair.publicKey.toBase58());
  const { problems } = await preflight(ctx, program, ids, market);
  if (problems.length) {
    for (const p of problems) console.log(`BLOCKED: ${p}`);
    process.exit(2);
  }
  if (DRY) return console.log("preflight ok (dry run: nothing sent)");

  const noBefore = await tokenBalance(ctx.connection, c.ata(market.m.noMint, ctx.keypair.publicKey));
  console.log(`1. open ${LEVERAGE_BPS / 10_000}x long, ${usdc(COLLATERAL)} mUSDC collateral`);
  const position = await open(ctx, program, ids, market);
  let liquidated = false;
  try {
    console.log("2. push the price down");
    const { pushed, price } = await pushDown(ctx, program, ids, market, position);
    console.log(`  spot YES ${(price * 100).toFixed(1)}% after ${usdc(pushed)} mUSDC`);
    console.log(`3. wait for the keeper (up to ${TIMEOUT_MS / 60_000} min)`);
    liquidated = await awaitLiquidation(ctx, program, ids, market, position);
    for (const s of await liquidationSignatures(ctx.connection, position)) record("liquidation", s.signature);
  } finally {
    console.log("4. restore the market");
    await restore(ctx, market, noBefore).catch((e) => console.error(`  restore failed: ${e.message}`));
  }
  console.log(liquidated ? "GO: position liquidated" : `NO-GO: position ${position.toBase58()} still open`);
  for (const s of steps) console.log(`  ${s.step.padEnd(42)} ${c.solscanTx(s.signature)}`);
  process.exit(liquidated ? 0 : 1);
}

main().catch((e) => {
  // A SendTransactionError built the old way reads "Unknown action 'undefined'";
  // the transaction message and program logs carry the real cause.
  console.error(`e2e failed: ${e.transactionMessage || e.message}`);
  for (const line of (e.transactionLogs || e.logs || []).slice(-15)) console.error(`  ${line}`);
  process.exit(1);
});
