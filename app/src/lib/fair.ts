// Fair value of a digital "SOL > K at T" under a lognormal model:
//   P = Φ( (ln(S/K) − σ²T/2) / (σ√T) ),  σ per √hour, T in hours.

/** Standard normal CDF (Abramowitz & Stegun 7.1.26, |err| < 1.5e-7). */
function normCdf(z: number) {
  if (z < -8) return 0;
  if (z > 8) return 1;
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(z * z) / 2);
  return z < 0 ? 0.5 * (1 - erf) : 0.5 * (1 + erf);
}

function fairAbove(spot: number, strike: number, sigmaHourly: number, hoursLeft: number) {
  if (hoursLeft <= 0) return spot > strike ? 1 : 0;
  const s = sigmaHourly * Math.sqrt(hoursLeft);
  if (s === 0) return spot > strike ? 1 : 0;
  return normCdf((Math.log(spot / strike) - (s * s) / 2) / s);
}

export interface Candle { time: number; markClose: number }

export function hourlyVol(candles: Candle[]): number | null {
  const rows = candles.slice(-169);
  if (rows.length < 3) return null;
  const returns = rows.slice(1).map((c, i) => Math.log(c.markClose / rows[i].markClose));
  const mean = returns.reduce((sum, r) => sum + r, 0) / returns.length;
  return Math.sqrt(returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (returns.length - 1));
}

export function fairProbability(latest: Candle | undefined, strike: number | null, vol: number | null,
  now: number | null, end: number | undefined): number | null {
  if (!latest || !strike || vol === null || !now || !end || now >= end || now - latest.time / 1000 > 900) return null;
  return fairAbove(latest.markClose, strike, vol, (end - now) / 3600);
}
