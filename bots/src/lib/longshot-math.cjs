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
  const liquidatable = isLiquidatable(value, position.debt, mm);
  // Liquidatable only because the last band asks every loan back: at the band before it the
  // position still met maintenance, so it has margin to spare.
  const sound = liquidatable && band > 0 && !isLiquidatable(value, position.debt, params.taperMaintenanceBps[band - 1]);
  return { band, mm, value, liquidatable, sound };
}

/**
 * Tokens to sell so that the proceeds repay the position's loan: the loan at the TWAP price, plus
 * the 2% pm-AMM fee and 5% for price impact, and at most half of the position (the on-chain limit
 * for one partial liquidation). Null when a partial sale cannot do it: there is no loan, or what
 * would stay is worth less than the minimum collateral.
 */
function loanRepaySale(position, perpMarket, minCollateral) {
  const tokens = big(position.tokens);
  const debt = big(position.debt);
  const price = sidePrice(position.side, perpMarket.twap);
  if (debt === 0n || price === 0n) return null;
  const want = (debt * PRICE_SCALE * 105n) / (98n * price);
  const sell = want < tokens / 2n ? want : tokens / 2n;
  if (sell === 0n || tokenValue(tokens - sell, price) < big(minCollateral)) return null;
  return sell;
}

module.exports = { PRICE_SCALE, BPS, taperBand, sidePrice, tokenValue, isLiquidatable, positionHealth, loanRepaySale };
