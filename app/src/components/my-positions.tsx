"use client";
import Link from "next/link";
import type { MarketAccount } from "@pm-amm/sdk";
import { POSITIONS_POLL_MS } from "@/config/env";
import { LISTED_MARKETS } from "@/config/markets";
import { usePolling } from "@/hooks/use-polling";
import { fetchPositions, type PerpMarket, type Position } from "@/lib/longshot/client";
import { MAINTENANCE_MARGIN, markPosition } from "@/lib/longshot/math";
import { fmtSignedPct, fmtSignedUsdc, fmtUsdc } from "@/lib/format";
import { marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";
import { Arrow, Panel } from "./ui";
import { useWallet } from "./wallet-provider";

interface Props {
  /** pm-AMM markets and their Longshot listings, in the order of LISTED_MARKETS. */
  markets: (MarketAccount | null)[] | null | undefined;
  perps: (PerpMarket | null)[] | null | undefined;
  now: number | null;
}

/**
 * Every position this wallet has open, across markets, each a link to its market. Renders nothing
 * until the wallet holds at least one, so a first-time visitor's markets page stays as it was.
 */
export function MyPositions({ markets, perps, now }: Props) {
  const wallet = useWallet();
  const owner = wallet.publicKey;
  const positions = usePolling(
    async () => (owner ? fetchPositions(wallet.connection, owner) : ([] as Position[])),
    POSITIONS_POLL_MS,
    owner?.toBase58() ?? "-",
    Boolean(owner && perps),
  );

  const rows = (positions.data ?? []).flatMap((pos) => {
    const i = perps?.findIndex((p) => p?.publicKey.equals(pos.perpMarket)) ?? -1;
    return i < 0 ? [] : [{ pos, lm: LISTED_MARKETS[i], perp: perps![i]!, market: markets?.[i] ?? null }];
  });
  if (!rows.length) return null;

  return (
    <Panel title="Your positions" right={<span className="text-[13px] text-faint">{rows.length} open</span>} className="enter-3">
      <ul className="divide-y divide-white/[0.06]">
        {rows.map(({ pos, lm, perp, market }) => {
          const state = market && now ? marketState(market, now) : null;
          const ended = perp.status === 1 || Boolean(state?.resolved || state?.expired);
          const mk = market && now ? markPosition(market, pos, now, MAINTENANCE_MARGIN, perp.twap) : null;
          const lev = pos.collateral > 0 ? (pos.collateral + pos.debt) / pos.collateral : 0;
          const up = mk ? mk.pnl >= 0 : true;
          return (
            <li key={pos.publicKey.toBase58()}>
              <Link
                href={`/market/${lm.pmMarket}#positions`}
                className="flex items-center justify-between gap-4 px-5 py-4 transition-colors duration-150 hover:bg-white/[0.03]"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-ink">{lm.label}</div>
                  <div className="num mt-0.5 text-[13px] text-faint">
                    <span className={pos.side === "long" ? "text-long" : "text-short"}>
                      {pos.side === "long" ? "Long" : "Short"} {lev.toFixed(1)}x
                    </span>{" "}
                    · {fmtUsdc(pos.collateral)} mUSDC collateral
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-right">
                  <div>
                    <div className={`num text-[17px] leading-6 font-medium ${up ? "text-long" : "text-short"}`}>{mk ? fmtSignedUsdc(mk.pnl) : "—"}</div>
                    <div className="num text-[13px] text-faint">
                      {perp.status === 1 ? "Ready to settle" : ended ? "Awaiting settlement" : mk ? fmtSignedPct(mk.pnlPct) : ""}
                    </div>
                  </div>
                  <span className="text-faint">
                    <Arrow />
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
