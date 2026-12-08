import { PublicKey } from "@solana/web3.js";
import raw from "./markets.json";

/** One listed market. `markets.json` is written by the ladder bot. */
export interface ListedMarket {
  pmMarket: string;
  label: string;
}

export interface ListedMarketParsed extends ListedMarket {
  pubkey: PublicKey;
  /** Strike K for "SOL > $K" style labels, else null. */
  strike: number | null;
  /** "above" for "SOL > $K" / "SOL ≥ $K"; "below" for "SOL < $K". */
  direction: "above" | "below" | null;
  /** True when the label says "≥" / "at least" (or "≤"), so the list keeps the creator's wording. */
  inclusive: boolean;
}

const STRIKE_RE = /SOL\s*(at least|above|below|>=|≥|>|<=|≤|<)\s*\$?\s*([0-9]+(?:\.[0-9]+)?)/i;

/** Parse "SOL > $62 · 18:00 UTC" into { strike: 62, direction: "above" }. */
export function parseStrike(label: string): {
  strike: number | null;
  direction: "above" | "below" | null;
  inclusive: boolean;
} {
  const m = STRIKE_RE.exec(label);
  if (!m) return { strike: null, direction: null, inclusive: false };
  const op = m[1];
  const direction = /^(above|at least|>=?|≥)$/i.test(op) ? "above" : "below";
  return { strike: Number(m[2]), direction, inclusive: /^(at least|>=|≥|<=|≤)$/i.test(op) };
}

function parse(list: unknown): ListedMarketParsed[] {
  if (!Array.isArray(list)) return [];
  const out: ListedMarketParsed[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const { pmMarket, label } = item as Partial<ListedMarket>;
    if (typeof pmMarket !== "string") continue;
    try {
      const pubkey = new PublicKey(pmMarket);
      const lbl = typeof label === "string" && label ? label : pmMarket;
      const parsed = parseStrike(lbl);
      const strike = Number.isFinite(item.strike) && item.strike > 0 ? item.strike : parsed.strike;
      out.push({
        pmMarket,
        label: lbl,
        pubkey,
        strike,
        direction: parsed.direction ?? (strike ? "above" : null),
        inclusive: parsed.inclusive,
      });
    } catch {
      // skip invalid addresses written by a bot
    }
  }
  return out;
}

export const LISTED_MARKETS: ListedMarketParsed[] = parse(raw);

export function findListedMarket(pm: string): ListedMarketParsed | undefined {
  return LISTED_MARKETS.find((m) => m.pmMarket === pm);
}
