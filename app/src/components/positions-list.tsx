"use client";
import { useEffect, useState } from "react";
import { solscanAccountUrl, solscanTxUrl, type MarketAccount } from "@pm-amm/sdk";
import { POSITIONS_POLL_MS } from "@/config/env";
import { usePolling } from "@/hooks/use-polling";
import { closePosition, fetchPositions, settlePosition, type PerpMarket, type Position } from "@/lib/longshot/client";
import { markPosition, minUsdcOutForClose } from "@/lib/longshot/math";
import NumberFlow from "@number-flow/react";
import { errorMessage, fmtPct, fmtPrice, fmtSignedPct, fmtUsdc } from "@/lib/format";
import { marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";
import { Notice, Panel } from "./ui";
import { useWallet } from "./wallet-provider";

interface Props {
  perp?: PerpMarket;
  mm?: number;
  listingReason: string | null;
  market: MarketAccount | null;
  now: number | null;
  /** Bump to refetch (e.g. after opening a position). */
  nonce: number;
}

export function PositionsList({ perp, mm, listingReason, market, now, nonce }: Props) {
  const wallet = useWallet();
  const owner = wallet.publicKey;
  const ready = Boolean(perp && owner);
  const key = `${owner?.toBase58() ?? "-"}:${perp?.publicKey.toBase58() ?? "-"}`;

  const positions = usePolling(
    async () => {
      if (!perp || !owner) return [] as Position[];
      return fetchPositions(wallet.connection, owner, perp.publicKey);
    },
    POSITIONS_POLL_MS,
    key,
    ready,
  );

  const { refresh } = positions;
  useEffect(() => {
    if (nonce > 0) refresh();
  }, [nonce, refresh]);

  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; sig?: string } | null>(null);

  async function act(pos: Position, kind: "close" | "settle") {
    if (!wallet.provider || (kind === "close" && (!market || !now))) return;
    setBusy(pos.publicKey.toBase58());
    setMsg(null);
    try {
      const sig =
        kind === "close"
          ? await closePosition({
              provider: wallet.provider,
              position: pos,
              minUsdcOut: minUsdcOutForClose(market!, pos, now!),
            })
          : await settlePosition({ provider: wallet.provider, position: pos });
      setMsg({ ok: true, text: kind === "close" ? "Position closed" : "Position settled", sig });
      wallet.refresh();
      refresh();
    } catch (e) {
      setMsg({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  }

  const state = market && now ? marketState(market, now) : null;
  const tradable = state && perp?.status === 0 ? !state.resolved && !state.expired : false;

  return (
    <Panel title="Your positions" right={ready ? <span className="num text-[11px] text-faint">refreshes every 30 s</span> : null}>
      {listingReason || !owner ? (
        <p className="px-4 py-6 text-sm text-faint">{listingReason ?? wallet.error ?? "Connecting burner wallet…"}</p>
      ) : positions.loading ? (
        <p className="px-4 py-6 text-sm text-faint">Loading positions…</p>
      ) : positions.error ? (
        <div className="p-4">
          <Notice tone="short">{positions.error}</Notice>
        </div>
      ) : !positions.data?.length ? (
        <p className="px-4 py-6 text-sm text-faint">No open positions on this market.</p>
      ) : (
        <ul className="divide-y divide-line">
          {positions.data.map((pos) => {
            const mk = market && now && perp && mm !== undefined ? markPosition(market, pos, now, mm, perp.twap) : null;
            const lev = pos.collateral > 0 ? (pos.collateral + pos.debt) / pos.collateral : 0;
            const id = pos.publicKey.toBase58();
            const up = mk ? mk.pnl >= 0 : true;
            return (
              <li key={id} className="grid gap-3 px-4 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
                  <Cell label="Side">
                    <span className={pos.side === "long" ? "text-long" : "text-short"}>
                      {pos.side === "long" ? "Long" : "Short"} {lev.toFixed(1)}x
                    </span>
                  </Cell>
                  <Cell label="Collateral">{fmtUsdc(pos.collateral)}</Cell>
                  <Cell label={`Entry → now (${pos.side === "long" ? "YES" : "NO"})`}>
                    {fmtPrice(pos.entryPrice)} → {mk ? fmtPrice(mk.sideSpot) : "—"}
                  </Cell>
                  <Cell label="Liq. at YES">
                    <span className={mk?.liquidatable ? "text-short" : ""}>{mk ? fmtPct(mk.liqProb) : "—"}</span>
                  </Cell>
                  <Cell label={mk?.closeOut != null ? "PnL (if closed now)" : "Marked PnL"}>
                    <span className={up ? "text-long" : "text-short"}>
                      {mk ? <><NumberFlow value={mk.pnl / 1_000_000} locales="en-US" format={{ minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero" }} /> ({fmtSignedPct(mk.pnlPct)})</> : "—"}
                    </span>
                  </Cell>
                  <Cell label="Health (TWAP)">{mk ? (state?.expired || state?.resolved ? "Ended" : mk.liquidatable ? "Below maintenance" : "Meets maintenance") : "—"}</Cell>
                  <Cell label="Tokens">{fmtUsdc(pos.tokens)}</Cell>
                  <Cell label="Debt">{fmtUsdc(pos.debt)}</Cell>
                  <Cell label="Account">
                    <a className="hover:text-ink" href={solscanAccountUrl(id, "devnet")} target="_blank" rel="noreferrer">
                      {id.slice(0, 4)}…{id.slice(-4)} ↗
                    </a>
                  </Cell>
                </div>
                <div className="flex gap-2">
                  {tradable ? (
                    <button
                      type="button"
                      disabled={busy !== null || !wallet.provider}
                      onClick={() => act(pos, "close")}
                      className="rounded-md border border-line-strong px-3 py-1.5 text-xs text-ink hover:border-dim disabled:opacity-50"
                    >
                      {busy === id ? "Closing…" : "Close"}
                    </button>
                  ) : perp?.status === 1 ? (
                    <button
                      type="button"
                      disabled={busy !== null || !wallet.provider}
                      onClick={() => act(pos, "settle")}
                      className="rounded-md border border-accent/40 px-3 py-1.5 text-xs text-accent hover:bg-accent-deep/40 disabled:opacity-50"
                    >
                      {busy === id ? "Settling…" : "Settle"}
                    </button>
                  ) : <span className="text-xs text-faint">{state ? "Awaiting settlement" : "Market data unavailable"}</span>}
                </div>
                {mk?.liquidatable && (
                  <p className="text-[11px] text-short sm:col-span-2">Below maintenance: a keeper can liquidate this position.</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {msg && (
        <div className="border-t border-line p-3">
          <Notice tone={msg.ok ? "dim" : "short"}>
            {msg.text}
            {msg.sig && (
              <>
                {" · "}
                <a className="underline" href={solscanTxUrl(msg.sig, "devnet")} target="_blank" rel="noreferrer">
                  view tx ↗
                </a>
              </>
            )}
          </Notice>
        </div>
      )}
    </Panel>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] uppercase tracking-wider text-faint">{label}</div>
      <div className="num truncate text-sm text-ink">{children}</div>
    </div>
  );
}
