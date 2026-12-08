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
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { RPC_URL, USDC_MINT } from "@/config/env";
import { GAS_TOP_UP_BELOW } from "@/lib/gas";

/**
 * Devnet SOL for transaction fees, sent from a team wallet.
 *
 * The pm-AMM faucet gives a new burner 1,000 mUSDC but sends devnet SOL only during events, and
 * the public devnet airdrop is closed, so a new user could hold mUSDC and still not be able to
 * sign a trade. This route sends a small amount of SOL to a wallet that:
 *   - has less than GAS_TOP_UP_BELOW SOL (so it really needs fees), and
 *   - already holds mUSDC (so it came through the faucet and can trade).
 *
 * Limits are per server instance (in memory): one drip per wallet per 10 minutes, a few per IP per
 * hour, and a daily cap. Devnet only, play money, so this is enough.
 */

const DRIP_SOL = Number(process.env.GAS_DRIP_SOL) || 0.02;
/** The gas wallet keeps this much back, so a drained wallet still answers with a clear error. */
const RESERVE_SOL = 0.05;
const WALLET_GAP_MS = 10 * 60_000;
const IP_LIMIT = 4;
const IP_WINDOW_MS = 60 * 60_000;
const DAILY_CAP = Number(process.env.GAS_DAILY_CAP) || 400;

const byWallet = new Map<string, number>();
const byIp = new Map<string, number[]>();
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
  try {
    const [sol, usdc, reserve] = await Promise.all([
      connection.getBalance(owner),
      connection.getTokenAccountBalance(getAssociatedTokenAddressSync(USDC_MINT, owner)).catch(() => null),
      connection.getBalance(payer.publicKey),
    ]);
    if (sol >= GAS_TOP_UP_BELOW * LAMPORTS_PER_SOL) return Response.json({ ok: true, sol: 0, note: "Wallet already has SOL for fees." });
    if (!usdc || Number(usdc.value.amount) === 0) return fail("Get test mUSDC first, then SOL for fees.", 409);
    const lamports = Math.round(DRIP_SOL * LAMPORTS_PER_SOL);
    if (reserve < lamports + RESERVE_SOL * LAMPORTS_PER_SOL) return fail("The SOL drip is empty right now. Try again later.", 503);

    // Count the attempt before sending, so parallel requests cannot double up.
    byWallet.set(wallet, now);
    byIp.set(ip, [...recent, now]);
    day.count += 1;

    const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: owner, lamports }));
    const signature = await sendAndConfirmTransaction(connection, tx, [payer], { commitment: "confirmed" });
    return Response.json({ ok: true, signature, sol: DRIP_SOL });
  } catch (e) {
    byWallet.delete(wallet);
    const msg = e instanceof Error ? e.message : String(e);
    console.error("gas drip failed", wallet, msg);
    return fail("Could not send SOL right now. Try again in a minute.", 502);
  }
}
