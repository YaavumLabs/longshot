// One-off admin commands for the Longshot program (builder wallet = admin).
//
//   node src/admin.cjs init                 create Config + Pool with starting params
//   node src/admin.cjs seed <usdc>          deposit mUSDC into the lending pool
//   node src/admin.cjs withdraw <usdc>      take free liquidity back out
//   node src/admin.cjs list [pmMarket...]   list pm-AMM markets (default: markets.json)
//   node src/admin.cjs pause|unpause        block / allow new positions
//   node src/admin.cjs params [key=value…]  print the risk parameters, or change the ones named,
//                                           e.g. params taperMaintenanceBps=500,800,1200,9999
//   node src/admin.cjs status               print config, pool and markets
require("./lib/env.cjs");
const { PublicKey } = require("@solana/web3.js");
const { BN } = require("@anchor-lang/core");
const c = require("./lib/common.cjs");

/**
 * Starting values from the plan; tune on devnet. Mirrors ConfigParams::starting_values().
 * The last maintenance value is 99.99% on purpose: in the last band every position that still has
 * a loan is liquidatable, so the keeper repays all loans before the market resolves.
 */
const STARTING_PARAMS = {
  taperTimeLeftBps: [5000, 2500, 1000],
  taperMaxLeverageBps: [50000, 30000, 20000, 0],
  taperMaintenanceBps: [500, 800, 1200, 9999],
  liqBonusBps: 1000,
  liqMaxSlippageBps: 1500,
  twapWindowSecs: 300,
  twapMinIntervalSecs: 15,
  twapMaxStep: 100000,
  maxStalenessSecs: 60,
  oiCapBps: 5000,
  positionCapBps: 2500,
  minCollateral: new BN(1_000_000),
};

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { keypair, provider, pm } = c.setup();
  const program = c.loadLongshot(provider);
  const ids = c.pdas(program.programId);
  const admin = keypair.publicKey;
  const poolVault = c.ata(c.USDC_MINT, ids.authority);

  switch (cmd) {
    case "init": {
      const sig = await program.methods
        .initialize(STARTING_PARAMS)
        .accountsPartial({
          admin,
          // Only the upgrade authority may initialize: run this from the deploy wallet.
          program: program.programId,
          programData: c.programDataAddress(program.programId),
          config: ids.config,
          pool: ids.pool,
          authority: ids.authority,
          collateralMint: c.USDC_MINT,
          poolVault,
        })
        .rpc();
      console.log(`initialized: ${c.solscanTx(sig)}`);
      break;
    }
    case "seed":
    case "withdraw": {
      const amount = new BN(Math.round(Number(rest[0]) * 1e6));
      const method = cmd === "seed" ? program.methods.depositPool(amount) : program.methods.withdrawPool(amount);
      const sig = await method
        .accountsPartial({
          admin,
          config: ids.config,
          pool: ids.pool,
          authority: ids.authority,
          collateralMint: c.USDC_MINT,
          poolVault,
          adminUsdc: c.ata(c.USDC_MINT, admin),
        })
        .rpc();
      console.log(`${cmd} ${rest[0]} mUSDC: ${c.solscanTx(sig)}`);
      break;
    }
    case "list": {
      const targets = rest.length ? rest : c.readListedMarkets().map((m) => m.pmMarket);
      for (const addr of targets) {
        const pmMarket = new PublicKey(addr);
        const perpMarket = ids.perpMarket(pmMarket);
        if (await provider.connection.getAccountInfo(perpMarket)) {
          console.log(`${addr}: already listed`);
          continue;
        }
        const m = await pm.fetchMarket(pmMarket);
        if (!m || m.resolved || m.endTs.toNumber() <= c.nowSecs()) {
          console.log(`${addr}: skipped (missing, resolved or expired)`);
          continue;
        }
        const sig = await c.withRetry(() =>
          program.methods
            .listMarket()
            .accountsPartial({
              admin,
              config: ids.config,
              pool: ids.pool,
              pmMarket,
              perpMarket,
              authority: ids.authority,
              yesMint: m.yesMint,
              noMint: m.noMint,
              custodyYes: c.ata(m.yesMint, ids.authority),
              custodyNo: c.ata(m.noMint, ids.authority),
            })
            .rpc(),
        );
        console.log(`${addr}: listed ${c.solscanTx(sig)}`);
        await c.sleep(1000);
      }
      break;
    }
    case "pause":
    case "unpause": {
      const cfg = await program.account.config.fetch(ids.config);
      const sig = await program.methods
        .updateConfig(cfg.params, cmd === "pause")
        .accountsPartial({ admin, config: ids.config })
        .rpc();
      console.log(`${cmd}d: ${c.solscanTx(sig)}`);
      break;
    }
    case "params": {
      const cfg = await program.account.config.fetch(ids.config);
      const show = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Array.isArray(v) ? v : Number(v.toString())]));
      const next = { ...cfg.params };
      for (const arg of rest) {
        const [key, raw] = arg.split("=");
        if (!(key in next) || !raw) throw new Error(`unknown parameter or missing value: ${arg}`);
        const values = raw.split(",").map(Number);
        const current = next[key];
        const size = Array.isArray(current) ? current.length : 1;
        if (values.length !== size || values.some((v) => !Number.isInteger(v) || v < 0)) {
          throw new Error(`${key} takes ${size} whole number(s), comma-separated`);
        }
        next[key] = Array.isArray(current) ? values : BN.isBN(current) ? new BN(values[0]) : values[0];
      }
      console.log("on-chain:", JSON.stringify(show(cfg.params)));
      if (!rest.length) break;
      console.log("new:     ", JSON.stringify(show(next)));
      const sig = await program.methods
        .updateConfig(next, cfg.paused)
        .accountsPartial({ admin, config: ids.config })
        .rpc();
      console.log(`params updated: ${c.solscanTx(sig)}`);
      break;
    }
    case "status": {
      const cfg = await program.account.config.fetch(ids.config);
      const pool = await program.account.pool.fetch(ids.pool);
      const vault = await provider.connection.getTokenAccountBalance(poolVault);
      console.log(`program ${program.programId.toBase58()}  admin ${cfg.admin.toBase58()}  paused ${cfg.paused}`);
      console.log(`pool vault ${vault.value.uiAmountString} mUSDC  borrowed ${pool.totalBorrowed / 1e6}  bad debt ${pool.badDebt / 1e6}`);
      for (const { publicKey, account: m } of await program.account.perpMarket.all()) {
        console.log(
          `  ${publicKey.toBase58()} pm ${m.pmMarket.toBase58()} twap ${(m.twap.toNumber() / 1e4).toFixed(2)}% ` +
            `long ${m.longNotional / 1e6} short ${m.shortNotional / 1e6} open ${m.openPositions} status ${m.status}`,
        );
      }
      break;
    }
    default:
      console.log("usage: admin.cjs init | seed <usdc> | withdraw <usdc> | list [pm...] | pause | unpause | params [key=value...] | status");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
