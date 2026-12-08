import bs58 from "bs58";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { RPC_URL, USDC_MINT } from "@/config/env";
import { GAS_TOP_UP_BELOW } from "@/lib/gas";

/**
 * Test funds from a team wallet: devnet SOL for transaction fees, and mUSDC when the wallet has none.
 *
 * The pm-AMM faucet gives a new burner 1,000 mUSDC but sends devnet SOL only during events, and
 * the public devnet airdrop is closed, so a new user could hold mUSDC and still not be able to
 * sign a trade. The faucet also has a daily cap for everyone who uses it: on Dec 8, 2026 it was
 * reached before 06:00 UTC and no new wallet got mUSDC for the next twelve hours.
 *
 * So this route sends, in one transaction, to a wallet that asks:
 *   - DRIP_SOL, if it has less than GAS_TOP_UP_BELOW SOL;
 *   - DRIP_USDC mUSDC, if it holds none (the app asks only after the faucet has refused).
 *
 * Limits are per server instance (in memory): one drip per wallet per 10 minutes, a few per IP per
 * hour, fewer mUSDC drips per IP per day, and a daily cap. Devnet only, play money, so this is enough.
 */

const DRIP_SOL = Number(process.env.GAS_DRIP_SOL) || 0.02;
/** mUSDC for a wallet that holds none. Small next to the faucet's 1,000: the team's stock is finite. */
const DRIP_USDC = Number(process.env.GAS_DRIP_USDC) || 50;
const USDC_DECIMALS = 6;
/** Rent for the recipient's mUSDC account, which the team wallet pays when it has to create it. */
const TOKEN_ACCOUNT_RENT_SOL = 0.0021;
const IP_USDC_LIMIT = 3;
const IP_USDC_WINDOW_MS = 24 * 60 * 60_000;
/** The gas wallet keeps this much back, so a drained wallet still answers with a clear error. */
const RESERVE_SOL = 0.05;
const WALLET_GAP_MS = 10 * 60_000;
const IP_LIMIT = 4;
const IP_WINDOW_MS = 60 * 60_000;
const DAILY_CAP = Number(process.env.GAS_DAILY_CAP) || 400;

const byWallet = new Map<string, number>();
const byIp = new Map<string, number[]>();
const usdcByIp = new Map<string, number[]>();
let day = { start: Date.now(), count: 0 };

function gasWallet(): Keypair | null {
  const raw = process.env.GAS_WALLET_SECRET?.trim();
  if (!raw) return null;
  try {
    const bytes = raw.startsWith("[") ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw);
    return Keypair.fromSecretKey(bytes);
  } catch {
    return null;
  }
}

function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

function fail(error: string, status: number, retryAfterSecs?: number) {
  return Response.json(
    { error },
    { status, headers: retryAfterSecs ? { "Retry-After": String(Math.ceil(retryAfterSecs)) } : undefined },
  );
}

export async function POST(request: Request) {
  const payer = gasWallet();
  if (!payer) return fail("The SOL drip is not set up on this deployment.", 503);

  let owner: PublicKey;
  try {
    const body = (await request.json()) as { wallet?: unknown };
    owner = new PublicKey(String(body.wallet));
    if (!PublicKey.isOnCurve(owner.toBytes())) throw new Error("off curve");
  } catch {
    return fail("Send {\"wallet\": \"<base58 address>\"}.", 400);
  }
  const wallet = owner.toBase58();
  const now = Date.now();

  if (now - day.start > 86_400_000) day = { start: now, count: 0 };
  if (day.count >= DAILY_CAP) return fail("The SOL drip has hit its daily limit.", 429, (day.start + 86_400_000 - now) / 1000);

  const last = byWallet.get(wallet);
  if (last && now - last < WALLET_GAP_MS) return fail("This wallet got SOL a few minutes ago.", 429, (last + WALLET_GAP_MS - now) / 1000);

  const ip = clientIp(request);
  const recent = (byIp.get(ip) ?? []).filter((t) => now - t < IP_WINDOW_MS);
  if (recent.length >= IP_LIMIT) return fail("Too many SOL requests from this network.", 429, (recent[0] + IP_WINDOW_MS - now) / 1000);

  const connection = new Connection(RPC_URL, "confirmed");
  const ownerUsdc = getAssociatedTokenAddressSync(USDC_MINT, owner);
  const payerUsdc = getAssociatedTokenAddressSync(USDC_MINT, payer.publicKey);
  try {
    const [sol, usdc, reserve, stock] = await Promise.all([
      connection.getBalance(owner),
      connection.getTokenAccountBalance(ownerUsdc).catch(() => null),
      connection.getBalance(payer.publicKey),
      connection.getTokenAccountBalance(payerUsdc).catch(() => null),
    ]);
    const needsSol = sol < GAS_TOP_UP_BELOW * LAMPORTS_PER_SOL;
    const needsUsdc = !usdc || Number(usdc.value.amount) === 0;
    if (!needsSol && !needsUsdc) return Response.json({ ok: true, sol: 0, usdc: 0, note: "Wallet already has test funds." });

    const usdcRaw = Math.round(DRIP_USDC * 10 ** USDC_DECIMALS);
    const usdcToday = (usdcByIp.get(ip) ?? []).filter((t) => now - t < IP_USDC_WINDOW_MS);
    if (needsUsdc) {
      if (usdcToday.length >= IP_USDC_LIMIT) {
        return fail("This network already got test mUSDC today.", 429, (usdcToday[0] + IP_USDC_WINDOW_MS - now) / 1000);
      }
      if (!stock || Number(stock.value.amount) < usdcRaw) return fail("The team's test mUSDC has run out for now. Try again later.", 503);
    }
    const lamports = needsSol ? Math.round(DRIP_SOL * LAMPORTS_PER_SOL) : 0;
    const cost = lamports + (needsUsdc ? TOKEN_ACCOUNT_RENT_SOL * LAMPORTS_PER_SOL : 0);
    if (reserve < cost + RESERVE_SOL * LAMPORTS_PER_SOL) return fail("The SOL drip is empty right now. Try again later.", 503);

    // Count the attempt before sending, so parallel requests cannot double up.
    byWallet.set(wallet, now);
    byIp.set(ip, [...recent, now]);
    if (needsUsdc) usdcByIp.set(ip, [...usdcToday, now]);
    day.count += 1;

    const tx = new Transaction();
    if (needsUsdc) {
      tx.add(
        createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, ownerUsdc, owner, USDC_MINT),
        createTransferCheckedInstruction(payerUsdc, USDC_MINT, ownerUsdc, payer.publicKey, usdcRaw, USDC_DECIMALS),
      );
    }
    if (needsSol) tx.add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: owner, lamports }));
    const signature = await sendAndConfirmTransaction(connection, tx, [payer], { commitment: "confirmed" });
    return Response.json({ ok: true, signature, sol: needsSol ? DRIP_SOL : 0, usdc: needsUsdc ? DRIP_USDC : 0 });
  } catch (e) {
    byWallet.delete(wallet);
    const msg = e instanceof Error ? e.message : String(e);
    console.error("gas drip failed", wallet, msg);
    return fail("Could not send SOL right now. Try again in a minute.", 502);
  }
}
