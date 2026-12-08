"use client";
import { STATS_URL } from "@/config/env";
import { usePolling } from "@/hooks/use-polling";
import { fmtNum } from "@/lib/format";
import { parseStats, type StatsBucket, type StatsPayload } from "@/lib/stats";
import { Notice } from "./ui";

const METRICS: { key: keyof StatsBucket; label: string; unit?: string; dp: number; note: string }[] = [
  { key: "users", label: "Users", dp: 0, note: "Distinct wallets that opened a position" },
  { key: "trades", label: "Trades", dp: 0, note: "Opens + closes + liquidations" },
  { key: "volume", label: "Volume on pm-AMM", unit: "mUSDC", dp: 0, note: "Leveraged notional routed through pm-AMM swaps" },
  { key: "pmAmmFees", label: "Fees paid to pm-AMM", unit: "mUSDC", dp: 2, note: "2% swap fee, entry and exit" },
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
          const h = data?.human?.[m.key];
          const b = data?.bot?.[m.key];
          const total = h !== undefined || b !== undefined ? (h ?? 0) + (b ?? 0) : undefined;
          return (
            <section key={m.key} className="app-card p-6">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[15px] font-semibold text-ink">{m.label}</h2>
                {m.unit && <span className="text-[13px] text-faint">{m.unit}</span>}
              </div>
              <div className="ls-display mt-4 text-[44px] text-ink tabular-nums">{total !== undefined ? fmtNum(total, m.dp) : "—"}</div>
              <div className="mt-6 grid grid-cols-2 gap-2">
                <Split label="Human" value={h} dp={m.dp} />
                <Split label="Bot" value={b} dp={m.dp} />
              </div>
              <p className="mt-3 text-[13px] text-faint">{m.note}</p>
            </section>
          );
        })}
      </div>

      <p className="text-[13px] leading-relaxed text-faint">
        Bots (keeper, vault, ladder) are counted separately from human traders so their activity never inflates the
        human numbers.{data?.updatedAt ? ` Updated ${fmtUtc(data.updatedAt)}.` : ""}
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
