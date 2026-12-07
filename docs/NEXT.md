# Next steps (deadline: Wed Dec 9, 2:30 AM IST = Tue Dec 8, 21:00 UTC)

## Program (P1)
- [ ] `anchor build` on Linux/macOS/WSL; fix any SBF-only issues (stack frames, CU).
- [ ] `anchor keys sync`, deploy to devnet, commit the new program id.
- [ ] Spike first: `open_position` CPI swap on a real devnet market. Measure CU of the whole tx
      (pm-AMM swap alone is 500k-680k CU; budget is 1.4M).
- [ ] Spike: `list_market` + `update_twap` on a live market; compare TWAP with the SDK price.
- [ ] Integration test script: open 5x long → vault bot moves price → liquidate → resolve → settle.
- [ ] Go/no-go at H12-14 (≈ Tue 3-5 AM IST): fresh burner opens 5x, TWAP moves PnL,
      liquidation succeeds, settle reads a resolved market.

## Bots (P2)
- [ ] `pnpm install`, `.env` with a Helius/OrbitFlare devnet RPC.
- [ ] `node bots/src/vault.cjs --dry-run --once` against the ladder, then live.
- [ ] Keeper running continuously from H6; liquidation path tested with a deliberately thin position.

## App (P3)
- [ ] Copy `target/idl/longshot.json` into `app/src/lib/longshot/idl/`; wire open/close.
- [ ] Positions with live PnL from `program.account.position.all()` filtered by owner.
- [ ] Stats page reads `/stats.json` (written by `bots/src/stats.cjs`).
- [ ] Deploy to Vercel; test from a fresh browser (burner funds itself).

## Markets, data, story (P4)
- [ ] First ladder live by H4: `node bots/src/ladder.cjs create --hours 6 --rungs 2`.
- [ ] Resolve rungs on time: `node bots/src/ladder.cjs resolve`.
- [ ] X posts with the one-tap link from H14; count human vs bot activity separately.
- [ ] Demo video (2 min), README final pass, Solscan links for open / liquidation / settlement.

## Cut list (cut from the top)
1. LP deposit/withdraw for outside depositors (team seeds the pool).
2. More than one expiry per ladder.
3. Shield page polish.
4. Per-wallet (vs per-position) open-interest cap.

Never cut: open/close long and short, liquidation, settlement from the resolution account,
one-tap burner trading, live pm-AMM trades from the vault, the stats page.
