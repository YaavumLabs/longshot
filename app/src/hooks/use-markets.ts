"use client";
import { useMemo } from "react";
import type { PublicKey } from "@solana/web3.js";
import type { MarketAccount } from "@pm-amm/sdk";
import { POLL_MS } from "@/config/env";
import { useLongshotStatus } from "./use-longshot-status";
import { fetchPerpMarkets } from "@/lib/longshot/client";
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

/** On-chain listings for a directory or Shield ladder, in a single batch. */
export function useListings(pubkeys: PublicKey[]) {
  const { connection } = useWallet();
  const status = useLongshotStatus();
  const listing = usePolling(
    () => fetchPerpMarkets(connection, pubkeys),
    POLL_MS,
    pubkeys.map(p => p.toBase58()).join(","),
    Boolean(status?.ready && pubkeys.length),
  );
  return { ...listing, status };
}
