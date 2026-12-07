//! Test environment: LiteSVM with Longshot, pm-AMM and Metaplex token metadata,
//! a 6-decimal collateral mint, pm-AMM markets with liquidity, and helpers that
//! build Longshot and pm-AMM instructions from the Anchor client types.
#![allow(dead_code)]

mod ix;

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_lang::{system_program, AccountDeserialize, InstructionData, ToAccountMetas};
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token;
use litesvm::LiteSVM;
use litesvm_token::{CreateAssociatedTokenAccount, CreateMint, MintTo};
use longshot::constants::*;
use longshot::pm_amm;
use longshot::state::{PerpMarket, Pool, Position};
use solana_keypair::Keypair;
use solana_message::Message;
pub use solana_signer::Signer;
use solana_transaction::Transaction;

pub const USDC: u64 = 1_000_000;
/// Budget each instruction must stay under (1.4M per transaction, 400k margin).
pub const CU_BUDGET: u64 = 1_000_000;
pub const MARKET_SECS: i64 = 4 * 3600;
const CU_LIMIT: u32 = 1_400_000;
const START_TS: i64 = 1_800_000_000;
const PM_LIQUIDITY: u64 = 5_000 * USDC;
pub const POOL_SEED_USDC: u64 = 2_000 * USDC;

pub const MPL_TOKEN_METADATA: Pubkey = anchor_lang::pubkey!("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
pub const PROTOCOL_DAO: Pubkey = anchor_lang::pubkey!("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");
const BPF_LOADER_UPGRADEABLE: Pubkey = anchor_lang::pubkey!("BPFLoaderUpgradeab1e11111111111111111111111");
const COMPUTE_BUDGET: Pubkey = anchor_lang::pubkey!("ComputeBudget111111111111111111111111111111");
const RENT_SYSVAR: Pubkey = anchor_lang::pubkey!("SysvarRent111111111111111111111111111111111");

/// Compute units consumed, or the error and program logs.
pub type TxResult = Result<u64, String>;

/// Asserts that a transaction failed with the named Longshot or pm-AMM error.
pub fn assert_err(result: TxResult, name: &str) {
    match result {
        Ok(cu) => panic!("expected {name}, but the transaction succeeded ({cu} CU)"),
        Err(e) => assert!(e.contains(&format!("Error Code: {name}")), "expected {name}, got:\n{e}"),
    }
}

/// One pm-AMM market and its accounts.
#[derive(Clone, Copy, Debug)]
pub struct Mkt {
    pub id: u64,
    pub market: Pubkey,
    pub yes: Pubkey,
    pub no: Pubkey,
    pub vault: Pubkey,
    pub end_ts: i64,
}

pub struct Env {
    pub svm: LiteSVM,
    pub admin: Keypair,
    pub usdc: Pubkey,
    /// The market the Longshot helpers act on (see `use_market`).
    pub mkt: Mkt,
    pub now: i64,
}

fn fixture(name: &str) -> Vec<u8> {
    let path = format!("{}/fixtures/{name}", env!("CARGO_MANIFEST_DIR"));
    std::fs::read(&path).unwrap_or_else(|e| panic!("read {path}: {e}"))
}

fn longshot_so() -> Vec<u8> {
    let path = std::env::var("LONGSHOT_SO")
        .unwrap_or_else(|_| format!("{}/../../target/deploy/longshot.so", env!("CARGO_MANIFEST_DIR")));
    std::fs::read(&path).unwrap_or_else(|e| panic!("read {path}: {e} (run `anchor build` first)"))
}

impl Env {
    /// Programs, mint and one funded pm-AMM market; Longshot not initialized.
    pub fn new() -> Self {
        let mut svm = LiteSVM::new();
        svm.add_program(longshot::ID, &longshot_so()).expect("load longshot");
        svm.add_program(pm_amm::ID, &fixture("pm_amm.so")).expect("load pm_amm");
        svm.add_program(MPL_TOKEN_METADATA, &fixture("mpl_token_metadata.so")).expect("load metadata");

        let admin = Keypair::new();
        svm.airdrop(&admin.pubkey(), 1_000_000_000_000).expect("airdrop admin");
        set_upgrade_authority(&mut svm, &longshot::ID, &admin.pubkey());
        let usdc = CreateMint::new(&mut svm, &admin).decimals(6).send().expect("create mint");

        let placeholder = Mkt { id: 0, market: Pubkey::default(), yes: Pubkey::default(), no: Pubkey::default(), vault: Pubkey::default(), end_ts: 0 };
        let mut env = Env { svm, admin, usdc, mkt: placeholder, now: START_TS };
        env.set_clock();
        env.create_ata(&PROTOCOL_DAO, &usdc);
        env.fund_usdc(&env.admin.pubkey(), POOL_SEED_USDC);
        env.mkt = env.add_market(1, MARKET_SECS);
        env
    }

    /// Initialized, pool seeded, the first pm-AMM market listed.
    pub fn ready() -> Self {
        let mut env = Self::new();
        env.initialize_with_admin().expect("initialize");
        env.deposit_pool(POOL_SEED_USDC).expect("deposit_pool");
        env.list_market().expect("list_market");
        env
    }

    pub fn use_market(&mut self, mkt: Mkt) {
        self.mkt = mkt;
    }

    // ------------------------------------------------------------ chain utils

    pub fn advance(&mut self, secs: i64) {
        self.now += secs;
        self.set_clock();
    }

    fn set_clock(&mut self) {
        let mut clock: anchor_lang::prelude::Clock = self.svm.get_sysvar();
        clock.unix_timestamp = self.now;
        clock.slot += 1;
        self.svm.set_sysvar(&clock);
        self.svm.expire_blockhash();
    }

    pub fn send(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> TxResult {
        let mut all = vec![compute_limit_ix()];
        all.extend_from_slice(ixs);
        let msg = Message::new(&all, Some(&signers[0].pubkey()));
        let tx = Transaction::new(signers, msg, self.svm.latest_blockhash());
        let result = self.svm.send_transaction(tx);
        self.svm.expire_blockhash();
        match result {
            Ok(meta) => Ok(meta.compute_units_consumed),
            Err(failed) => Err(format!("{:?}\n{}", failed.err, failed.meta.logs.join("\n"))),
        }
    }

    /// Sends with the admin as fee payer and only signer.
    pub fn send_admin(&mut self, ix: Instruction) -> TxResult {
        let admin = self.admin.insecure_clone();
        self.send(&[ix], &[&admin])
    }

    pub fn funded_keypair(&mut self) -> Keypair {
        let kp = Keypair::new();
        self.svm.airdrop(&kp.pubkey(), 10_000_000_000).expect("airdrop");
        kp
    }

    pub fn ata(&self, owner: &Pubkey, mint: &Pubkey) -> Pubkey {
        get_associated_token_address(owner, mint)
    }

    pub fn create_ata(&mut self, owner: &Pubkey, mint: &Pubkey) -> Pubkey {
        let ata = self.ata(owner, mint);
        if !self.account_missing(&ata) {
            return ata;
        }
        let admin = self.admin.insecure_clone();
        CreateAssociatedTokenAccount::new(&mut self.svm, &admin, mint)
            .owner(owner)
            .send()
            .expect("create ata");
        self.svm.expire_blockhash();
        ata
    }

    pub fn fund_usdc(&mut self, owner: &Pubkey, amount: u64) {
        let usdc = self.usdc;
        let ata = self.create_ata(owner, &usdc);
        let admin = self.admin.insecure_clone();
        MintTo::new(&mut self.svm, &admin, &usdc, &ata, amount).send().expect("mint_to");
        self.svm.expire_blockhash();
    }

    pub fn lamports(&self, address: &Pubkey) -> u64 {
        self.svm.get_account(address).map_or(0, |a| a.lamports)
    }

    pub fn trader_with_usdc(&mut self, amount: u64) -> Keypair {
        let trader = self.funded_keypair();
        self.fund_usdc(&trader.pubkey(), amount);
        trader
    }

    pub fn account_missing(&self, address: &Pubkey) -> bool {
        self.svm.get_account(address).map_or(true, |a| a.lamports == 0)
    }

    pub fn usdc_balance(&self, owner: &Pubkey) -> u64 {
        self.token_balance(&self.ata(owner, &self.usdc))
    }

    pub fn token_balance(&self, ata: &Pubkey) -> u64 {
        let acc = self.svm.get_account(ata).expect("token account");
        token::TokenAccount::try_deserialize(&mut acc.data.as_slice()).expect("token data").amount
    }

    /// Gives a wallet's account to another program, so it is no longer
    /// system-owned (a PDA, a multisig, a token account...).
    pub fn make_non_system_owned(&mut self, address: &Pubkey) {
        let mut acc = self.svm.get_account(address).expect("account");
        acc.owner = token::ID;
        self.svm.set_account(*address, acc).expect("set account");
    }

    fn load<T: AccountDeserialize>(&self, address: &Pubkey) -> T {
        let acc = self.svm.get_account(address).unwrap_or_else(|| panic!("missing account {address}"));
        T::try_deserialize(&mut acc.data.as_slice()).expect("deserialize")
    }

    // ------------------------------------------------------------- addresses

    pub fn pda(seeds: &[&[u8]]) -> Pubkey {
        Pubkey::find_program_address(seeds, &longshot::ID).0
    }
    pub fn config(&self) -> Pubkey {
        Self::pda(&[CONFIG_SEED])
    }
    pub fn pool(&self) -> Pubkey {
        Self::pda(&[POOL_SEED])
    }
    pub fn authority(&self) -> Pubkey {
        Self::pda(&[AUTHORITY_SEED])
    }
    pub fn pool_vault(&self) -> Pubkey {
        self.ata(&self.authority(), &self.usdc)
    }
    pub fn perp_market(&self) -> Pubkey {
        Self::pda(&[PERP_MARKET_SEED, self.mkt.market.as_ref()])
    }
    pub fn position_address(&self, owner: &Pubkey, id: u64) -> Pubkey {
        Self::pda(&[POSITION_SEED, self.perp_market().as_ref(), owner.as_ref(), &id.to_le_bytes()])
    }
    pub fn position(&self, owner: &Pubkey, id: u64) -> Position {
        self.load(&self.position_address(owner, id))
    }
    pub fn perp(&self) -> PerpMarket {
        self.load(&self.perp_market())
    }
    pub fn pool_state(&self) -> Pool {
        self.load(&self.pool())
    }

    // --------------------------------------------------------------- pm-AMM

    /// Creates a pm-AMM market (admin is its authority/creator) with liquidity.
    pub fn add_market(&mut self, id: u64, secs: i64) -> Mkt {
        let id_bytes = id.to_le_bytes();
        let market = Pubkey::find_program_address(&[b"market", &id_bytes], &pm_amm::ID).0;
        let yes = Pubkey::find_program_address(&[b"yes_mint", market.as_ref()], &pm_amm::ID).0;
        let no = Pubkey::find_program_address(&[b"no_mint", market.as_ref()], &pm_amm::ID).0;
        let vault = Pubkey::find_program_address(&[b"vault", market.as_ref()], &pm_amm::ID).0;
        let mkt = Mkt { id, market, yes, no, vault, end_ts: self.now + secs };
        let admin = self.admin.pubkey();
        self.fund_usdc(&admin, PM_LIQUIDITY);

        let init = Instruction {
            program_id: pm_amm::ID,
            accounts: pm_amm::client::accounts::InitializeMarket {
                authority: admin,
                market,
                collateral_mint: self.usdc,
                yes_mint: yes,
                no_mint: no,
                vault,
                yes_metadata: metadata_pda(&yes),
                no_metadata: metadata_pda(&no),
                token_metadata_program: MPL_TOKEN_METADATA,
                system_program: system_program::ID,
                token_program: token::ID,
                rent: RENT_SYSVAR,
            }
            .to_account_metas(None),
            data: pm_amm::client::args::InitializeMarket {
                market_id: id,
                end_ts: mkt.end_ts,
                name: format!("SOL above {}", 100 + id),
                initial_price_bps: 5_000,
            }
            .data(),
        };
        let lp = Pubkey::find_program_address(&[b"lp", market.as_ref(), admin.as_ref()], &pm_amm::ID).0;
        let deposit = Instruction {
            program_id: pm_amm::ID,
            accounts: pm_amm::client::accounts::DepositLiquidity {
                signer: admin,
                market,
                collateral_mint: self.usdc,
                vault,
                user_collateral: self.ata(&admin, &self.usdc),
                lp_position: lp,
                system_program: system_program::ID,
                token_program: token::ID,
            }
            .to_account_metas(None),
            data: pm_amm::client::args::DepositLiquidity { amount: PM_LIQUIDITY }.data(),
        };
        self.send_admin(init).expect("pm-AMM initialize_market");
        self.send_admin(deposit).expect("pm-AMM deposit_liquidity");
        mkt
    }

    /// A wallet with USDC and YES/NO accounts on the current market.
    pub fn whale(&mut self, usdc: u64) -> Keypair {
        let whale = self.trader_with_usdc(usdc);
        let (yes, no) = (self.mkt.yes, self.mkt.no);
        self.create_ata(&whale.pubkey(), &yes);
        self.create_ata(&whale.pubkey(), &no);
        whale
    }

    /// A direct pm-AMM swap from `signer`'s own wallet (moves the spot price).
    pub fn pm_swap(&mut self, signer: &Keypair, direction: pm_amm::types::SwapDirection, amount_in: u64) -> TxResult {
        let key = signer.pubkey();
        let m = self.mkt;
        let ix = Instruction {
            program_id: pm_amm::ID,
            accounts: pm_amm::client::accounts::Swap {
                signer: key,
                market: m.market,
                collateral_mint: self.usdc,
                yes_mint: m.yes,
                no_mint: m.no,
                vault: m.vault,
                user_collateral: self.ata(&key, &self.usdc),
                user_yes: self.ata(&key, &m.yes),
                user_no: self.ata(&key, &m.no),
                dao_usdc: self.ata(&PROTOCOL_DAO, &self.usdc),
                creator_usdc: Some(self.ata(&self.admin.pubkey(), &self.usdc)),
                token_program: token::ID,
            }
            .to_account_metas(None),
            data: pm_amm::client::args::Swap { direction, amount_in, min_output: 0 }.data(),
        };
        self.send(&[ix], &[signer])
    }

    /// Moves time past the market's end and resolves it (admin is the authority).
    pub fn resolve(&mut self, winner: pm_amm::types::Side) -> TxResult {
        if self.now < self.mkt.end_ts {
            let wait = self.mkt.end_ts - self.now;
            self.advance(wait);
        }
        let ix = Instruction {
            program_id: pm_amm::ID,
            accounts: pm_amm::client::accounts::ResolveMarket { signer: self.admin.pubkey(), market: self.mkt.market }
                .to_account_metas(None),
            data: pm_amm::client::args::ResolveMarket { winning_side: winner }.data(),
        };
        self.send_admin(ix)
    }

    /// Calls `update_twap` `n` times, `step` seconds apart, and returns the TWAP.
    pub fn crank_twap(&mut self, n: usize, step: i64) -> u64 {
        for _ in 0..n {
            self.advance(step);
            self.update_twap().expect("update_twap");
        }
        self.perp().twap
    }
}

fn metadata_pda(mint: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"metadata", MPL_TOKEN_METADATA.as_ref(), mint.as_ref()], &MPL_TOKEN_METADATA).0
}

fn compute_limit_ix() -> Instruction {
    // ComputeBudgetInstruction::SetComputeUnitLimit = discriminant 2, then u32 LE.
    let mut data = vec![2u8];
    data.extend_from_slice(&CU_LIMIT.to_le_bytes());
    Instruction { program_id: COMPUTE_BUDGET, accounts: vec![], data }
}

/// LiteSVM loads upgradeable programs with no upgrade authority. `initialize`
/// requires the caller to be the upgrade authority, so write it into the
/// ProgramData header: tag u32 (3) | slot u64 | Option<Pubkey> (1 + 32).
fn set_upgrade_authority(svm: &mut LiteSVM, program: &Pubkey, authority: &Pubkey) {
    let program_data = program_data_address(program);
    let mut account = svm.get_account(&program_data).expect("program data account");
    account.data[12] = 1;
    account.data[13..45].copy_from_slice(authority.as_ref());
    svm.set_account(program_data, account).expect("set program data");
}

pub fn program_data_address(program: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[program.as_ref()], &BPF_LOADER_UPGRADEABLE).0
}
