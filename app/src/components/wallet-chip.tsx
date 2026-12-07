"use client";
import { useEffect, useRef, useState } from "react";
import NumberFlow from "@number-flow/react";
import { solscanAccountUrl } from "@pm-amm/sdk";
import { POSITIONS_POLL_MS } from "@/config/env";
import { usePolling } from "@/hooks/use-polling";
import { fmtNum, shortAddr } from "@/lib/format";
import { useWallet } from "./wallet-provider";

export function WalletChip() {
  const w = useWallet();
  const [flash, setFlash] = useState<string | null>(null);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const address = w.publicKey?.toBase58() ?? null;

  // Keep balances fresh (cheap: 2 calls / 30 s, paused when the tab is hidden).
  usePolling(() => w.refresh(), POSITIONS_POLL_MS, address ?? "none", w.status === "ready");

  // Close on a click outside or Escape.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const el = menuRef.current;
      if (el?.open && !el.contains(e.target as Node)) el.removeAttribute("open");
    };
    const onKey = (e: KeyboardEvent) => {
      const el = menuRef.current;
      if (e.key === "Escape" && el?.open) {
        el.removeAttribute("open");
        el.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const say = (msg: string) => {
    setFlash(msg);
    setTimeout(() => setFlash(null), 1800);
  };
  const copy = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      say(msg);
    } catch {
      window.prompt("Copy:", text);
    }
  };
  const close = () => menuRef.current?.removeAttribute("open");

  if (!address) {
    return (
      <span className="flex h-9 items-center gap-2 rounded-md border border-line bg-panel px-3 text-[13px] text-dim">
        <span className="live-dot h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
        {w.error ?? "Creating wallet…"}
      </span>
    );
  }

  const unfunded = w.fund?.funded === false;
  const dot = unfunded ? "bg-accent" : w.status === "ready" ? "bg-long" : w.status === "error" ? "bg-short" : "bg-accent live-dot";

  return (
    <details ref={menuRef} className="group relative">
      <summary
        aria-label={`Burner wallet ${shortAddr(address)}`}
        className="btn flex h-9 cursor-pointer items-center gap-2.5 rounded-md border border-line bg-panel px-3 text-sm hover:border-line-strong group-open:border-line-strong"
      >
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
        <span className="num text-ink">{shortAddr(address)}</span>
        {w.fund?.funded === false && <span className="text-[13px] text-accent">{w.fund.status === 429 ? "Faucet busy" : "Not funded"}</span>}
        <span className="hidden h-4 w-px bg-line-strong sm:block" aria-hidden="true" />
        <span className="num hidden text-dim sm:inline">
          {w.balances ? fmtNum(w.balances.usdc) : "—"} <span className="text-faint">mUSDC</span>
        </span>
        <svg className="h-3 w-3 text-faint transition-transform duration-150 group-open:rotate-180" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="absolute right-0 z-40 mt-2 max-h-[75dvh] w-80 overflow-auto rounded-lg border border-line-strong bg-panel shadow-2xl shadow-black/50">
        <div className="border-b border-line p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Burner wallet</span>
            <span className="inline-flex h-6 items-center rounded-sm border border-accent/30 bg-accent-deep/40 px-2 text-[13px] font-medium text-accent">Devnet</span>
          </div>
          <button
            type="button"
            onClick={() => copy(address, "Address copied")}
            className="num mt-2 w-full rounded-sm text-left text-[13px] break-all text-dim transition-colors hover:text-ink"
            title="Copy address"
          >
            {address}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-px border-b border-line bg-line">
          <Balance label="mUSDC" value={w.balances?.usdc ?? null} dp={2} />
          <Balance label="SOL for fees" value={w.balances?.sol ?? null} dp={4} />
        </div>
        <div className="space-y-2 p-4">
          <button
            type="button"
            disabled={w.status === "funding" || w.status === "loading"}
            onClick={() => w.requestFunds()}
            className="btn h-11 w-full rounded-md bg-accent text-sm font-semibold text-bg hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {w.status === "funding" ? "Funding…" : "Get test funds"}
          </button>
          <p role="status" className="min-h-5 text-[13px] text-dim">
            {w.fund?.funded
              ? "Funded. Test mUSDC and SOL received."
              : w.fund?.funded === false &&
                (w.fund.status === 429
                  ? `Faucet busy. Try again ${w.fund.retryAfterSecs ? `in ${Math.ceil(w.fund.retryAfterSecs / 60)} min` : "later"}.`
                  : `Funding failed. ${w.fund.reason}`)}
          </p>
          {w.error && <p className="text-[13px] text-short">{w.error}</p>}
        </div>
        <div className="grid border-t border-line p-2">
          <MenuButton onClick={() => copy(address, "Address copied")}>Copy address</MenuButton>
          <MenuButton
            onClick={() => {
              w.refresh();
              say("Refreshing balances");
            }}
          >
            Refresh balances
          </MenuButton>
          <a
            className="flex h-10 items-center rounded-sm px-2.5 text-sm text-dim transition-colors hover:bg-panel-2 hover:text-ink"
            href={solscanAccountUrl(address, "devnet")}
            target="_blank"
            rel="noreferrer"
            onClick={close}
          >
            View on Solscan
          </a>
          <MenuButton
            onClick={() => {
              const key = w.exportKey();
              if (!key) return;
              if (window.confirm("Copy your SECRET key? Anyone with it controls this devnet wallet. It imports into Phantom.")) {
                copy(key, "Secret key copied");
              }
            }}
          >
            Export secret key
          </MenuButton>
          <MenuButton
            danger
            onClick={() => {
              if (window.confirm("Throw this wallet away and create a new, freshly funded one? Open positions stay with the old key.")) {
                w.reset();
                close();
              }
            }}
          >
            Reset wallet
          </MenuButton>
        </div>
        <div className="border-t border-line px-4 py-3">
          {flash ? <p className="text-[13px] text-long">{flash}</p> : <p className="text-[13px] leading-snug text-faint">The key lives in this browser. Devnet play money only.</p>}
        </div>
      </div>
    </details>
  );
}

function Balance({ label, value, dp }: { label: string; value: number | null; dp: number }) {
  return (
    <div className="bg-panel px-4 py-3">
      <div className="label">{label}</div>
      <div className="num mt-0.5 text-lg text-ink">
        {value === null ? "—" : <NumberFlow value={value} locales="en-US" format={{ minimumFractionDigits: dp, maximumFractionDigits: dp }} />}
      </div>
    </div>
  );
}

function MenuButton({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-10 items-center rounded-sm px-2.5 text-left text-sm transition-colors hover:bg-panel-2 ${
        danger ? "text-short" : "text-dim hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
