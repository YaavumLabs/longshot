import { cacheLife } from "next/cache";
import type { Candle } from "@/lib/fair";

async function candles(timeframe: "5m" | "1h") {
  "use cache";
  cacheLife({ stale: 30, revalidate: 30, expire: 120 });
  const response = await fetch(`https://perp-api.phoenix.trade/candles?symbol=SOL&timeframe=${timeframe}`, {
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error("Phoenix unavailable");
  const rows: Candle[] = await response.json();
  const valid = rows.filter(c => Number.isFinite(c.time) && Number.isFinite(c.markClose) && c.markClose > 0)
    .sort((a, b) => a.time - b.time)
    .slice(timeframe === "1h" ? -169 : -2500)
    .map(({ time, markClose }) => ({ time, markClose }));
  if (!valid.length) throw new Error("No Phoenix marks");
  return valid;
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const timeframe = query.get("timeframe") ?? "5m";
  if ((query.get("symbol") ?? "SOL") !== "SOL" || (timeframe !== "5m" && timeframe !== "1h")) {
    return Response.json({ error: "Supported market: SOL, 5m or 1h candles." }, { status: 400 });
  }
  try {
    return Response.json(await candles(timeframe), { headers: { "Cache-Control": "public, max-age=30" } });
  } catch {
    return Response.json({ error: "Phoenix price data is temporarily unavailable." }, { status: 502 });
  }
}
