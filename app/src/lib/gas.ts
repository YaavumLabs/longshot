/** Client for /api/gas: devnet SOL for transaction fees from the team wallet. */

/** SOL one open needs: rent for the Position account (~0.00186) plus the fee. */
export const SOL_PER_TRADE = 0.002;
/** Below this, the app asks /api/gas for a top-up (the route checks the same line). */
export const GAS_TOP_UP_BELOW = 0.005;

export type GasResult =
  | { funded: true; sol: number; signature?: string }
  | { funded: false; reason: string; status?: number; retryAfterSecs?: number };

export async function requestGas(wallet: string): Promise<GasResult> {
  try {
    const res = await fetch("/api/gas", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet }),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; sol?: number; signature?: string };
    if (!res.ok) {
      const retry = Number(res.headers.get("Retry-After")) || undefined;
      return { funded: false, status: res.status, reason: body.error ?? `SOL drip ${res.status}`, retryAfterSecs: retry };
    }
    return { funded: true, sol: body.sol ?? 0, signature: body.signature };
  } catch {
    return { funded: false, reason: "Could not reach the SOL drip." };
  }
}
