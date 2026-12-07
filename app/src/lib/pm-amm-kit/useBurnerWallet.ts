// Copied from https://predict-pm-amm.dev (pm-AMM hackathon kit). Not written by the Longshot team.
"use client";
/**
 * React hook: a funded devnet burner wallet + a signing pm-AMM client.
 *
 *   const { client, publicKey, balances, status, error, refresh } = useBurnerWallet();
 *   await client?.send.swap(market, "usdcToYes", 5_000_000, minOut);
 *   refresh();
 *
 * See burner.ts for the DEVNET-ONLY caveat.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Connection, Keypair } from "@solana/web3.js";
import type { PmAmmClient } from "@pm-amm/sdk";
import {
  DEVNET,
  type Balances,
  createBurnerClient,
  fundBurner,
  type FundResult,
  exportBurner,
  getBalances,
  importBurner,
  loadOrCreateBurner,
  resetBurner,
} from "./burner";

export type BurnerStatus = "loading" | "funding" | "ready" | "error";

export function useBurnerWallet(opts: { storageKey?: string; rpc?: string } = {}) {
  const { storageKey, rpc = DEVNET.rpc } = opts;
  const connection = useMemo(() => new Connection(rpc, "confirmed"), [rpc]);
  const [keypair, setKeypair] = useState<Keypair | null>(null);
  const [balances, setBalances] = useState<Balances | null>(null);
  const [status, setStatus] = useState<BurnerStatus>("loading");
  const [error, setError] = useState<string | null>(null);

  // localStorage only exists in the browser: create/load after mount (SSR-safe).
  useEffect(() => {
    try {
      setKeypair(loadOrCreateBurner(storageKey));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("error");
    }
  }, [storageKey]);

  const client: PmAmmClient | null = useMemo(
    () => (keypair ? createBurnerClient(connection, keypair) : null),
    [connection, keypair],
  );

  const active = useRef<Keypair | null>(null);
  const pending = useRef<Keypair | null>(null);
  const [fund, setFund] = useState<FundResult | null>(null);

  const refresh = useCallback(async () => {
    if (!keypair || active.current !== keypair) return;
    try {
      const next = await getBalances(connection, keypair.publicKey);
      if (active.current !== keypair) return;
      setBalances(next);
      setError(null);
      setStatus("ready");
      return next;
    } catch {
      if (active.current !== keypair) return;
      setBalances(null);
      setError("Could not read devnet balances. Refresh to retry.");
      setStatus("error");
    }
  }, [connection, keypair]);

  const requestFunds = useCallback(async (automatic = false) => {
    if (!keypair || active.current !== keypair || pending.current === keypair) return;
    const key = `longshot:faucet:${keypair.publicKey.toBase58()}`;
    if (automatic && Date.now() - Number(localStorage.getItem(key)) < 600_000) return;
    localStorage.setItem(key, String(Date.now()));
    pending.current = keypair;
    setFund(null);
    setStatus("funding");
    try {
      const result = await fundBurner(connection, keypair.publicKey);
      if (active.current !== keypair) return;
      setFund(result);
      await refresh();
    } finally {
      if (pending.current === keypair) pending.current = null;
    }
  }, [connection, keypair, refresh]);

  useEffect(() => {
    if (!keypair) return;
    active.current = keypair;
    let cancelled = false;
    setFund(null);
    setBalances(null);
    setError(null);
    setStatus("loading");
    refresh().then(next => {
      if (!cancelled && next?.sol === 0 && next.usdc === 0) void requestFunds(true);
    });
    return () => {
      cancelled = true;
      active.current = null;
    };
  }, [keypair, refresh, requestFunds]);

  // Keypair.publicKey is a getter that returns a NEW PublicKey on every access:
  // returning it raw would re-run every effect that depends on it on every
  // render (an endless RPC loop). Memoize it on the keypair.
  const publicKey = useMemo(() => keypair?.publicKey ?? null, [keypair]);

  return {
    publicKey,
    client,
    connection,
    balances,
    status,
    error,
    refresh,
    fund,
    requestFunds,
    /** Base58 secret, e.g. for a "copy my wallet" button. */
    exportKey: () => exportBurner(storageKey),
    /** Switch to an exported wallet (e.g. the same user on another device). */
    importKey: (secret: string) => setKeypair(importBurner(secret, storageKey)),
    /** Drop this wallet and start over with a new, freshly funded one. */
    reset: () => {
      resetBurner(storageKey);
      setKeypair(loadOrCreateBurner(storageKey));
    },
  };
}
