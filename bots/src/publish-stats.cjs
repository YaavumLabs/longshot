// Publishes bots/data/stats.json (written by stats.cjs) as stats.json on a
// side branch of the GitHub repo, so the app can fetch it from
//   https://raw.githubusercontent.com/<STATS_REPO>/<STATS_BRANCH>/stats.json
// Set that URL as NEXT_PUBLIC_STATS_URL on the app's host. `main` is never
// touched; the side branch is created from main the first time.
//
//   node src/publish-stats.cjs
//
// Auth: GITHUB_TOKEN (contents: write on the repo) if set, else `gh auth token`.
require("./lib/env.cjs");
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const c = require("./lib/common.cjs");

const REPO = process.env.STATS_REPO || "YaavumLabs/longshot";
const BRANCH = process.env.STATS_BRANCH || "stats";
const FILE = "stats.json";
const API = "https://api.github.com";

if (!/^[\w.-]+\/[\w.-]+$/.test(REPO) || !/^[\w./-]+$/.test(BRANCH) || BRANCH === "main") {
  throw new Error(`STATS_REPO / STATS_BRANCH look wrong (${REPO} / ${BRANCH}); main is not allowed`);
}

function token() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return execFileSync("gh", ["auth", "token"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    throw new Error("no GitHub token: set GITHUB_TOKEN or run `gh auth login`");
  }
}

async function github(method, route, body) {
  const res = await fetch(`${API}${route}`, {
    method,
    headers: {
      Authorization: `Bearer ${token()}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "longshot-stats",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 404) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${route}: ${res.status} ${data.message || ""}`.trim());
  return data;
}

async function ensureBranch() {
  if (await github("GET", `/repos/${REPO}/branches/${encodeURIComponent(BRANCH)}`)) return;
  const main = await github("GET", `/repos/${REPO}/git/ref/heads/main`);
  if (!main) throw new Error(`${REPO} has no main branch to start ${BRANCH} from`);
  await github("POST", `/repos/${REPO}/git/refs`, { ref: `refs/heads/${BRANCH}`, sha: main.object.sha });
  console.log(`created branch ${BRANCH}`);
}

async function main() {
  const src = path.join(c.DATA_DIR, FILE);
  if (!fs.existsSync(src)) throw new Error(`${src} not found: run node src/stats.cjs first`);
  const text = fs.readFileSync(src, "utf8");
  const stats = JSON.parse(text);
  if (!stats.updatedAt || !stats.human || !stats.bot) throw new Error(`${src} is not a stats file`);

  await ensureBranch();
  const route = `/repos/${REPO}/contents/${FILE}`;
  const current = await github("GET", `${route}?ref=${encodeURIComponent(BRANCH)}`);
  await github("PUT", route, {
    message: `stats: ${stats.updatedAt}`,
    content: Buffer.from(text).toString("base64"),
    branch: BRANCH,
    ...(current ? { sha: current.sha } : {}),
  });
  console.log(`published ${stats.updatedAt} -> https://raw.githubusercontent.com/${REPO}/${BRANCH}/${FILE}`);
}

main().catch((e) => {
  console.error(`publish failed: ${e.message}`);
  process.exit(1);
});
