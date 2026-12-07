## What

<!-- One or two lines. -->

Closes #

## How it was checked

- [ ] `pnpm --filter app lint` and `pnpm --filter app typecheck`
- [ ] `pnpm --filter bots check`
- [ ] `cargo test -p longshot`
- [ ] `node scripts/idl.cjs` (IDL committed if the program changed)
- [ ] `anchor build` / `cargo build-sbf` (program changes)
- [ ] Devnet evidence (signatures, Solscan links) if this touches chain behaviour

## Safety

- [ ] No keys, keypairs, `.env` or secrets in the diff
- [ ] Devnet only
- [ ] Program change: accounts, signer and owner checks reviewed
