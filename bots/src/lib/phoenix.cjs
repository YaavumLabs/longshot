// Phoenix perps public REST (mainnet, read-only, no key). Used only as the
// reference SOL price, for volatility, and to resolve our ladder markets.
// Verified Dec 7 2026: GET /candles?symbol=SOL&timeframe=1m|5m|1h returns up to
// 2,500 candles { time (ms), close, markClose, ... }; GET /exchange/market/SOL.

const BASE = process.env.PHOENIX_API || "https://perp-api.phoenix.trade";

async function candles(symbol = "SOL", timeframe = "1m") {
  const url = `${BASE}/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { "user-agent": "longshot-bot" } });
    if (res.ok) {
      const rows = await res.json();
      return rows
        .filter((c) => Number.isFinite(c.markClose))
        .sort((a, b) => a.time - b.time);
    }
    if (res.status !== 429 && res.status < 500) throw new Error(`phoenix ${res.status} ${url}`);
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }
  throw new Error(`phoenix unavailable: ${url}`);
}

/** Latest mark price (1m candle close of the mark). */
async function markPrice(symbol = "SOL") {
  const rows = await candles(symbol, "1m");
  const last = rows[rows.length - 1];
  return { price: last.markClose, time: last.time / 1000 };
}

/**
 * Mark price at `tsSecs`: close of the last 1m candle that opened before it.
 * Used to resolve ladder rungs, and logged with the candle for transparency.
 */
async function markAt(tsSecs, symbol = "SOL") {
  const rows = await candles(symbol, "1m");
  const before = rows.filter((c) => c.time / 1000 < tsSecs);
  if (!before.length) throw new Error(`no candle before ${tsSecs}`);
  const c = before[before.length - 1];
  if (tsSecs - c.time / 1000 > 180) throw new Error(`newest candle too old for ${tsSecs}`);
  return { price: c.markClose, candleTime: c.time / 1000 };
}

/** Hourly volatility (std-dev of hourly log returns of the mark), last `hours`. */
async function hourlyVol(symbol = "SOL", hours = 168) {
  const rows = (await candles(symbol, "1h")).slice(-(hours + 1));
  const r = [];
  for (let i = 1; i < rows.length; i++) r.push(Math.log(rows[i].markClose / rows[i - 1].markClose));
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const variance = r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1);
  return Math.sqrt(variance);
}

module.exports = { candles, markPrice, markAt, hourlyVol };
