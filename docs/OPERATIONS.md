# Operations

How to keep Longshot running on devnet: the keeper, ladder resolution and stats.
Every Longshot instruction the bots send is permissionless, so the keeper wallet
only needs SOL for fees. Ladder creation and resolution use the builder wallet,
because a pm-AMM market can only be resolved by its creator.

## One command

```bash
cd bots
node src/ops.cjs --ladder --publish  # add --vault to also run the Fair-Value Vault
node src/ops.cjs --ladder --dry-run  # same, but ladder and vault only print what they would do
```

`ops.cjs` runs:

| Job | When | What |
|---|---|---|
| `keeper.cjs` | always | TWAP crank every 15 s, liquidations (falls back to partial), loan repayment in the last taper band (partial sales that leave the rest of the position with its owner), `settle_market`, `settle_position`. Restarted if it exits: 5 s, doubling to 5 min, reset after 10 min up. |
| `vault.cjs` | always, with `--vault` | Fair-value trading. Restarted the same way. |
| `ladder.cjs resolve` | every `RESOLVE_MINS` (5) | Resolves our rungs past their end time with the published rule. Markets created by other wallets are skipped. |
| `ladder.cjs create` + `admin.cjs list` | with `--ladder`, when none of our rungs stays open for `LADDER_LEAD_MINS` (60) more | Starts the next ladder (`LADDER_ARGS`, default `--hours 6 --rungs 2 --step 1 --seed 50`) and lists it on Longshot. Needs mUSDC for the seed. |
| `stats.cjs` | every `STATS_MINS` (15) | Refreshes `bots/data/stats.json` and `app/public/stats.json`. |
| `publish-stats.cjs` | after each stats run, with `--publish` | Pushes `stats.json` to the `STATS_BRANCH` branch (default `stats`, created from main the first time; `main` is refused). |

Every line is prefixed with a UTC timestamp and the job name. Ctrl+C stops the
supervisor and its children.

New ladder rungs are written to `app/src/config/markets.json`. Commit that file
through a PR so the deployed app shows them.

## End-to-end check (go/no-go)

```bash
node src/e2e.cjs --dry-run          # preflight: SOL, mUSDC, pool liquidity, chosen market
node src/e2e.cjs --keeper           # full cycle; --keeper cranks inline if ops.cjs is not running
```

It opens a 5x long (`--collateral 5 --leverage 5`) on a live listed market,
taking our own ladder rungs first. It then buys NO in `--chunk` steps (100 mUSDC,
at most `--max-push` 2000) until spot is under the liquidation price, and waits
up to `--timeout` minutes for the keeper to liquidate. Finally it sells the NO
back. It needs `KEEPER_KEYPAIR_PATH` set to a wallet other than the trader, and
the preflight checks the market's open-interest and per-position caps (both from
V(P)) and suggests a `--collateral` that fits. Every step prints a Solscan link and is appended to
`bots/data/e2e.jsonl`. Exit code 0 means the position was liquidated.

The builder wallet trades in this test, so `stats.cjs` reports its trades under
`team` (plus any `TEAM_WALLETS`), never as human activity.

## Live stats for the app

The `/stats` page fetches `NEXT_PUBLIC_STATS_URL`. Set it on the app's host to

```
https://raw.githubusercontent.com/YaavumLabs/longshot/stats/stats.json
```

GitHub serves that file with CORS open and a cache of about 5 minutes, so with
`STATS_MINS=15` the page is never more than about 20 minutes behind. Human
activity (Longshot program events) and bot activity (the vault's own log) stay
in separate sections of the file. Run `--publish` on the machine that runs the
vault, because the bot numbers come from its local log.

## Settings (`.env` at the repo root)

| Variable | Default | |
|---|---|---|
| `RPC_URL` | public devnet | Use a dedicated devnet RPC (Helius, QuickNode, ...) for an always-on keeper: the public one rate-limits. |
| `KEYPAIR_PATH` | | Builder wallet: pays fees, creates and resolves ladders. |
| `KEEPER_KEYPAIR_PATH` | `KEYPAIR_PATH` | Keeper wallet; needs only SOL for fees. Use a separate wallet whenever the builder wallet also trades (`e2e.cjs` requires it): a wallet cannot liquidate its own position. |
| `RESOLVE_MINS` | 5 | |
| `STATS_MINS` | 15 | |
| `LADDER_LEAD_MINS` | 60 | |
| `LADDER_ARGS` | `--hours 6 --rungs 2 --step 1 --seed 50` | |
| `TEAM_WALLETS` | | Comma-separated wallets whose Longshot trades count as team tests, not human. The builder wallet is always included. |
| `STATS_REPO` / `STATS_BRANCH` | `YaavumLabs/longshot` / `stats` | Where `--publish` writes. |
| `GITHUB_TOKEN` | `gh auth token` | Needs contents:write on `STATS_REPO`. Never logged. |

## Keeping it up

The supervisor restarts its children; something must restart the supervisor
itself when the machine reboots.

- **Linux VPS:** `pm2 start bots/src/ops.cjs --name longshot -- --ladder && pm2 save && pm2 startup`,
  or a `systemd` unit with `Restart=always`. `tmux` works for a demo but does not survive a reboot.
- **Windows:** a Task Scheduler task "At log on" running
  `node C:\path\to\longshot\bots\src\ops.cjs --ladder` with "Start in" set to the `bots` folder.

Check it is alive: the log shows `update_twap` for every live market at least once a minute.
