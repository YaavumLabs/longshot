// Fair-Value Vault bot: prices every listed "SOL > $K" market from Phoenix and
// trades the gap on the pm-AMM when it beats the 2% fee plus an edge. Brings
// real pm-AMM trades/volume and keeps the Longshot mark honest.
// Its wallet (VAULT_KEYPAIR_PATH) is reported separately from human users.
//
//   node src/vault.cjs [--dry-run] [--once] [--size 5] [--edge 0.01]
require("./lib/env.cjs");
const { PublicKey } = require("@solana/web3.js");
const c = require("./lib/common.cjs");
const { markPrice, hourlyVol } = require("./lib/phoenix.cjs");
const { fairAbove } = require("./lib/fair.cjs");
const { marketState, quoteSwap, minOutput, fetchMarkets } = require("./lib/pm-amm-helpers.cjs");

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? def : Number(process.argv[i + 1]);
}
const DRY = process.argv.includes("--dry-run");
const ONCE = process.argv.includes("--once");
const SIZE_USDC = arg("size", 5); // per trade
const EDGE = arg("edge", 0.01); // required on top of the 2% fee
const FEE = 0.02;
const LOOP_SECS = 30;

async function tick(ctx, client, volCache) {
  const listed = c.readListedMarkets().filter((m) => m.strike && m.endTs > c.nowSecs() + 60);
  if (!listed.length) return console.log("no live ladder markets in markets.json");
  if (!volCache.sigma || c.nowSecs() - volCache.at > 600) {
    volCache.sigma = await hourlyVol("SOL");
    volCache.at = c.nowSecs();
  }
  const { price: spot } = await markPrice("SOL");
  const accounts = await c.withRetry(() => fetchMarkets(client, listed.map((m) => new PublicKey(m.pmMarket))));

  for (let i = 0; i < listed.length; i++) {
    const m = listed[i];
    const acc = accounts[i];
    if (!acc || acc.resolved) continue;
    const s = marketState(acc);
    if (s.expired) continue;
    const fair = fairAbove(spot, m.strike, volCache.sigma, s.secondsLeft / 3600);
    const gap = fair - s.price;
    const line = `${m.label}: pm ${(s.price * 100).toFixed(1)}%  fair ${(fair * 100).toFixed(1)}%  gap ${(gap * 100).toFixed(1)}pt`;
    if (Math.abs(gap) <= FEE + EDGE) {
      console.log(`${line}  hold`);
      continue;
    }
    const direction = gap > 0 ? "usdcToYes" : "usdcToNo";
    const amountIn = Math.round(SIZE_USDC * 1e6);
    const q = quoteSwap(acc, direction, amountIn);
    console.log(`${line}  ${DRY ? "[dry] " : ""}${direction} ${SIZE_USDC} → ${(q.out / 1e6).toFixed(3)}`);
    if (DRY) continue;
    try {
      const sig = await c.withRetry(() =>
        ctx.pm.send.swap(new PublicKey(m.pmMarket), direction, amountIn, minOutput(q, 100)),
      );
      console.log(`  ${c.solscanTx(sig)}`);
      c.appendJsonl("vault-trades.jsonl", {
        wallet: ctx.keypair.publicKey.toBase58(),
        market: m.pmMarket,
        direction,
        amountIn,
        out: q.out,
        fee: q.fee,
        priceBefore: s.price,
        fair,
        spot,
        signature: sig,
      });
    } catch (e) {
      console.error(`  swap failed: ${e.message}`);
    }
    await c.sleep(1500);
  }
}

(async () => {
  const ctx = DRY ? null : c.setup(process.env.VAULT_KEYPAIR_PATH ? "VAULT_KEYPAIR_PATH" : "KEYPAIR_PATH");
  const client = ctx
    ? ctx.pm
    : require("@pm-amm/sdk").PmAmmClient.readOnly(
        new (require("@solana/web3.js").Connection)(c.RPC_URL, "confirmed"),
        c.PM_AMM_PROGRAM_ID,
        c.USDC_MINT,
      );
  const volCache = {};
  do {
    try {
      await tick(ctx, client, volCache);
    } catch (e) {
      console.error(`tick failed: ${e.message}`);
    }
    if (!ONCE) await c.sleep(LOOP_SECS * 1000);
  } while (!ONCE);
})();
