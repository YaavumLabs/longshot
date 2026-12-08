# Longshot

![Longshot: leverage the odds. A ticket for a 3x long on SOL > $58.80 with its liquidation level.](docs/img/share-card.png)

**Trade the odds, not just the outcome.** Go 2-5x long or short on the probability of any
[pm-AMM](https://predict-pm-amm.dev) prediction market on Solana. Every position is backed by
real pm-AMM tokens, marked by a TWAP computed on-chain from the pm-AMM reserves, and settled
from the pm-AMM resolution.

**Live app (Solana devnet, play money): https://longshot-odds.vercel.app**

**Demo video (1:39): https://youtu.be/zEYqzYEtou8**

Try it in a minute, with nothing to install:

1. Open [longshot-odds.vercel.app/try](https://longshot-odds.vercel.app/try). The app makes a wallet
   in your browser and funds it with test mUSDC and a little SOL for fees.
2. You land on the ticket of a market that is open now. To pick another, for example a "SOL > $K"
   rung on the next ladder, use the Markets page.
3. Choose long or short and the leverage. The ticket shows the position size, the fees and the
   liquidation level before you open.
4. Close it from "Your positions". If you keep it, its loan is repaid from the position in the last
   10% of the market's life, and what is left settles when the market resolves.

> Built for the [Solana Perps & Prediction Markets Hackathon](https://hackathons.solana.com/hackathons/perps-and-prediction-markets)
> (main track + Best use of the pm-AMM). Devnet only, mock USDC.

## The problem

A prediction market gives you the odds, but you can only buy YES or NO at 1x. If you think
"SOL > $62 by 18:00" at 40% is too low, $100 of YES makes about $25 on a move to 50%. Perp
traders are used to leverage, a liquidation price and one-click long/short; for odds, none of
that exists.

## How it works

| Step | What happens on-chain |
|---|---|
| **Open** | The trader posts mUSDC collateral, picks long/short and 2-5x. The Longshot program borrows the rest from its lending pool and **CPIs into the pm-AMM `swap`**: longs buy YES, shorts buy NO. The tokens sit in program custody. |
| **Mark** | `update_twap` (permissionless) reads the pm-AMM `Market` reserves and computes `P = Φ((y − x) / L_eff)` on-chain, folded into a time-weighted average. No price keeper, no off-chain oracle. Anyone can call it; the app calls it in the same transaction as an open when the mark is old. |
| **Risk** | Open interest per side is capped to a share of the pm-AMM pool value `V(P) = L_eff · φ(u)` (half of it on devnet), and one position to a quarter of that cap. `V(P)` shrinks with `√(T − t)`. Max leverage tapers 5x → 3x → 2x → close-only as expiry nears, and maintenance margin rises with it (5% → 8% → 12%). |
| **Close** | The program sells the tokens on the pm-AMM, repays the pool and sends the rest to the trader. |
| **Liquidate** | Anyone can liquidate when equity at the TWAP is below maintenance. The sell must fill within a set distance of the TWAP value, so a liquidator cannot dump into a price they pushed. |
| **Repay loans** | In the close-only band, the last 10% of a market's life, maintenance is 99.99%, so every position that still has a loan can be liquidated. The keeper sells only what repays the loan (`liquidate_partial`) and the rest of the tokens stay with the trader. No loan is left when the market resolves. |
| **Settle** | After the pm-AMM market resolves, `settle_market` redeems the winning tokens 1:1 (CPI `claim_winnings`) and `settle_position` pays each position for the tokens it still holds. Nobody sets the final price. |

Worked example: $100 at 5x long on a market at 40%. $500 notional, the pm-AMM takes its 2% fee,
~1,225 YES tokens, $400 borrowed. Liquidation at ≈34%. If the odds move to 50%, the tokens are
worth ~$612 against $400 of debt: about +$112 on $100 (≈ +$100 after the 2% exit fee), versus
~+$25 at 1x.

**Costs are real:** the pm-AMM charges 2% on the USDC leg of every swap, so a 5x position pays
about 10% of its collateral to open and again to close. The trade ticket shows this.

**Naming note:** positions end when their market resolves, and their leverage ends a little
earlier, so technically these are dated futures on the odds, with a perp-style trading experience.

## Why the pm-AMM

- **A continuous, well-defined probability.** `P = Φ((y − x)/L_eff)` is computable on-chain
  from one account, so the mark needs no oracle.
- **Depth we can cap risk against.** `V(P)` tells the program how much open interest the pool can
  absorb, and because `L_eff = L₀·√(T − t)` shrinks toward expiry, the cap tightens exactly when
  jump risk grows. An order book can be empty on a new market; LMSR and constant-product pools
  do not decay depth this way; a parimutuel pool has no continuous price at all.
- **Every Longshot trade is a pm-AMM trade.** A 5x position puts 5x its collateral through the
  pm-AMM on open and again on close: volume and fees on the pm-AMM, not on a side venue.

## How it compares

Four other entries in this hackathon that we know of also put leverage or perps next to prediction
markets. This is what their READMEs say on Dec 8, 2026. We did not test their apps.

| Project | What you trade | Price it relies on | Where the trade happens | Leverage and liquidation |
|---|---|---|---|---|
| **Longshot** | Long or short on the YES odds of a binary pm-AMM market | A TWAP the program computes on-chain from the pm-AMM market's own reserves. No oracle and no price keeper | The PREDICT pm-AMM program, by CPI: every open and close is a swap there, the position holds its YES or NO tokens, and settlement is its `claim_winnings`. We resolve our ladder markets by hand from the Phoenix mark | 2-5x from a lending pool. Liquidation at the TWAP with a bounded fill, open interest capped to the pm-AMM pool value `V(P)`, loans repaid before resolution |
| [Bands](https://github.com/udaysehgal/bands) | A range of SOL's next close, over the legs of a pm-AMM group market | None for liquidation: it sells first and reverts if the position turns out to be healthy. Pyth for settlement | The PREDICT pm-AMM program, by CPI from its own margin program. Its keeper settles the markets | Up to 3x on one or two ranges from a lending pool. Positions are wound down 10 minutes before the close |
| [If Only](https://github.com/RohanGlitched/if-only) | Perps on SOL, BTC and ETH inside the YES or the NO "world" of an event | Pyth spot plus skew for the perps. Its own pm-AMM, of the same construction, prices the event | Its own program and vault. Twin markets on the PREDICT program are created and awaiting liquidity | Margin in conditional dollars. Liquidation on a 10-minute average of each world's premium |
| [Swing](https://github.com/Nughair/swing-perps) | Perps on the YES odds of Polymarket markets | A keeper mirrors Polymarket's midpoint and signs each update | Its own program and LP pool, filled at the oracle price | Up to 5x, tapering to 1x before resolution. Margin on the worst-case loss |
| [Mecha](https://github.com/danelerr/mecha) | Cover that pays if SOL touches a perp's liquidation price within a few hours | The Phoenix SOL mark, watched by its keeper | Each cover is a market on the PREDICT pm-AMM program and the cover is its YES token. No program of its own | No leverage |

What is specific to Longshot: the mark is a TWAP computed on-chain from the pm-AMM's reserves, the
open-interest cap follows the pm-AMM's own depth, and positions settle through the pm-AMM's
`claim_winnings`. As with Bands and Mecha, every trade is a trade on the PREDICT program, so the
volume and fees land there.

What the others do that Longshot does not: Bands prices where SOL closes and not only up or down.
If Only pays the network fees for its users and has an Android app. Swing lists markets that are
not on Solana and pays funding to LPs. Mecha's cover pays on a touch and reads the trader's
Phoenix position, while Longshot's Shield pays only at expiry from a liquidation price typed by
hand.

## Components

| Path | What | Built in the hackathon |
|---|---|---|
| `programs/longshot` | Anchor program: config, pool, markets, positions, on-chain TWAP, CPI swap, liquidation, settlement | Yes |
| `bots/` | Keeper (TWAP crank, liquidations, settlement), Fair-Value Vault (prices ladders from Phoenix, trades the gap), Strike Ladder factory, admin and stats scripts | Yes |
| `app/` | Next.js app: landing page, one-tap burner wallet with a fee-SOL drip, markets, trade ticket with size limits and liquidation price, positions, Shield preset, stats | Yes |

**Strike Ladders.** The factory creates a row of "SOL > $K at T" pm-AMM markets per expiry,
seeded at fair value instead of 50%. Resolution rule: **YES if the Phoenix SOL mark price (close
of the last 1-minute candle that opened before the end time) is above K.** Every resolution is
logged with the candle it used.

**Shield.** A UI preset for perp traders: enter your perp's liquidation price and Longshot
pre-fills a short on the nearest "SOL > $K" market. It pays if SOL is below K **at the market's
expiry**; it does not pay if SOL only touches K and recovers.

## Trust assumptions and limits

- **Market resolution is manual.** pm-AMM markets are resolved by their creator after expiry.
  We list our own ladder markets and resolve them by the rule above.
- **Price manipulation is reduced, not solved.** The TWAP has a minimum sample interval and a
  per-sample clamp, liquidations use the TWAP only, and open interest is capped to pool depth.
  A well-funded attacker can still move a thin pm-AMM market.
- **Liquidation needs a fill near the mark.** A liquidation sale must land within
  `liq_max_slippage_bps` (plus the 2% fee) of the TWAP value. In a thin market or after a price
  gap the full sale can revert. `liquidate_partial` then sells part of the position under the
  same bound and repays debt with it; the keeper falls back to 1/2, 1/4 and 1/10 of the position.
  A partial sells at most half and leaves at least 1 USDC of value, so no dust is left behind.
  If even a tenth cannot fill, the position waits for the price to recover or for settlement at
  expiry, which books any bad debt. A partial pays the liquidator a bonus only from proceeds
  above the debt. Closes that leave debt unpaid must meet the same bound. The bound is 15% on
  devnet, wider than the 5 to 12% maintenance margin, so a liquidation that fills at the edge of
  it still leaves bad debt.
- **Admin.** Only the program's upgrade authority can initialize it; the admin then sets risk
  parameters, lists markets and manages pool liquidity. Settlement payouts owed to positions are
  reserved in the pool and cannot be lent out or withdrawn.
- **No loan is carried into resolution, as long as a keeper runs.** At resolution a token jumps
  to 0 or 1. A position that still had a loan would be paid in full if it won and would leave its
  loan with the pool if it lost, so a long and a short of the same size would be a sure profit
  paid by the pool. We measured it: +46% for a 2x pair and +94% for a 3x pair
  (`tests/litesvm`, with the 20% maintenance the last band had at first). The last band is now
  99.99%, the keeper repays every loan there by selling part of the position, and the same pair
  only pays fees. This needs a keeper online in the last 10% of each market and sales that fill
  inside the slippage bound. A loan still open at resolution is lost by the pool if its side
  loses.
- **Loan repayment is a liquidation.** The program has no separate instruction for it. In the last
  band anyone may also liquidate a whole position that still has a loan and take the 10% bonus on
  what is left after the loan. Our keeper sells only what repays the loan, and falls back to a
  full liquidation when a partial sale cannot do it (what would stay is worth less than 1 mUSDC,
  or the sale does not fill). A repayment instruction with no bonus is the next change to the
  program.
- **A market that is never resolved locks its positions.** After the end time nothing can be
  closed or liquidated, and settlement needs the pm-AMM resolution. If the creator never resolves
  a market, its positions and the pool's loans on it stay locked. There is no void path yet.
- **A close that leaves debt unpaid does not check the age of the TWAP.** `close_position` holds
  such a fill to the liquidation bound against the TWAP, but unlike `liquidate` it does not
  require a fresh TWAP. With an old mark the bound is weaker.
- **Small markets take small positions.** Because of the caps above, a thinly seeded market can be
  too small for 5x at the 1 mUSDC minimum collateral. The ticket shows the largest size and
  leverage that fit, and starts from them.
- **A trade can be rejected when the price moves.** Swaps carry a 1% slippage tolerance. The app
  quotes from the live market at the moment of the click. If the price moves further before the
  transaction lands, the pm-AMM rejects the swap and the trade has to be sent again.
- **The burner wallet is for devnet only.** Its key sits unencrypted in the browser's storage.
  Clearing site data loses it; the wallet menu can export it first.
- **Test funds can come from a team wallet.** The pm-AMM faucet gives a new burner 1,000 mUSDC but
  sends devnet SOL only during events, and the public devnet airdrop is closed. The faucet also
  has a daily cap for everyone who uses it. The app's `/api/gas` route sends 0.02 devnet SOL from
  a team wallet to a burner that is short of SOL, and 50 mUSDC with it when the faucet has refused
  and the burner holds none. It is rate-limited per wallet and per IP; the limits are kept in
  memory per server instance, so they reset on a redeploy. The team wallet's stock of both is
  finite. When it is empty and the faucet is at its cap, new users cannot trade.
- **Devnet only, mock USDC (mUSDC).** The pm-AMM program has the same address on mainnet; this
  project never uses mainnet.
- **Leveraged event contracts raise regulatory questions** that would need answers before any
  mainnet launch.

## Open-source components used

- [`@pm-amm/sdk`](https://www.npmjs.com/package/@pm-amm/sdk) 0.2.0 and its IDL (`idls/pm_amm.json`), used for the CPI client.
- pm-AMM hackathon kit from [predict-pm-amm.dev](https://predict-pm-amm.dev): `burner.ts`,
  `useBurnerWallet.ts`, `pm-amm-helpers.ts` (copied into `app/src/lib/pm-amm-kit/`; we added
  error handling to `useBurnerWallet.ts`; a CommonJS port is in `bots/src/lib/pm-amm-helpers.cjs`).
- [Anchor](https://www.anchor-lang.com) 1.2, [`libm`](https://crates.io/crates/libm) (normal CDF on-chain).
- Phoenix public REST (`perp-api.phoenix.trade`, read-only) for the SOL reference price.
- UI libraries in the app: [Motion](https://motion.dev) (landing page scroll and hover animation, segmented
  controls), [Recharts](https://recharts.org) (SOL and odds charts), [NumberFlow](https://number-flow.barvian.me)
  (animated numbers). The landing page and the share card set their headlines in [Sora](https://fonts.google.com/specimen/Sora)
  (OFL; the share card's copy and license are in `app/assets/fonts/`).

Everything else in this repo was written during the hackathon (from Dec 7, 2026).

## Run it

Requirements: Rust, [Solana CLI + Anchor 1.2](https://www.anchor-lang.com/docs/installation)
(Linux/macOS or WSL), Node 20+, pnpm.

```bash
pnpm install
cp bots/.env.example .env              # set RPC_URL and KEYPAIR_PATH

# program
anchor build && anchor keys sync && anchor build
anchor deploy --provider.cluster devnet
pnpm idl --target                      # copy the IDL into idls/ and the app
cargo test -p longshot                 # math unit tests (no validator needed)
pnpm idl                               # regenerate the IDL on the host, no Anchor CLI needed

# bootstrap (builder wallet)
node bots/src/fair.cjs                 # preview fair values from Phoenix
node bots/src/ladder.cjs create --hours 6 --rungs 2 --step 1 --seed 300
node bots/src/admin.cjs init           # from the upgrade-authority (deploy) wallet
node bots/src/admin.cjs seed 500
node bots/src/admin.cjs list           # lists every market in app/src/config/markets.json

# run (always-on host: one supervisor, see docs/OPERATIONS.md)
node bots/src/ops.cjs --ladder         # keeper with restarts + scheduled resolve, ladders, stats
# or each bot on its own
node bots/src/keeper.cjs               # TWAP crank + liquidations + settlement
node bots/src/vault.cjs                # fair-value trading on the pm-AMM
node bots/src/ladder.cjs resolve       # after expiry
node bots/src/stats.cjs                # traction numbers → app/public/stats.json
node bots/src/e2e.cjs --keeper         # go/no-go: open → push price → liquidation, with Solscan links

cp app/.env.example app/.env.local     # set NEXT_PUBLIC_LONGSHOT_PROGRAM_ID, and GAS_WALLET_SECRET for fee SOL
pnpm dev
```

## Status

Program: [`FRoD1VomMq7REawzX3e8UYfqdb3XPn8tF9bmQzFHzYja`](https://solscan.io/account/FRoD1VomMq7REawzX3e8UYfqdb3XPn8tF9bmQzFHzYja?cluster=devnet) on devnet.

The binary on devnet is not a verified build. It was deployed on Dec 7, 2026 at 13:18 UTC (slot
530474887), after the last change to the program's code, and is 526,400 bytes with sha256
`69b691a720f7d27bb3b473ffc53bb6c65e61fcddafab20d6c2e6ed471c347f30`:

```bash
solana program dump FRoD1VomMq7REawzX3e8UYfqdb3XPn8tF9bmQzFHzYja longshot.so -u devnet
sha256sum longshot.so
LONGSHOT_SO=$PWD/longshot.so cargo test -p longshot-litesvm -- --test-threads=1   # the integration tests on that binary
```

The deploy build is `anchor build` (Anchor 1.2.2, Agave 4.1.2, see [docs/BUILD.md](docs/BUILD.md)).
CI builds the same source with `cargo build-sbf --tools-version v1.54`, which gives a different
file (559,592 bytes), so the two do not match byte for byte. The integration tests pass on both.

| Item | State |
|---|---|
| Program compiles (host), math unit tests pass, incl. price check vs a live devnet market | Done |
| pm-AMM `Market` byte layout read from live devnet accounts | Verified |
| IDL generated from the program; app wired to it (lint, types, build, all routes 200) | Done |
| Independent pre-launch review of the program; high and medium findings fixed | Done |
| SBF build and devnet deploy; config and pool initialized, pool seeded, ladder markets listed | Done |
| Open and close, long and short, through the pm-AMM CPI on devnet (table below) | Done |
| App live at [longshot-odds.vercel.app](https://longshot-odds.vercel.app); from a fresh browser: burner, faucet, fee SOL, then open and close, long and short (table below) | Done |
| End-to-end go/no-go (`bots/src/e2e.cjs`): 5x long → price pushed down → keeper liquidates | GO |
| Ladder rungs resolved on schedule by the Phoenix rule and markets settled by the keeper | Done |
| Loans repaid in the last band: a long and short pair held to resolution only pays fees (LiteSVM, on the devnet binary). The parameter is set on devnet ([transaction](https://solscan.io/tx/sFDFCCAsHgQkYDrisZNGFCPAL3sXsfueLiwuVJTMWo5iaW29BM3iYA55DPggtBL9HZZZgST9L32fs8t7ta7LyVL?cluster=devnet)); the keeper's repayment has not run on devnet yet | Done |
| Keeper, resolver, fair-value vault and stats publisher running under `ops.cjs` | Running |

Devnet transactions (compute units from the confirmed transactions; the limit is 1.4M per tx):

| Step | CU | Transaction |
|---|---|---|
| Open long, 3x (includes the `update_twap` crank and the pm-AMM swap) | 615,622 | [Solscan](https://solscan.io/tx/5ehRLtz1q4y1RSE7FMQbx6jYgWBHDmu7Rp5cvitvHkqMATkUB5GxjggWXZxenxB3DDDSw1LwFiDi8TC2NwUaU6rM?cluster=devnet) |
| Open short, 3x | 615,254 | [Solscan](https://solscan.io/tx/3UiLdx1UESdEr5me2Rtn4MfJYTzXSdxgT4dyc33NVaePYiFT2rTkhmZX8xE9va4jHRbhxQKmVDZsHL2MkYeBarzP?cluster=devnet) |
| Close short | 510,046 | [Solscan](https://solscan.io/tx/4GuRJUwrEWt4qA25FBYG2ZznS3TnLF9D1hEz9wak5ZGAjSyXGbfFzjHXBwWBWmKaWbbuDxe8nFTAfCk5wQmpf7Jx?cluster=devnet) |
| Close long | 524,661 | [Solscan](https://solscan.io/tx/BvitLCbGcp74RBGr4pfAgZ4sXWZgjPL5UhhVGdp3mGyMLQdN1NopRCUDcLoBF43hMD9RAsieXWcYADmsfsYvbnW?cluster=devnet) |
| Liquidation by the keeper (e2e run) | 570,256 | [Solscan](https://solscan.io/tx/4fxz9HodZjJRgG233fztdc8MTvmnbkb82rgHznLrYjLUBeiYQ3m23Kc2D8K8yYFCdm7s8shKYSURueQPqdx4AdzH?cluster=devnet) |
| From the live app, fresh browser: open long, 3x | 672,386 | [Solscan](https://solscan.io/tx/66QfbQVaCUbGd6gY6pfEAghQH2UmxM1wxvs6nQPaEbKx8PcoMiCgry3C9gnbNNEekAoqYV4KUFW6YraqqTMK8xPQ?cluster=devnet) |
| From the live app: open short, 3x | 684,953 | [Solscan](https://solscan.io/tx/2sUHarYsa5gJBexHP64nm5ZDXdXpCXrLbAzQNhRUyedSLnxCCzUxhaqEtDhLPJTWgcnobrDo42eLR3XDwoyZPfbE?cluster=devnet) |
| From the live app: close long | 567,640 | [Solscan](https://solscan.io/tx/5Yrsw8oK6owHTkKpysFZHEGeQDRQmn9nhyzGH8b88a8VCt6jN79v3VtXuKbHCGpgvgYyb7vccjZ4AxuU9QdZQ4yM?cluster=devnet) |
| From the live app: close short | 568,626 | [Solscan](https://solscan.io/tx/nJDKS3kaHGxKX4u5wymERJeMCahB2rdegjsecH2fQNM9DHd3wiqL2dzTTB4XefSeamZLX6TqxzEJpXvttCWUiK4?cluster=devnet) |
| Ladder rung resolved NO (Phoenix mark $59 < K $59.83) | n/a | [Solscan](https://solscan.io/tx/7GZc1hKKwfZzR4DMFrHRXtyLgq7wLVEx6LGCrzqHPCWrgZg9s5ircgXQTGsuADjaauefk7LCBS4VmSLwMH3rAm9?cluster=devnet) |
| Market settled by the keeper | n/a | [Solscan](https://solscan.io/tx/3eoYNF5LHoLxWcD48bufvBEMJHJZFkQYXXyWDyU4L3pgSimf7TGFeMF4AyFQpXZUnmFkdrLCUd9KSPqQ9SzeYvj5?cluster=devnet) |

What the live run showed:

- The e2e liquidation left 0.38 mUSDC of bad debt in the pool: the e2e pushes the price well
  past the liquidation point on purpose, in a 50 mUSDC market.
- The first ladder rungs were seeded with 50 mUSDC each. With 3.7 hours left their position caps
  were 2.4 to 4.1 mUSDC, which fits only 2x to 3.5x at the 1 mUSDC minimum collateral. The caps
  scale with the seed and shrink toward expiry.
- The first close from the live app failed with the pm-AMM's `SlippageExceeded`: another trade had
  moved the price, and the app had quoted from a read up to 15 seconds old. The app now quotes from
  the live market at the click.
- The pm-AMM faucet gave new wallets mUSDC but no SOL, so no new user could sign a trade until the
  app got its own fee-SOL drip.
- On Dec 8 the faucet reached its daily cap at about 05:50 UTC, after a burst of claims, and
  answered "try again in 8 h" for the rest of the day. No new wallet got mUSDC, in any app that
  uses it. The app now falls back to a team wallet for a first 50 mUSDC.
- The bots run on one machine against the public devnet RPC, which rate-limits (HTTP 429);
  every call retries with backoff.
- Team wallets (builder, keeper, vault) are reported apart from human traders on the stats page.

Live numbers: [longshot-odds.vercel.app/stats](https://longshot-odds.vercel.app/stats), read from
[`stats.json`](https://raw.githubusercontent.com/YaavumLabs/longshot/stats/stats.json) on the `stats`
branch, which the bots update from the program's events. The large numbers count positions from
wallets outside the team. Team tests and the vault bot are listed below them and never added in.

To check the numbers on-chain: every Longshot trade reaches the pm-AMM as a swap signed by the
program's authority address,
[`639bFN5eZNp68or4WduKhXebdwpNxe5tBNuhmpZjKjdw`](https://solscan.io/account/639bFN5eZNp68or4WduKhXebdwpNxe5tBNuhmpZjKjdw?cluster=devnet),
so on the pm-AMM side all Longshot volume shows under that one address. The traders are the
signers of those transactions, which is what `bots/src/stats.cjs` counts from the program's events.

![The stats page on Dec 8, 05:26 UTC: 0 traders outside the team; team tests 5 wallets, 17 trades and 52 mUSDC; vault bot 74 swaps and 370 mUSDC.](docs/img/stats.png)

The screenshot is from Dec 8, 05:26 UTC, before the app was announced: no trader outside the team
yet, 17 trades from team test wallets and 74 swaps from the vault bot.

## Team

Built by [YaavumLabs](https://github.com/YaavumLabs) for the Solana Perps & Prediction Markets Hackathon.

- [gnanam1990](https://github.com/gnanam1990): program, bots and devnet operations
- [Vasanthdev2004](https://github.com/Vasanthdev2004): app, landing page and deployment

## License

MIT, see [LICENSE](LICENSE). Third-party components keep their own licenses (see above).
