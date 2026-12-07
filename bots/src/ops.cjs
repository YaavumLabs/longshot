// Operations supervisor: one command that keeps Longshot's bots running on an
// always-on machine. No dependencies beyond Node.
//
//   keeper.cjs            always on, restarted with backoff if it exits     (#7)
//   vault.cjs             same, with --vault                                 (#8)
//   ladder.cjs resolve    every RESOLVE_MINS, resolves rungs past end time  (#6)
//   ladder.cjs create     with --ladder: when none of our rungs is open for
//    + admin.cjs list     at least LADDER_LEAD_MINS more, start a new ladder (#6)
//   stats.cjs             every STATS_MINS; with --publish also pushes
//    + publish-stats.cjs  stats.json to the `stats` branch for the app      (#16)
//
//   node src/ops.cjs [--vault] [--ladder] [--publish] [--dry-run]
//
// --dry-run passes --dry-run to ladder and vault and skips publishing; the
// keeper has no dry mode and still runs. Stop with Ctrl+C: children stop too.
require("./lib/env.cjs");
const { spawn } = require("child_process");
const path = require("path");
const c = require("./lib/common.cjs");

const has = (flag) => process.argv.includes(flag);
const DRY = has("--dry-run");
const minutes = (name, def) => Number(process.env[name] || def) * 60_000;
const RESOLVE_EVERY = minutes("RESOLVE_MINS", 5);
const STATS_EVERY = minutes("STATS_MINS", 15);
const LADDER_LEAD_SECS = Number(process.env.LADDER_LEAD_MINS || 60) * 60;
const LADDER_ARGS = (process.env.LADDER_ARGS || "--hours 6 --rungs 2 --step 1 --seed 50").split(/\s+/).filter(Boolean);

const RESTART_MIN_MS = 5_000;
const RESTART_MAX_MS = 5 * 60_000;
/** A child that stayed up this long is healthy again: restart quickly next time. */
const HEALTHY_MS = 10 * 60_000;

const children = new Set();
let stopping = false;

function log(label, line) {
  console.log(`${new Date().toISOString()} [${label}] ${line}`);
}

/** Starts `node src/<script> ...args`, prefixing its output with the label. */
function start(script, args, label) {
  const child = spawn(process.execPath, [path.join(__dirname, script), ...args], {
    cwd: path.join(__dirname, ".."),
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.add(child);
  for (const stream of [child.stdout, child.stderr]) {
    let buf = "";
    stream.on("data", (chunk) => {
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const l of lines) if (l.trim()) log(label, l);
    });
  }
  child.on("exit", () => children.delete(child));
  return child;
}

/** Runs a script to completion; resolves with its exit code. */
function runOnce(script, args, label) {
  return new Promise((resolve) => {
    const child = start(script, args, label);
    child.on("error", (e) => {
      log(label, `failed to start: ${e.message}`);
      resolve(1);
    });
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

/** Keeps a long-running script alive, restarting it with exponential backoff. */
function supervise(script, args, label) {
  let delay = RESTART_MIN_MS;
  const launch = () => {
    const startedAt = Date.now();
    const child = start(script, args, label);
    child.on("exit", (code, signal) => {
      if (stopping) return;
      if (Date.now() - startedAt >= HEALTHY_MS) delay = RESTART_MIN_MS;
      log("ops", `${label} exited (${signal || code}); restarting in ${delay / 1000}s`);
      setTimeout(launch, delay);
      delay = Math.min(delay * 2, RESTART_MAX_MS);
    });
  };
  launch();
}

/** Runs `job` now and then every `ms`, never two at once. */
function every(ms, name, job) {
  let busy = false;
  const tick = async () => {
    if (busy || stopping) return;
    busy = true;
    try {
      await job();
    } catch (e) {
      log("ops", `${name} failed: ${e.message}`);
    } finally {
      busy = false;
    }
  };
  tick();
  setInterval(tick, ms);
}

/** True when one of `wallet`'s ladder rungs stays open for at least the lead time. */
function hasOpenRung(wallet) {
  const cutoff = c.nowSecs() + LADDER_LEAD_SECS;
  return c.readListedMarkets().some((m) => m.creator === wallet && m.strike && m.endTs > cutoff);
}

async function ladderJob(wallet) {
  const dry = DRY ? ["--dry-run"] : [];
  await runOnce("ladder.cjs", ["resolve", ...dry], "resolve");
  if (!has("--ladder") || hasOpenRung(wallet)) return;
  log("ops", "no open ladder rung: creating the next ladder");
  const code = await runOnce("ladder.cjs", ["create", ...LADDER_ARGS, ...dry], "ladder");
  if (code === 0 && !DRY) await runOnce("admin.cjs", ["list"], "list");
}

async function statsJob() {
  const code = await runOnce("stats.cjs", [], "stats");
  if (code === 0 && has("--publish") && !DRY) await runOnce("publish-stats.cjs", [], "publish");
}

function stop() {
  if (stopping) return;
  stopping = true;
  log("ops", "stopping");
  for (const child of children) child.kill();
  setTimeout(() => process.exit(0), 2_000).unref();
}

(function main() {
  const wallet = c.loadKeypair("KEYPAIR_PATH").publicKey.toBase58();
  log("ops", `wallet ${wallet}, RPC ${c.RPC_URL}${DRY ? ", dry run" : ""}`);
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  supervise("keeper.cjs", [], "keeper");
  if (has("--vault")) supervise("vault.cjs", DRY ? ["--dry-run"] : [], "vault");
  every(RESOLVE_EVERY, "ladder", () => ladderJob(wallet));
  every(STATS_EVERY, "stats", statsJob);
})();
