// Keeper: cranks update_twap, liquidates under-margined positions, repays
// loans in the last taper band, settles resolved markets and pays out
// positions. Every Longshot instruction it sends is permissionless: the keeper
// holds no special key, anyone can run it.
//
//   node src/keeper.cjs [--once]
require("./lib/env.cjs");
const { BN } = require("@anchor-lang/core");
const c = require("./lib/common.cjs");
const { positionHealth, loanRepaySale } = require("./lib/longshot-math.cjs");

const ONCE = process.argv.includes("--once");
const LOOP_SECS = 15; // pm-AMM kit RPC guidance: poll >= 15 s
// When the full sale cannot fill near the TWAP (thin pool, price gap), sell
// this share of the position instead, largest first. Failed attempts stop at
// preflight simulation, so they cost no fee.
const PARTIAL_DIVISORS = [2, 4, 10];
// Partial sales per position per tick while a loan is repaid in the last band.
// Each sells at most half, so a 2x to 5x loan takes two to four.
const REPAY_STEPS = 4;

async function send(label, builder, pre = []) {
  try {
    const sig = await c.withRetry(() => builder.preInstructions([c.heavyCu(), ...pre]).rpc(), label);
    console.log(`  ${label}: ${c.solscanTx(sig)}`);
    c.appendJsonl("keeper.jsonl", { action: label, signature: sig });
    return sig;
  } catch (e) {
    console.error(`  ${label} failed: ${e.message.split("\n")[0]}`);
    return null;
  }
}

/**
 * Liquidates one position. `repaySale` (tokens) is tried first when the position has margin to
 * spare and only its loan has to come back: that sale repays the loan and leaves the rest of the
 * position with its owner. Returns "partial", "full" or null (nothing filled).
 */
async function liquidate(program, keypair, ids, perpMarket, position, pos, pmAccounts, pre, repaySale) {
  const shared = {
    liquidator: keypair.publicKey,
    config: ids.config,
    pool: ids.pool,
    perpMarket,
    position,
    ownerUsdc: c.ata(c.USDC_MINT, pos.owner),
    liquidatorUsdc: c.ata(c.USDC_MINT, keypair.publicKey),
    pm: pmAccounts,
  };
  // The owner may have closed its USDC account; recreate it so the payout lands.
  // A fresh keeper wallet has no mUSDC account for the bonus yet either.
  const prepend = [...pre, c.createAtaIx(keypair.publicKey, pos.owner), c.createAtaIx(keypair.publicKey, keypair.publicKey)];
  if (repaySale) {
    const part = program.methods.liquidatePartial(new BN(repaySale.toString())).accountsPartial(shared);
    if (await send("liquidate_partial (repay loan)", part, prepend)) return "partial";
  }
  const full = program.methods.liquidate().accountsPartial({ ...shared, owner: pos.owner });
  if (await send("liquidate", full, prepend)) return "full";
  for (const div of PARTIAL_DIVISORS) {
    const tokens = pos.tokens.divn(div);
    if (tokens.isZero()) return null;
    const part = program.methods.liquidatePartial(tokens).accountsPartial(shared);
    if (await send(`liquidate_partial 1/${div}`, part, prepend)) return "partial";
  }
  return null;
}

async function tick({ keypair, pm }, program) {
  const ids = c.pdas(program.programId);
  const now = c.nowSecs();
  const config = await c.withRetry(() => program.account.config.fetch(ids.config));
  const params = config.params;
  const markets = await c.withRetry(() => program.account.perpMarket.all());
  if (!markets.length) return console.log("no listed markets");
  const positions = await c.withRetry(() => program.account.position.all());
  const pmAccs = await c.withRetry(() =>
    pm.program.account.market.fetchMultiple(markets.map((m) => m.account.pmMarket)),
  );

  for (let i = 0; i < markets.length; i++) {
    const { publicKey: perpMarket } = markets[i];
    let mk = markets[i].account;
    const pmAcc = pmAccs[i];
    if (!pmAcc) continue;
    const mine = positions.filter((p) => p.account.perpMarket.equals(perpMarket));
    const live = mk.status === 0 && !pmAcc.resolved && now < mk.endTs.toNumber();
    console.log(`${mk.pmMarket.toBase58().slice(0, 8)}… twap ${(mk.twap.toNumber() / 1e4).toFixed(2)}% positions ${mine.length}${live ? "" : " (not live)"}`);

    if (live && now - mk.lastUpdateTs.toNumber() >= params.twapMinIntervalSecs) {
      const sig = await send(
        "update_twap",
        program.methods.updateTwap().accountsPartial({ config: ids.config, perpMarket, pmMarket: mk.pmMarket }),
      );
      // Check health against the TWAP just written, not the snapshot from before it.
      if (sig) mk = await c.withRetry(() => program.account.perpMarket.fetch(perpMarket));
    }

    if (live) {
      const { accounts: pmAccounts, pre } = c.pmTradeAccounts(program.programId, keypair.publicKey, mk.pmMarket, pmAcc);
      for (const { publicKey: position, account } of mine) {
        let pos = account;
        for (let step = 0; step < REPAY_STEPS; step++) {
          const h = positionHealth(pos, mk, params, now);
          if (!h.liquidatable) break;
          // In the last band every position with a loan is liquidatable. One with margin to spare
          // only has its loan repaid, in a few partial sales; the rest stays with its owner.
          const repaySale = h.sound ? loanRepaySale(pos, mk, params.minCollateral) : null;
          console.log(
            `  ${repaySale ? "repaying the loan of" : "liquidating"} ${position.toBase58().slice(0, 8)}… value ${h.value} debt ${pos.debt} mm ${h.mm}bps`,
          );
          const done = await liquidate(program, keypair, ids, perpMarket, position, pos, pmAccounts, pre, repaySale);
          if (done !== "partial" || !repaySale) break;
          pos = await c.withRetry(() => program.account.position.fetchNullable(position));
          if (!pos) break;
        }
      }
    }

    if (mk.status === 0 && pmAcc.resolved) {
      await send(
        "settle_market",
        program.methods.settleMarket().accountsPartial({
          caller: keypair.publicKey,
          config: ids.config,
          pool: ids.pool,
          perpMarket,
          authority: ids.authority,
          pmMarket: mk.pmMarket,
          collateralMint: c.USDC_MINT,
          yesMint: mk.yesMint,
          noMint: mk.noMint,
          pmVault: pmAcc.vault,
          poolVault: c.ata(c.USDC_MINT, ids.authority),
          custodyYes: c.ata(mk.yesMint, ids.authority),
          custodyNo: c.ata(mk.noMint, ids.authority),
          pmAmmProgram: c.PM_AMM_PROGRAM_ID,
        }),
      );
    }

    if (mk.status === 1) {
      for (const { publicKey: position, account: pos } of mine) {
        await send(
          "settle_position",
          program.methods.settlePosition().accountsPartial({
            caller: keypair.publicKey,
            owner: pos.owner,
            config: ids.config,
            pool: ids.pool,
            perpMarket,
            position,
            ownerUsdc: c.ata(c.USDC_MINT, pos.owner),
            authority: ids.authority,
            collateralMint: c.USDC_MINT,
            poolVault: c.ata(c.USDC_MINT, ids.authority),
          }),
          [c.createAtaIx(keypair.publicKey, pos.owner)],
        );
      }
    }
  }
}

(async () => {
  const ctx = c.setup("KEEPER_KEYPAIR_PATH"); // falls back to KEYPAIR_PATH
  const program = c.loadLongshot(ctx.provider);
  console.log(`keeper ${ctx.keypair.publicKey.toBase58()} on ${c.RPC_URL}, program ${program.programId.toBase58()}`);
  do {
    try {
      await tick(ctx, program);
    } catch (e) {
      console.error(`tick failed: ${e.message}`);
    }
    if (!ONCE) await c.sleep(LOOP_SECS * 1000);
  } while (!ONCE);
})();
