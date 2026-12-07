// Print the current SOL mark, hourly vol and fair values for a strike ladder.
// No wallet needed:  node src/fair.cjs [hours=6] [rungs=3] [stepPct=1]
require("./lib/env.cjs");
const { markPrice, hourlyVol } = require("./lib/phoenix.cjs");
const { fairAbove, toSeedBps } = require("./lib/fair.cjs");

(async () => {
  const [hours = 6, rungs = 3, stepPct = 1] = process.argv.slice(2).map(Number);
  const { price, time } = await markPrice("SOL");
  const sigma = await hourlyVol("SOL");
  console.log(`SOL mark ${price} at ${new Date(time * 1000).toISOString()}`);
  console.log(`hourly vol ${(sigma * 100).toFixed(3)}%  (≈ ${(sigma * Math.sqrt(24 * 365) * 100).toFixed(0)}% annualised)`);
  for (let i = -rungs; i <= rungs; i++) {
    const strike = +(price * (1 + (i * stepPct) / 100)).toFixed(2);
    const p = fairAbove(price, strike, sigma, hours);
    console.log(`  SOL > $${strike.toFixed(2)} in ${hours}h: ${(p * 100).toFixed(1)}%  seed ${toSeedBps(p)} bps`);
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
