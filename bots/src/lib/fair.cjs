// Fair value of a digital "SOL > K at T" under a lognormal model:
//   P = Φ( (ln(S/K) − σ²T/2) / (σ√T) ),  σ per √hour, T in hours.

/** Standard normal CDF (Abramowitz & Stegun 7.1.26, |err| < 1.5e-7). */
function normCdf(z) {
  if (z < -8) return 0;
  if (z > 8) return 1;
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(z * z) / 2);
  return z < 0 ? 0.5 * (1 - erf) : 0.5 * (1 + erf);
}

function fairAbove(spot, strike, sigmaHourly, hoursLeft) {
  if (hoursLeft <= 0) return spot > strike ? 1 : 0;
  const s = sigmaHourly * Math.sqrt(hoursLeft);
  return normCdf((Math.log(spot / strike) - (s * s) / 2) / s);
}

/** pm-AMM initial_price_bps must be within [100, 9900]. */
function toSeedBps(p) {
  return Math.min(9900, Math.max(100, Math.round(p * 10_000)));
}

module.exports = { normCdf, fairAbove, toSeedBps };
