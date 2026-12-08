"use client";
import { STATS_URL } from "@/config/env";
import { usePolling } from "@/hooks/use-polling";
import { fmtNum } from "@/lib/format";
import { parseStats, type StatsBucket, type StatsPayload } from "@/lib/stats";
import { Notice } from "./ui";

const METRICS: { key: keyof StatsBucket; label: string; unit?: string; dp: number; note: string }[] = [
  { key: "users", label: "Traders", dp: 0, note: "Wallets outside the team that opened a Longshot position" },
  { key: "trades", label: "Trades", dp: 0, note: "Opens, closes and liquidations of their positions" },
  { key: "volume", label: "Volume on pm-AMM", unit: "mUSDC", dp: 0, note: "Leveraged size their positions sent through pm-AMM swaps" },
  { key: "pmAmmFees", label: "Fees paid to pm-AMM", unit: "mUSDC", dp: 2, note: "2% swap fee, on entry and on exit" },
];

async function loadStats(): Promise<StatsPayload> {
  const res = await fetch(STATS_URL, { cache: "no-store" });
  if (!res.ok) throw new Error(`stats ${res.status}`);
  return parseStats(await res.json());
}

export function StatsView() {
  const stats = usePolling(loadStats, 60_000, STATS_URL || "none", Boolean(STATS_URL));
  const data = stats.data;

  return (
    <div className="flex flex-col gap-6">
      {!STATS_URL && (
        <Notice tone="dim">
          Protocol stats will appear after the first devnet report.
        </Notice>
      )}
      {stats.error && <Notice tone="short">Could not load stats: {stats.error}</Notice>}

      <div className="grid gap-4 sm:grid-cols-2">
        {METRICS.map((m) => {
          // The large number is human activity only. Team tests and the vault bot sit below it, apart.
          const h = data?.human?.[m.key];
          const t = data?.team?.[m.key];
          const b = data?.bot?.[m.key];
          return (
            <section key={m.key} className="app-card p-6">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[15px] font-semibold text-ink">{m.label}</h2>
                {m.unit && <span className="text-[13px] text-faint">{m.unit}</span>}
              </div>
              <div className="ls-display mt-4 text-[44px] text-ink tabular-nums">{h !== undefined ? fmtNum(h, m.dp) : "—"}</div>
              <p className="mt-1 text-[13px] text-faint">{m.note}</p>
              <div className="mt-5 grid grid-cols-2 gap-2">
                <Split label="Team tests" value={t} dp={m.dp} />
                <Split label="Vault bot" value={b} dp={m.dp} />
              </div>
            </section>
          );
        })}
      </div>

      <p className="text-[13px] leading-relaxed text-faint">
        The large numbers count Longshot positions from wallets outside the team, read from the program&apos;s events.
        Team tests are the builder and test wallets running end-to-end checks. The vault bot is the Fair-Value
        Vault: its numbers are its own swaps on the pm-AMM, not Longshot positions. Neither is added to the large
        numbers.{data?.updatedAt ? ` Updated ${fmtUtc(data.updatedAt)}.` : ""}
      </p>
    </div>
  );
}

function Split({ label, value, dp }: { label: string; value: number | undefined; dp: number }) {
  return (
    <div className="rounded-[16px] bg-white/[0.05] px-4 py-3">
      <div className="text-[13px] text-faint">{label}</div>
      <div className="num mt-1 text-base text-ink">{value !== undefined ? fmtNum(value, dp) : "—"}</div>
    </div>
  );
}

/** "2026-12-08T03:36:51Z" as "Dec 8, 03:36 UTC"; anything unparseable is shown as given. */
function fmtUtc(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${date}, ${time} UTC`;
}
