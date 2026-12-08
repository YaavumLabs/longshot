# LiteSVM integration tests

Longshot runs against the **real pm-AMM program** (and Metaplex token metadata, which pm-AMM calls when it creates a market), loaded from binaries dumped from devnet. Each test creates its own 6-decimal collateral mint and pm-AMM markets, so no devnet funds are needed.

```bash
anchor build                      # or: cargo build-sbf --tools-version v1.54 --manifest-path programs/longshot/Cargo.toml
cargo test -p longshot-litesvm -- --nocapture --test-threads=1
```

`LONGSHOT_SO=/path/to/longshot.so` overrides the default `target/deploy/longshot.so`, for example a `solana program dump` of the deployed program. On native Windows the crate builds with the MSVC toolchain, not with the GNU one.

## Fixtures

| File | Program | sha256 |
|---|---|---|
| `fixtures/pm_amm.so` | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` | `f8c52a12d4355fd6f1b9d82fd1e593513d7492791ec47f7e293cf697f5063460` |
| `fixtures/mpl_token_metadata.so` | `metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s` | `bb0842f6d5740eabe8f9fb3b723b9ecd89cadf9f48ef9ad6a9dc6cfa8a9658e4` |

Dumped from devnet on 7 Dec 2026 (pm-AMM source head `d5b407b`):

```bash
solana program dump GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y fixtures/pm_amm.so -u devnet
solana program dump metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s fixtures/mpl_token_metadata.so -u devnet
```

Pinning the binaries keeps the tests stable if pm-AMM is upgraded. Dump again and re-run them if devnet changes.

## Compute units (measured, 3x and 5x positions)

| Instruction | CU |
|---|---|
| `open_position` | ~251k |
| `close_position` | ~487k |
| `liquidate` | ~557k |
| `liquidate_partial` | ~515k |
| `update_twap` | ~11k |
| `settle_market` | ~60k |

Every instruction is under the 1,000,000 CU budget the tests assert (a transaction allows 1.4M). The pm-AMM swap CPI accounts for most of the open, close and liquidate cost.
