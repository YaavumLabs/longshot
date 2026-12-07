//! Longshot instructions, built from the program's Anchor client types.

use super::{program_data_address, Env, Signer, TxResult};
use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_lang::{system_program, InstructionData, ToAccountMetas};
use anchor_spl::{associated_token, token};
use longshot::accounts as acc;
use longshot::instruction as data;
use longshot::pm_amm;
use longshot::state::{Config, ConfigParams, Side};
use solana_keypair::Keypair;

fn longshot_ix(accounts: impl ToAccountMetas, data: impl InstructionData) -> Instruction {
    Instruction { program_id: longshot::ID, accounts: accounts.to_account_metas(None), data: data.data() }
}

impl Env {
    pub fn initialize_with_admin(&mut self) -> TxResult {
        let admin = self.admin.insecure_clone();
        self.initialize_with(&admin)
    }

    pub fn initialize_with(&mut self, signer: &Keypair) -> TxResult {
        let ix = longshot_ix(
            acc::Initialize {
                admin: signer.pubkey(),
                program: longshot::ID,
                program_data: program_data_address(&longshot::ID),
                config: self.config(),
                pool: self.pool(),
                authority: self.authority(),
                collateral_mint: self.usdc,
                pool_vault: self.pool_vault(),
                token_program: token::ID,
                associated_token_program: associated_token::ID,
                system_program: system_program::ID,
            },
            data::Initialize { params: ConfigParams::starting_values() },
        );
        self.send(&[ix], &[signer])
    }

    fn pool_funds(&self) -> acc::PoolFunds {
        let admin = self.admin.pubkey();
        acc::PoolFunds {
            admin,
            config: self.config(),
            pool: self.pool(),
            authority: self.authority(),
            collateral_mint: self.usdc,
            pool_vault: self.pool_vault(),
            admin_usdc: self.ata(&admin, &self.usdc),
            token_program: token::ID,
        }
    }

    pub fn deposit_pool(&mut self, amount: u64) -> TxResult {
        let ix = longshot_ix(self.pool_funds(), data::DepositPool { amount });
        self.send_admin(ix)
    }

    pub fn withdraw_pool(&mut self, amount: u64) -> TxResult {
        let ix = longshot_ix(self.pool_funds(), data::WithdrawPool { amount });
        self.send_admin(ix)
    }

    pub fn list_market(&mut self) -> TxResult {
        let authority = self.authority();
        let ix = longshot_ix(
            acc::ListMarket {
                admin: self.admin.pubkey(),
                config: self.config(),
                pool: self.pool(),
                pm_market: self.mkt.market,
                perp_market: self.perp_market(),
                authority,
                yes_mint: self.mkt.yes,
                no_mint: self.mkt.no,
                custody_yes: self.ata(&authority, &self.mkt.yes),
                custody_no: self.ata(&authority, &self.mkt.no),
                token_program: token::ID,
                associated_token_program: associated_token::ID,
                system_program: system_program::ID,
            },
            data::ListMarket {},
        );
        self.send_admin(ix)
    }

    pub fn update_twap(&mut self) -> TxResult {
        let ix = longshot_ix(
            acc::UpdateTwap { config: self.config(), perp_market: self.perp_market(), pm_market: self.mkt.market },
            data::UpdateTwap {},
        );
        self.send_admin(ix)
    }

    /// The pm-AMM trade accounts shared by open, close and liquidate.
    pub fn pm_trade(&self) -> acc::PmTrade {
        let authority = self.authority();
        acc::PmTrade {
            authority,
            pm_market: self.mkt.market,
            collateral_mint: self.usdc,
            yes_mint: self.mkt.yes,
            no_mint: self.mkt.no,
            pm_vault: self.mkt.vault,
            pool_vault: self.pool_vault(),
            custody_yes: self.ata(&authority, &self.mkt.yes),
            custody_no: self.ata(&authority, &self.mkt.no),
            dao_usdc: self.ata(&super::PROTOCOL_DAO, &self.usdc),
            creator_usdc: self.ata(&self.admin.pubkey(), &self.usdc),
            pm_amm_program: pm_amm::ID,
            token_program: token::ID,
        }
    }

    pub fn open(&mut self, trader: &Keypair, id: u64, side: Side, collateral: u64, leverage_bps: u16) -> TxResult {
        let owner = trader.pubkey();
        let ix = longshot_ix(
            acc::OpenPosition {
                trader: owner,
                config: self.config(),
                pool: self.pool(),
                perp_market: self.perp_market(),
                position: self.position_address(&owner, id),
                trader_usdc: self.ata(&owner, &self.usdc),
                pm: self.pm_trade(),
                system_program: system_program::ID,
            },
            data::OpenPosition { position_id: id, side, collateral, leverage_bps, min_tokens_out: 0 },
        );
        self.send(&[ix], &[trader])
    }

    pub fn close(&mut self, owner: &Keypair, id: u64, min_usdc_out: u64) -> TxResult {
        let key = owner.pubkey();
        let ix = longshot_ix(
            acc::ClosePosition {
                owner: key,
                config: self.config(),
                pool: self.pool(),
                perp_market: self.perp_market(),
                position: self.position_address(&key, id),
                owner_usdc: self.ata(&key, &self.usdc),
                pm: self.pm_trade(),
            },
            data::ClosePosition { min_usdc_out },
        );
        self.send(&[ix], &[owner])
    }

    pub fn liquidate(&mut self, liquidator: &Keypair, owner: &Pubkey, id: u64) -> TxResult {
        let ix = longshot_ix(
            acc::Liquidate {
                liquidator: liquidator.pubkey(),
                owner: *owner,
                config: self.config(),
                pool: self.pool(),
                perp_market: self.perp_market(),
                position: self.position_address(owner, id),
                owner_usdc: self.ata(owner, &self.usdc),
                liquidator_usdc: self.ata(&liquidator.pubkey(), &self.usdc),
                pm: self.pm_trade(),
            },
            data::Liquidate {},
        );
        self.send(&[ix], &[liquidator])
    }

    pub fn config_state(&self) -> Config {
        self.load(&self.config())
    }

    /// Rewrites one config parameter set, keeping the protocol unpaused.
    pub fn update_config(&mut self, params: ConfigParams) -> TxResult {
        let ix = longshot_ix(
            acc::UpdateConfig { admin: self.admin.pubkey(), config: self.config() },
            data::UpdateConfig { params, paused: false },
        );
        self.send_admin(ix)
    }

    pub fn liquidate_partial(&mut self, liquidator: &Keypair, owner: &Pubkey, id: u64, tokens: u64) -> TxResult {
        let ix = longshot_ix(
            acc::LiquidatePartial {
                liquidator: liquidator.pubkey(),
                config: self.config(),
                pool: self.pool(),
                perp_market: self.perp_market(),
                position: self.position_address(owner, id),
                owner_usdc: self.ata(owner, &self.usdc),
                liquidator_usdc: self.ata(&liquidator.pubkey(), &self.usdc),
                pm: self.pm_trade(),
            },
            data::LiquidatePartial { tokens },
        );
        self.send(&[ix], &[liquidator])
    }

    pub fn settle_market(&mut self) -> TxResult {
        let authority = self.authority();
        let ix = longshot_ix(
            acc::SettleMarket {
                caller: self.admin.pubkey(),
                config: self.config(),
                pool: self.pool(),
                perp_market: self.perp_market(),
                authority,
                pm_market: self.mkt.market,
                collateral_mint: self.usdc,
                yes_mint: self.mkt.yes,
                no_mint: self.mkt.no,
                pm_vault: self.mkt.vault,
                pool_vault: self.pool_vault(),
                custody_yes: self.ata(&authority, &self.mkt.yes),
                custody_no: self.ata(&authority, &self.mkt.no),
                pm_amm_program: pm_amm::ID,
                token_program: token::ID,
            },
            data::SettleMarket {},
        );
        self.send_admin(ix)
    }

    /// Settles `owner`'s position; the admin pays the fee (the crank is permissionless).
    pub fn settle_position(&mut self, owner: &Pubkey, id: u64) -> TxResult {
        let ix = longshot_ix(
            acc::SettlePosition {
                caller: self.admin.pubkey(),
                owner: *owner,
                config: self.config(),
                pool: self.pool(),
                perp_market: self.perp_market(),
                position: self.position_address(owner, id),
                owner_usdc: self.ata(owner, &self.usdc),
                authority: self.authority(),
                collateral_mint: self.usdc,
                pool_vault: self.pool_vault(),
                token_program: token::ID,
            },
            data::SettlePosition {},
        );
        self.send_admin(ix)
    }
}
