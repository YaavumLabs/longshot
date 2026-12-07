# Building the program

Verified on 7 Dec 2026 (WSL2 Ubuntu 24.04). CI (`.github/workflows/ci.yml`) builds with the same versions.

| Tool | Version |
|---|---|
| Agave (Solana CLI) | 4.1.2 (`solana-cli 4.1.2`) |
| SBF platform-tools | v1.54 (rustc 1.89.0) |
| Anchor CLI | 1.2.2 (via `avm`) |
| Host Rust | stable |

`Anchor.toml` pins `anchor_version` and `solana_version`. Use Linux, macOS or WSL2; native Windows cannot run `anchor build`.

## Install (WSL2 or Linux)

```bash
sudo apt-get install -y build-essential pkg-config libssl-dev libudev-dev clang llvm libclang-dev protobuf-compiler
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
sh -c "$(curl -sSfL https://release.anza.xyz/v4.1.2/install)"
cargo install --git https://github.com/solana-foundation/anchor avm --force
avm install 1.2.2 && avm use 1.2.2
```

On WSL, build from a copy on the Linux filesystem (for example `~/longshot`), not `/mnt/c/...`. It is several times faster.

## Build and test

```bash
cargo test -p longshot   # host unit tests (math, taper, TWAP, worked example)
anchor build             # SBF program + IDL in target/
node scripts/idl.cjs     # regenerate the committed IDLs from source (no Anchor CLI needed)
```

CI runs `cargo build-sbf --tools-version v1.54`. Agave 3.0.x defaults to older platform-tools (Cargo 1.84), which cannot parse the edition-2024 crates in the dependency tree.

## Results

- `anchor build` passes with no stack-frame warnings. No `Box<>` changes were needed.
- `target/deploy/longshot.so`: **505,880 bytes** (`anchor build`). A plain `cargo build-sbf` produces 538,272 bytes.
- Rent-exempt minimum for the program data account: **2.57 SOL** (`solana rent 505925`). The deploy buffer needs about the same again while it is written and is refunded afterwards, so fund the deployer with **about 5.5 SOL** for #2.
- Until #2 runs `anchor keys sync`, `anchor build` warns that `target/deploy/longshot-keypair.json` does not match the placeholder id `J4c3…`. That warning is expected.
