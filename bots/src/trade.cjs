// CLI trader for end-to-end tests before the UI is wired (go/no-go check).
//
//   node src/trade.cjs open <pmMarket> long|short <collateralUsdc> <leverage> [slippageBps=300]
//   node src/trade.cjs close <position> [slippageBps=300]
//   node src/trade.cjs positions
require("./lib/env.cjs");
const { PublicKey } = require("@solana/web3.js");
const { BN } = require("@anchor-lang/core");
const c = require("./lib/common.cjs");
const { quoteSwap, minOutput } = require("./lib/pm-amm-helpers.cjs");
const { positionHealth } = require("./lib/longshot-math.cjs");

async function main() {
  const [cmd, ...a] = process.argv.slice(2);
  const { keypair, provider, pm } = c.setup();
  const program = c.loadLongshot(provider);
  const ids = c.pdas(program.programId);
  const me = keypair.publicKey;

  if (cmd === "open") {
    const pmMarket = new PublicKey(a[0]);
    const side = a[1] === "short" ? "short" : "long";
    const collateral = Math.round(Number(a[2]) * 1e6);
    const leverageBps = Math.round(Number(a[3]) * 10_000);
    const slippageBps = Number(a[4] ?? 300);
    const m = await pm.fetchMarket(pmMarket);
    const notional = Math.floor((collateral * leverageBps) / 10_000);
    const q = quoteSwap(m, side === "long" ? "usdcToYes" : "usdcToNo", notional);
    const positionId = new BN(Date.now());
    const perpMarket = ids.perpMarket(pmMarket);
    const { accounts: pmAccounts, pre } = c.pmTradeAccounts(program.programId, me, pmMarket, m);
    console.log(`open ${side} ${a[3]}x: collateral ${a[2]}, notional ${notional / 1e6}, quote ${q.out / 1e6} tokens (fee ${q.fee / 1e6})`);
    const sig = await program.methods
      .openPosition(positionId, side === "long" ? { long: {} } : { short: {} }, new BN(collateral), leverageBps, new BN(minOutput(q, slippageBps)))
      .accountsPartial({
        trader: me,
        config: ids.config,
        pool: ids.pool,
        perpMarket,
        position: ids.position(perpMarket, me, positionId.toString()),
        traderUsdc: c.ata(c.USDC_MINT, me),
        pm: pmAccounts,
      })
      .preInstructions([c.heavyCu(), ...pre])
      .rpc();
    console.log(c.solscanTx(sig));
  } else if (cmd === "close") {
    const position = new PublicKey(a[0]);
    const slippageBps = Number(a[1] ?? 300);
    const pos = await program.account.position.fetch(position);
    const mk = await program.account.perpMarket.fetch(pos.perpMarket);
    const m = await pm.fetchMarket(mk.pmMarket);
    const q = quoteSwap(m, pos.side === 0 ? "yesToUsdc" : "noToUsdc", pos.tokens.toNumber());
    const { accounts: pmAccounts, pre } = c.pmTradeAccounts(program.programId, me, mk.pmMarket, m);
    const sig = await program.methods
      .closePosition(new BN(minOutput(q, slippageBps)))
      .accountsPartial({
        owner: me,
        config: ids.config,
        pool: ids.pool,
        perpMarket: pos.perpMarket,
        position,
        ownerUsdc: c.ata(c.USDC_MINT, me),
        pm: pmAccounts,
      })
      .preInstructions([c.heavyCu(), ...pre])
      .rpc();
    console.log(`closed, quote ${q.out / 1e6} mUSDC before debt: ${c.solscanTx(sig)}`);
  } else if (cmd === "positions") {
    const cfg = await program.account.config.fetch(ids.config);
    const all = await program.account.position.all();
    const now = c.nowSecs();
    for (const { publicKey, account: p } of all) {
      const mk = await program.account.perpMarket.fetch(p.perpMarket);
      const h = positionHealth(p, mk, cfg.params, now);
      const equity = Number(h.value) - p.debt.toNumber();
      console.log(
        `${publicKey.toBase58()} ${p.owner.equals(me) ? "(mine) " : ""}${p.side === 0 ? "LONG" : "SHORT"} ` +
          `collateral ${p.collateral / 1e6} debt ${p.debt / 1e6} tokens ${p.tokens / 1e6} ` +
          `entry ${(p.entryPrice / 1e4).toFixed(2)}% twap ${(mk.twap / 1e4).toFixed(2)}% equity ${(equity / 1e6).toFixed(2)}` +
          `${h.liquidatable ? " LIQUIDATABLE" : ""}`,
      );
    }
  } else {
    console.log("usage: trade.cjs open <pmMarket> long|short <usdc> <lev> | close <position> | positions");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
