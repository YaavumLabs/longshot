"use client";
import { fmtTimeLeft } from "@/lib/format";
import { SOL_PER_TRADE } from "@/lib/gas";
import { useWallet } from "./wallet-provider";

type StepState = "done" | "active" | "waiting" | "failed";

interface Step {
  title: string;
  state: StepState;
  /** A second line: why it failed, or what to do. */
  note?: string;
}

const STATE_LABEL: Record<StepState, string> = { done: "Done", active: "Arriving…", waiting: "Next", failed: "Not yet" };
const STATE_COLOR: Record<StepState, string> = { done: "text-long", active: "text-ink", waiting: "text-faint", failed: "text-short" };

/**
 * First visit: the three things that have to happen before a trade can be signed, and where each
 * one stands. Renders nothing while the wallet is being read and once it holds mUSDC and SOL for
 * fees, so a returning visitor never sees it.
 */
export function WalletSetup() {
  const w = useWallet();
  if (w.status === "loading" || !w.publicKey) return null;
  // A failed balance read has its own message under the button.
  if (!w.balances && w.status !== "funding") return null;

  const hasUsdc = (w.balances?.usdc ?? 0) > 0;
  const hasSol = (w.balances?.sol ?? 0) >= SOL_PER_TRADE;
  if (hasUsdc && hasSol) return null;

  const funds: Step = { title: "1,000 test mUSDC from the pm-AMM faucet", state: "waiting" };
  if (hasUsdc) funds.state = "done";
  else if (w.status === "funding") funds.state = "active";
  else if (w.fund?.funded === false) {
    funds.state = "failed";
    funds.note =
      w.fund.status === 429
        ? `The faucet has hit its limit.${w.fund.retryAfterSecs ? ` Try again in ${fmtTimeLeft(w.fund.retryAfterSecs)}.` : ""}`
        : w.fund.reason;
  } else funds.note = "Open the wallet menu and choose Get test funds.";

  const fees: Step = { title: "Devnet SOL for transaction fees", state: "waiting" };
  if (hasSol) fees.state = "done";
  else if (hasUsdc && w.gasPending) fees.state = "active";
  else if (hasUsdc && w.gas?.funded === false) {
    fees.state = "failed";
    fees.note = w.gas.reason;
  }

  const steps: Step[] = [{ title: "Wallet made in this browser", state: "done" }, funds, fees];

  return (
    <div className="border-b border-white/[0.07] pb-5" aria-live="polite">
      <div className="label mb-1">Getting your wallet ready</div>
      <ol>
        {steps.map((s, i) => (
          <li key={s.title} className="py-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className={`text-[13px] ${s.state === "waiting" ? "text-faint" : "text-dim"}`}>
                <span className="num mr-2 text-faint">{i + 1}</span>
                {s.title}
              </span>
              <span className={`num shrink-0 text-right text-sm ${STATE_COLOR[s.state]} ${s.state === "active" ? "animate-pulse" : ""}`}>
                {STATE_LABEL[s.state]}
              </span>
            </div>
            {s.note && <p className="mt-0.5 pl-[18px] text-[13px] leading-snug text-faint">{s.note}</p>}
          </li>
        ))}
      </ol>
      <p className="mt-1 text-[13px] leading-snug text-faint">Play money on Solana devnet. Nothing here costs you anything.</p>
    </div>
  );
}
