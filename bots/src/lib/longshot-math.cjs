// JS mirror of programs/longshot/src/math.rs (prices in 1e6 = 1.0, amounts raw).
const PRICE_SCALE = 1_000_000n;
const BPS = 10_000n;

const big = (v) => BigInt(v.toString());

function taperBand(startTs, endTs, now, thresholds) {
  const life = BigInt(Math.max(endTs - startTs, 1));
  const left = BigInt(Math.max(endTs - now, 0));
  const leftBps = (left * BPS) / life;
  const i = thresholds.findIndex((t) => leftBps > BigInt(t));
  return i === -1 ? 3 : i;
}

const sidePrice = (side, yesPrice) => (side === 0 ? big(yesPrice) : PRICE_SCALE - big(yesPrice));
const tokenValue = (tokens, price) => (big(tokens) * big(price)) / PRICE_SCALE;

function isLiquidatable(value, debt, maintenanceBps) {
  return (big(value) * (BPS - BigInt(maintenanceBps))) / BPS < big(debt);
}

/** Health of a Longshot Position account at the market's TWAP. */
function positionHealth(position, perpMarket, params, now) {
  const band = taperBand(
    perpMarket.startTs.toNumber(),
    perpMarket.endTs.toNumber(),
    now,
    params.taperTimeLeftBps,
  );
  const mm = params.taperMaintenanceBps[band];
  const value = tokenValue(position.tokens, sidePrice(position.side, perpMarket.twap));
  return { band, mm, value, liquidatable: isLiquidatable(value, position.debt, mm) };
}

module.exports = { PRICE_SCALE, BPS, taperBand, sidePrice, tokenValue, isLiquidatable, positionHealth };
