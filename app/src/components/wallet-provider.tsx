"use client";
import { createContext, use, useMemo, type ReactNode } from "react";
import type { AnchorProvider } from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { PM_AMM_PROGRAM_ID, RPC_URL, USDC_MINT } from "@/config/env";
import { useBurnerWallet } from "@/lib/pm-amm-kit/useBurnerWallet";

type BurnerWallet = ReturnType<typeof useBurnerWallet>;

export interface WalletContextValue extends BurnerWallet {
  /** Read-only pm-AMM client on the same connection (works before the burner exists). */
  readClient: PmAmmClient;
  /** Signing Anchor provider (burner), or null until the wallet is ready. */
  provider: AnchorProvider | null;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const wallet = useBurnerWallet({ storageKey: "longshot", rpc: RPC_URL });
  const { connection, client } = wallet;
  const readClient = useMemo(
    () => PmAmmClient.readOnly(connection, PM_AMM_PROGRAM_ID, USDC_MINT),
    [connection],
  );
  const provider = useMemo(() => (client ? client.requireProvider() : null), [client]);
  const value: WalletContextValue = { ...wallet, readClient, provider };
  return <WalletContext value={value}>{children}</WalletContext>;
}

export function useWallet(): WalletContextValue {
  const ctx = use(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside <WalletProvider>");
  return ctx;
}
