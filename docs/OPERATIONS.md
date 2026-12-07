# Operations

How to keep Longshot running on devnet: the keeper, ladder resolution and stats.
Every Longshot instruction the bots send is permissionless, so the keeper wallet
only needs SOL for fees. Ladder creation and resolution use the builder wallet,
because a pm-AMM market can only be resolved by its creator.

## One command

```bash
cd bots
node src/ops.cjs --ladder            # add --vault to also run the Fair-Value Vault
node src/ops.cjs --ladder --dry-run  # same, but ladder and vault only print what they would do
```

`ops.cjs` runs:

| Job | When | What |
|---|---|---|
| `keeper.cjs` | always | TWAP crank every 15 s, liquidations (falls back to partial), `settle_market`, `settle_position`. Restarted if it exits: 5 s, doubling to 5 min, reset after 10 min up. |
| `vault.cjs` | always, with `--vault` | Fair-value trading. Restarted the same way. |
| `ladder.cjs resolve` | every `RESOLVE_MINS` (5) | Resolves our rungs past their end time with the published rule. Markets created by other wallets are skipped. |
| `ladder.cjs create` + `admin.cjs list` | with `--ladder`, when none of our rungs stays open for `LADDER_LEAD_MINS` (60) more | Starts the next ladder (`LADDER_ARGS`, default `--hours 6 --rungs 2 --step 1 --seed 50`) and lists it on Longshot. Needs mUSDC for the seed. |
| `stats.cjs` | every `STATS_MINS` (15) | Refreshes `bots/data/stats.json` and `app/public/stats.json`. |

Every line is prefixed with a UTC timestamp and the job name. Ctrl+C stops the
supervisor and its children.

New ladder rungs are written to `app/src/config/markets.json`. Commit that file
through a PR so the deployed app shows them.

## Settings (`.env` at the repo root)

| Variable | Default | |
|---|---|---|
| `RPC_URL` | public devnet | Use a dedicated devnet RPC (Helius, QuickNode, ...) for an always-on keeper: the public one rate-limits. |
| `KEYPAIR_PATH` | | Builder wallet: pays fees, creates and resolves ladders. |
| `RESOLVE_MINS` | 5 | |
| `STATS_MINS` | 15 | |
| `LADDER_LEAD_MINS` | 60 | |
| `LADDER_ARGS` | `--hours 6 --rungs 2 --step 1 --seed 50` | |

## Keeping it up

The supervisor restarts its children; something must restart the supervisor
itself when the machine reboots.

- **Linux VPS:** `pm2 start bots/src/ops.cjs --name longshot -- --ladder && pm2 save && pm2 startup`,
  or a `systemd` unit with `Restart=always`. `tmux` works for a demo but does not survive a reboot.
- **Windows:** a Task Scheduler task "At log on" running
  `node C:\path\to\longshot\bots\src\ops.cjs --ladder` with "Start in" set to the `bots` folder.

Check it is alive: the log shows `update_twap` for every live market at least once a minute.
