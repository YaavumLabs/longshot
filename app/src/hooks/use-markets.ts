"use client";
import { useMemo } from "react";
import type { PublicKey } from "@solana/web3.js";
import type { MarketAccount } from "@pm-amm/sdk";
import { POLL_MS } from "@/config/env";
import { useWallet } from "@/components/wallet-provider";
import { fetchMarkets } from "@/lib/pm-amm-kit/pm-amm-helpers";
import { usePolling, type PollState } from "./use-polling";

/** pm-AMM markets, read in ONE RPC call, polled every 15 s while visible. */
export function useMarkets(pubkeys: PublicKey[]): PollState<(MarketAccount | null)[]> {
  const { readClient } = useWallet();
  const key = useMemo(() => pubkeys.map((p) => p.toBase58()).join(","), [pubkeys]);
  return usePolling(
    () => (pubkeys.length ? fetchMarkets(readClient, pubkeys) : Promise.resolve([])),
    POLL_MS,
    key,
  );
}
