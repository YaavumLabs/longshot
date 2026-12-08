"use client";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AnchorProvider } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { PM_AMM_PROGRAM_ID, RPC_URL, USDC_MINT } from "@/config/env";
import { GAS_TOP_UP_BELOW, requestGas, type GasResult } from "@/lib/gas";
import { useBurnerWallet } from "@/lib/pm-amm-kit/useBurnerWallet";

type BurnerWallet = ReturnType<typeof useBurnerWallet>;

export interface WalletContextValue extends BurnerWallet {
  /** Read-only pm-AMM client on the same connection (works before the burner exists). */
  readClient: PmAmmClient;
  /** Signing Anchor provider (burner), or null until the wallet is ready. */
  provider: AnchorProvider | null;
  /** Last answer from the team SOL drip (/api/gas), or null before any request. */
  gas: GasResult | null;
  gasPending: boolean;
  /** Ask the team SOL drip for fee SOL. */
  requestGas: () => Promise<void>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

/** Do not re-ask the drip automatically for the same wallet within this window. */
const AUTO_GAP_MS = 10 * 60_000;

export function WalletProvider({ children }: { children: ReactNode }) {
  const wallet = useBurnerWallet({ storageKey: "longshot", rpc: RPC_URL });
  const { connection, client, publicKey, balances, status, refresh } = wallet;
  const readClient = useMemo(
    () => PmAmmClient.readOnly(connection, PM_AMM_PROGRAM_ID, USDC_MINT),
    [connection],
  );
  const provider = useMemo(() => (client ? client.requireProvider() : null), [client]);

  // The pm-AMM faucet sends mUSDC but devnet SOL only during events, and it has a daily cap for all
  // of its users. So fee SOL comes from the team drip, and so does a little mUSDC when the wallet
  // still has none. Ask once the wallet has been read (and the faucet has answered) and is short of SOL.
  const [gasAnswer, setGasAnswer] = useState<{ address: string; result: GasResult } | null>(null);
  const [gasPending, setGasPending] = useState(false);
  const inFlight = useRef(false);
  const address = publicKey?.toBase58() ?? null;
  const gas = gasAnswer?.address === address ? gasAnswer.result : null;

  const askGas = useCallback(
    async (automatic: boolean) => {
      if (!address || inFlight.current) return;
      const key = `longshot:gas:${address}`;
      try {
        if (automatic && Date.now() - Number(localStorage.getItem(key)) < AUTO_GAP_MS) return;
        localStorage.setItem(key, String(Date.now()));
      } catch {
        // Storage blocked: still ask, the server rate-limits.
      }
      inFlight.current = true;
      setGasPending(true);
      try {
        const result = await requestGas(address);
        setGasAnswer({ address, result });
        if (result.funded && (result.sol > 0 || result.usdc > 0)) await refresh();
      } finally {
        inFlight.current = false;
        setGasPending(false);
      }
    },
    [address, refresh],
  );

  const needsGas = status === "ready" && !!balances && balances.sol < GAS_TOP_UP_BELOW;
  useEffect(() => {
    if (!needsGas) return;
    // Deferred, so a balance that flickers during a refresh does not fire a request, and a new
    // wallet's faucet request (status "funding") gets to go first.
    const timer = setTimeout(() => void askGas(true), 400);
    return () => clearTimeout(timer);
  }, [needsGas, askGas]);

  const value: WalletContextValue = {
    ...wallet,
    readClient,
    provider,
    gas,
    gasPending,
    requestGas: () => askGas(false),
  };
  return <WalletContext value={value}>{children}</WalletContext>;
}

export function useWallet(): WalletContextValue {
  const ctx = use(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside <WalletProvider>");
  return ctx;
}
