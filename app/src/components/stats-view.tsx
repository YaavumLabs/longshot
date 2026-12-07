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
    <div className="flex flex-col gap-5">
      {!STATS_URL && (
        <Notice tone="dim">
          Live stats are not wired up yet (NEXT_PUBLIC_STATS_URL is empty). Cards show “—” until the bots publish them.
        </Notice>
      )}
      {stats.error && <Notice tone="short">Could not load stats: {stats.error}</Notice>}

      <div className="grid gap-4 sm:grid-cols-2">
        {METRICS.map((m) => {
          const h = data?.human?.[m.key];
          const b = data?.bot?.[m.key];
          const total = h !== undefined || b !== undefined ? (h ?? 0) + (b ?? 0) : undefined;
          return (
            <section key={m.key} className="rounded-xl border border-line bg-panel p-4">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-medium text-ink">{m.label}</h2>
                {m.unit && <span className="text-[11px] text-faint">{m.unit}</span>}
              </div>
              <div className="num mt-3 text-3xl font-semibold text-ink">{total !== undefined ? fmtNum(total, m.dp) : "—"}</div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Split label="Human" value={h} dp={m.dp} dot="bg-long" />
                <Split label="Bot" value={b} dp={m.dp} dot="bg-accent" />
              </div>
              <p className="mt-3 text-[11px] text-faint">{m.note}</p>
            </section>
          );
        })}
      </div>

      <p className="text-[11px] text-faint">
        Bots (keeper, vault, ladder) are counted separately from human traders so their activity never inflates the
        human numbers.{data?.updatedAt ? ` Updated ${data.updatedAt}.` : ""}
      </p>
    </div>
  );
}

function Split({ label, value, dp, dot }: { label: string; value: number | undefined; dp: number; dot: string }) {
  return (
    <div className="rounded-md border border-line bg-panel-2 px-3 py-2">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-faint">
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
        {label}
      </div>
      <div className="num mt-0.5 text-sm text-ink">{value !== undefined ? fmtNum(value, dp) : "—"}</div>
    </div>
  );
}
