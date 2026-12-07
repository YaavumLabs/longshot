// Strike Ladder factory: create one pm-AMM market per strike ("SOL > $K at T"),
// seeded at fair value from Phoenix, and resolve them after expiry.
//
//   node src/ladder.cjs create [--hours 6] [--rungs 2] [--step 1] [--seed 50] [--dry-run]
//   node src/ladder.cjs resolve [--dry-run]
//
// Resolution rule (published in the README): YES if the Phoenix SOL mark price
// (close of the last 1m candle that opened before end time) is > K.
// Run from the builder wallet (KEYPAIR_PATH), never from users' burners.
require("./lib/env.cjs");
const { PublicKey } = require("@solana/web3.js");
const c = require("./lib/common.cjs");
const { markPrice, markAt, hourlyVol } = require("./lib/phoenix.cjs");
const { fairAbove, toSeedBps } = require("./lib/fair.cjs");

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? def : Number(process.argv[i + 1]);
}
const DRY = process.argv.includes("--dry-run");

function hhmm(ts) {
  return new Date(ts * 1000).toISOString().slice(11, 16);
}

async function create() {
  const hours = arg("hours", 6);
  const rungs = arg("rungs", 2);
  const step = arg("step", 1);
  const seed = arg("seed", 50);

  const { price: spot } = await markPrice("SOL");
  const sigma = await hourlyVol("SOL");
  // End on a round hour so every rung of the ladder shares one expiry.
  const endTs = Math.ceil((c.nowSecs() + hours * 3600) / 3600) * 3600;
  console.log(`SOL ${spot}, σ_h ${(sigma * 100).toFixed(2)}%, expiry ${new Date(endTs * 1000).toISOString()}`);

  const ctx = DRY ? null : c.setup();
  const listed = c.readListedMarkets();
  for (let i = -rungs; i <= rungs; i++) {
    const strike = +(spot * (1 + (i * step) / 100)).toFixed(2);
    const hoursLeft = (endTs - c.nowSecs()) / 3600;
    const fair = fairAbove(spot, strike, sigma, hoursLeft);
    const name = `Longshot · SOL > $${strike.toFixed(2)} @ ${hhmm(endTs)} UTC`;
    const input = {
      name,
      durationSecs: endTs - c.nowSecs(),
      initialPriceBps: toSeedBps(fair),
      depositUsdc: seed,
    };
    console.log(`${DRY ? "[dry] " : ""}${name}  fair ${(fair * 100).toFixed(1)}%`);
    if (DRY) continue;

    const res = await c.withRetry(() => ctx.pm.send.createMarket(input), "createMarket");
    console.log(`  market ${res.marketPda}  ${c.solscanTx(res.signature)}`);
    listed.push({
      pmMarket: res.marketPda,
      label: `SOL > $${strike.toFixed(2)} · ${hhmm(endTs)} UTC`,
      symbol: "SOL",
      strike,
      endTs,
      seedBps: input.initialPriceBps,
      creator: ctx.keypair.publicKey.toBase58(),
    });
    c.writeListedMarkets(listed);
    c.appendJsonl("ladder.jsonl", { action: "create", market: res.marketPda, signature: res.signature, ...input, strike, endTs });
    await c.sleep(1500);
  }
  if (!DRY) console.log(`markets.json updated (${listed.length} entries). Next: node src/admin.cjs list`);
}

async function resolve() {
  const ctx = DRY ? null : c.setup();
  const listed = c.readListedMarkets().filter((m) => m.strike && m.endTs && m.endTs <= c.nowSecs());
  if (!listed.length) return console.log("nothing to resolve");
  const client = ctx ? ctx.pm : require("@pm-amm/sdk").PmAmmClient.readOnly(
    new (require("@solana/web3.js").Connection)(c.RPC_URL, "confirmed"),
    c.PM_AMM_PROGRAM_ID,
    c.USDC_MINT,
  );
  const accounts = await c.withRetry(() =>
    client.program.account.market.fetchMultiple(listed.map((m) => new PublicKey(m.pmMarket))),
  );
  for (let i = 0; i < listed.length; i++) {
    const m = listed[i];
    const acc = accounts[i];
    if (!acc || acc.resolved) continue;
    if (ctx && !acc.authority.equals(ctx.keypair.publicKey)) {
      console.log(`skip ${m.pmMarket}: created by another wallet`);
      continue;
    }
    const { price, candleTime } = await markAt(m.endTs, "SOL");
    const side = price > m.strike ? "yes" : "no";
    console.log(`${DRY ? "[dry] " : ""}${m.label}: mark ${price} (candle ${new Date(candleTime * 1000).toISOString()}) → ${side.toUpperCase()}`);
    if (DRY) continue;
    const sig = await c.withRetry(() => ctx.pm.send.resolveMarket(new PublicKey(m.pmMarket), side), "resolve");
    console.log(`  ${c.solscanTx(sig)}`);
    c.appendJsonl("ladder.jsonl", { action: "resolve", market: m.pmMarket, strike: m.strike, mark: price, candleTime, side, signature: sig });
  }
}

const cmd = process.argv[2];
(cmd === "create" ? create : cmd === "resolve" ? resolve : () => {
  console.log("usage: ladder.cjs create|resolve [--dry-run] [--hours N --rungs N --step PCT --seed USDC]");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
