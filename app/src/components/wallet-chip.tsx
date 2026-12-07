"use client";
import { useRef, useState } from "react";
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
    return <Chip>{w.error ?? "Creating wallet…"}</Chip>;
  }

  const dot =
    w.status === "ready" ? "bg-long" : w.status === "error" ? "bg-short" : "bg-accent live-dot";

  return (
    <details ref={menuRef} className="relative">
      <summary className="flex cursor-pointer items-center gap-2 rounded-md border border-line bg-panel px-2.5 py-1.5 text-sm hover:border-line-strong">
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
        <span className="num text-ink">{shortAddr(address)}</span>
        <span className="hidden text-faint sm:inline">|</span>
        <span className="num hidden text-dim sm:inline">
          {w.balances ? fmtNum(w.balances.usdc) : "—"} <span className="text-faint">mUSDC</span>
        </span>
        <span className="num hidden text-dim lg:inline">
          {w.balances ? fmtNum(w.balances.sol, 3) : "—"} <span className="text-faint">SOL</span>
        </span>
      </summary>
      <div className="absolute right-0 mt-2 w-72 rounded-lg border border-line-strong bg-panel p-3 shadow-2xl shadow-black/60">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-faint">Burner wallet · devnet</div>
            <div className="num mt-0.5 break-all text-xs text-dim">{address}</div>
          </div>
        </div>
        <div className="mb-3 grid grid-cols-2 gap-2">
          <Stat label="mUSDC" value={w.balances ? fmtNum(w.balances.usdc) : "—"} />
          <Stat label="SOL" value={w.balances ? fmtNum(w.balances.sol, 4) : "—"} />
        </div>
        {w.status === "funding" && <p className="mb-2 text-xs text-accent">Funding from the pm-AMM faucet…</p>}
        {w.error && <p className="mb-2 text-xs text-short">{w.error}</p>}
        <div className="grid gap-1.5">
          <MenuButton onClick={() => copy(address, "Address copied")}>Copy address</MenuButton>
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
            onClick={() => {
              w.refresh();
              say("Refreshing balances");
            }}
          >
            Refresh balances
          </MenuButton>
          <a
            className="rounded px-2.5 py-1.5 text-left text-sm text-dim hover:bg-panel-2 hover:text-ink"
            href={solscanAccountUrl(address, "devnet")}
            target="_blank"
            rel="noreferrer"
            onClick={close}
          >
            View on Solscan ↗
          </a>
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
        {flash && <p className="mt-2 text-xs text-long">{flash}</p>}
        <p className="mt-3 text-[11px] leading-snug text-faint">
          Key lives in this browser (localStorage). Devnet play money only.
        </p>
      </div>
    </details>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2 rounded-md border border-line bg-panel px-2.5 py-1.5 text-sm text-dim">
      <span className="live-dot h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
      {children}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-line bg-panel-2 px-2.5 py-2">
      <div className="text-[10px] uppercase tracking-wider text-faint">{label}</div>
      <div className="num text-sm text-ink">{value}</div>
    </div>
  );
}

function MenuButton({
  children,
  onClick,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded px-2.5 py-1.5 text-left text-sm hover:bg-panel-2 ${
        danger ? "text-short hover:text-short" : "text-dim hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
