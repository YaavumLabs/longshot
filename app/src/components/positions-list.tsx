"use client";
import { useEffect, useState } from "react";
import { solscanAccountUrl, solscanTxUrl, type MarketAccount } from "@pm-amm/sdk";
import { POSITIONS_POLL_MS } from "@/config/env";
import { usePolling } from "@/hooks/use-polling";
import { closePosition, fetchPositions, settlePosition, type PerpMarket, type Position } from "@/lib/longshot/client";
import { markPosition, minUsdcOutForClose } from "@/lib/longshot/math";
import NumberFlow from "@number-flow/react";
import { errorMessage, fmtPct, fmtPrice, fmtSignedPct, fmtUsdc, fmtUtcDateTime, isSlippage } from "@/lib/format";
import { fetchMarkets, marketState } from "@/lib/pm-amm-kit/pm-amm-helpers";
import { Notice, Panel } from "./ui";
import { useWallet } from "./wallet-provider";

interface Props {
  perp?: PerpMarket;
  mm?: number;
  /** When the keeper starts repaying loans from the positions (unix seconds); null if it never does. */
  repayFrom?: number | null;
  listingReason: string | null;
  market: MarketAccount | null;
  now: number | null;
  /** Bump to refetch (e.g. after opening a position). */
  nonce: number;
  /** Ask the page to re-read the market now (a close just landed, or the price moved). */
  onRefresh?: () => void;
}

export function PositionsList({ perp, mm, repayFrom, listingReason, market, now, nonce, onRefresh }: Props) {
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
  // A position was just opened from the ticket. The RPC can trail the transaction by several
  // seconds, so look again a few times instead of waiting for the next 30 s poll, and say that the
  // position is on its way while the list still reads empty.
  const [expecting, setExpecting] = useState(false);
  useEffect(() => {
    if (nonce === 0) return;
    refresh();
    const timers = [
      setTimeout(() => setExpecting(true), 0),
      ...[2_500, 6_000, 12_000].map((ms) => setTimeout(refresh, ms)),
      setTimeout(() => setExpecting(false), 20_000),
    ];
    return () => timers.forEach(clearTimeout);
  }, [nonce, refresh]);

  const [busy, setBusy] = useState<string | null>(null);
  // Positions closed or settled here. The RPC can still return them for a few seconds, so hide them at once.
  const [gone, setGone] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; sig?: string } | null>(null);

  async function act(pos: Position, kind: "close" | "settle") {
    if (!wallet.provider || (kind === "close" && (!market || !now))) return;
    setBusy(pos.publicKey.toBase58());
    setMsg(null);
    const provider = wallet.provider;
    // Quote the sale from the market as it is now, not from the last 15 s poll: one trade can move a
    // small market by more than the slippage tolerance.
    const close = async () => {
      const [fresh] = perp ? await fetchMarkets(wallet.readClient, [perp.pmMarket]).catch(() => [null]) : [null];
      return closePosition({
        provider,
        position: pos,
        minUsdcOut: minUsdcOutForClose(fresh ?? market!, pos, Math.floor(Date.now() / 1000)),
      });
    };
    try {
      const sig =
        kind === "close"
          ? // If the price still moves while the transaction is on its way, quote and send once more.
            await close().catch((e) => (isSlippage(e) ? close() : Promise.reject(e)))
          : await settlePosition({ provider, position: pos });
      setMsg({ ok: true, text: kind === "close" ? "Position closed" : "Position settled", sig });
      setGone((g) => [...g, pos.publicKey.toBase58()]);
      wallet.refresh();
      refresh();
      onRefresh?.();
    } catch (e) {
      if (isSlippage(e)) onRefresh?.();
      setMsg({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  }

  const state = market && now ? marketState(market, now) : null;
  const tradable = state && perp?.status === 0 ? !state.resolved && !state.expired : false;
  const open = positions.data?.filter((p) => !gone.includes(p.publicKey.toBase58())) ?? [];

  return (
    <div id="positions" className="scroll-mt-28">
    <Panel title="Your positions" right={ready ? <span className="text-[13px] text-faint">Refreshes every 30 s</span> : null}>
      {listingReason || !owner ? (
        <Empty>{listingReason ?? wallet.error ?? "Connecting burner wallet…"}</Empty>
      ) : positions.loading ? (
        <Empty>Loading positions…</Empty>
      ) : positions.error ? (
        <div className="p-4">
          <Notice tone="short">{positions.error}</Notice>
        </div>
      ) : !open.length ? (
        <Empty>{expecting ? "Your new position shows here in a few seconds." : "No open positions on this market. Open one from the ticket."}</Empty>
      ) : (
        <ul className="divide-y divide-white/[0.06]">
          {open.map((pos) => {
            const mk = market && now && perp && mm !== undefined ? markPosition(market, pos, now, mm, perp.twap) : null;
            const lev = pos.collateral > 0 ? (pos.collateral + pos.debt) / pos.collateral : 0;
            const id = pos.publicKey.toBase58();
            const up = mk ? mk.pnl >= 0 : true;
            const hasLoan = pos.debt > 0;
            const repaying = hasLoan && tradable && repayFrom != null && now !== null && now >= repayFrom;
            const token = pos.side === "long" ? "YES" : "NO";
            return (
              <li key={id} className="px-5 py-5">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <span className={`text-[17px] font-semibold ${pos.side === "long" ? "text-long" : "text-short"}`}>
                        {pos.side === "long" ? "Long" : "Short"} {lev.toFixed(1)}x
                      </span>
                      <span className="num text-[13px] text-dim">{fmtUsdc(pos.collateral)} mUSDC collateral</span>
                    </div>
                    <div className="num mt-1 text-[13px] text-faint">
                      {token} {fmtPrice(pos.entryPrice)} at entry, {mk ? fmtPrice(mk.sideSpot) : "—"} now
                    </div>
                  </div>
                  <div className="flex w-full items-center justify-between gap-4 sm:w-auto sm:justify-end">
                    <div className="sm:text-right">
                      <div className="text-[13px] text-faint">{mk?.closeOut != null ? "PnL if closed now" : "Marked PnL"}</div>
                      <div className={`num text-[22px] leading-7 font-medium tracking-tight ${up ? "text-long" : "text-short"}`}>
                        {mk ? (
                          <NumberFlow value={mk.pnl / 1_000_000} locales="en-US" format={{ minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero" }} />
                        ) : (
                          "—"
                        )}
                      </div>
                      <div className={`num text-[13px] ${up ? "text-long" : "text-short"}`}>{mk ? fmtSignedPct(mk.pnlPct) : ""}</div>
                    </div>
                    {tradable ? (
                      <button
                        type="button"
                        disabled={busy !== null || !wallet.provider}
                        onClick={() => act(pos, "close")}
                        className="btn h-10 rounded-full bg-white/[0.07] px-5 text-sm font-semibold text-ink shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)] hover:bg-ink hover:text-bg disabled:opacity-50"
                      >
                        {busy === id ? "Closing…" : "Close"}
                      </button>
                    ) : perp?.status === 1 ? (
                      <button
                        type="button"
                        disabled={busy !== null || !wallet.provider}
                        onClick={() => act(pos, "settle")}
                        className="btn h-10 rounded-full bg-accent px-5 text-sm font-semibold text-bg hover:brightness-110 disabled:opacity-50"
                      >
                        {busy === id ? "Settling…" : "Settle"}
                      </button>
                    ) : (
                      <span className="text-[13px] text-faint">{state ? "Awaiting settlement" : "Market data unavailable"}</span>
                    )}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
                  <Cell label="Liquidation (YES)">
                    {!hasLoan ? (
                      "None"
                    ) : repaying ? (
                      "Loan being repaid"
                    ) : mk ? (
                      <>
                        <span className={mk.liquidatable ? "text-short" : ""}>{fmtPct(mk.liqProb)}</span>
                        <span className="block text-[13px] text-faint">{(Math.abs(mk.yesPrice - mk.liqProb) * 100).toFixed(1)} pts away</span>
                      </>
                    ) : (
                      "—"
                    )}
                  </Cell>
                  <Cell label="Health (TWAP)">
                    {mk
                      ? state?.expired || state?.resolved
                        ? "Ended"
                        : !hasLoan
                          ? "No loan"
                          : repaying
                            ? "Repaying loan"
                            : mk.liquidatable
                              ? "Below maintenance"
                              : "Meets maintenance"
                      : "—"}
                  </Cell>
                  <Cell label="Loan">{hasLoan ? `${fmtUsdc(pos.debt)} mUSDC` : "None"}</Cell>
                  <Cell label={`${token} tokens`}>{fmtUsdc(pos.tokens)}</Cell>
                </div>

                <p className="mt-3 text-[13px] leading-snug text-faint">
                  {repaying ? (
                    <span className="text-dim">
                      This market is near its end, so this position&apos;s loan is being repaid by selling part of it. What is left stays yours.{" "}
                    </span>
                  ) : mk?.liquidatable ? (
                    <span className="text-short">Below maintenance: a keeper can liquidate this position. </span>
                  ) : hasLoan && tradable && repayFrom != null ? (
                    <>From {fmtUtcDateTime(repayFrom)} this position&apos;s loan is repaid by selling part of it. </>
                  ) : null}
                  <a className="link whitespace-nowrap hover:text-ink" href={solscanAccountUrl(id, "devnet")} target="_blank" rel="noreferrer">
                    Position account {id.slice(0, 4)}…{id.slice(-4)}
                  </a>
                </p>
              </li>
            );
          })}
        </ul>
      )}
      {msg && (
        <div className="border-t border-white/[0.07] p-4">
          <Notice tone={msg.ok ? "dim" : "short"}>
            {msg.text}
            {msg.sig && (
              <>
                {" · "}
                <a className="link" href={solscanTxUrl(msg.sig, "devnet")} target="_blank" rel="noreferrer">
                  View transaction
                </a>
              </>
            )}
          </Notice>
        </div>
      )}
    </Panel>
    </div>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[13px] text-faint">{label}</div>
      <div className="num text-sm text-ink">{children}</div>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-4 py-8 text-center text-sm text-faint">{children}</p>;
}
