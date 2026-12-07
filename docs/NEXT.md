# Plan

Deadline: **Wed Dec 9, 02:30 IST = Tue Dec 8, 21:00 UTC.**

The plan lives in GitHub milestones and issues, one issue per task, with steps and a "done when":
https://github.com/YaavumLabs/longshot/milestones

| Milestone | Target (IST) |
|---|---|
| M1 · Program live on devnet | Mon Dec 7, 23:00 |
| M2 · Markets and bots running | Tue Dec 8, 03:00 |
| M3 · Go/no-go: full trade cycle | Tue Dec 8, 05:00 |
| M4 · App live | Tue Dec 8, 10:00 |
| M5 · Traction | Tue Dec 8, 23:00 |
| M6 · Submission | Wed Dec 9, 02:30 (hard) |

## How to claim work

1. Pick an open, unassigned issue from the earliest open milestone. P0 before P1.
2. Assign yourself (`gh issue edit <n> --add-assignee @me`) and comment that you started.
3. Branch `<n>-short-name` from `main`, open a PR with `Closes #<n>`.
4. If you stop, unassign yourself and leave a note on where you got to.

Blocked? Comment on the issue with what blocks it and link the blocking issue.

## Cut list (cut from the top)

1. LP deposit/withdraw for outside depositors (team seeds the pool).
2. More than one expiry per ladder.
3. Shield page polish.
4. Partial liquidation (#13).
5. Per-wallet (vs per-position) open-interest cap.

Never cut: open/close long and short, liquidation, settlement from the resolution account,
one-tap burner trading, live pm-AMM trades from the vault, the stats page.
