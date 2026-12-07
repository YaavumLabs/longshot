//! Longshot: 2-5x long or short on the odds of a pm-AMM prediction market.
//!
//! - Positions are backed by real pm-AMM YES/NO tokens (CPI into `swap`);
//!   a pool lends the leverage.
//! - The mark is a TWAP computed on-chain from the pm-AMM reserves
//!   (permissionless crank, no price keeper).
//! - Open interest is capped to the pm-AMM pool value V(P), and leverage
//!   tapers as the market nears expiry.
//! - Settlement reads the pm-AMM resolution and redeems tokens 1:1.
//!
//! Technically each position is a dated future: it ends when the market resolves.

use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod math;
pub mod pm;
pub mod state;

use instructions::*;
use state::{ConfigParams, Side};

declare_id!("FRoD1VomMq7REawzX3e8UYfqdb3XPn8tF9bmQzFHzYja");

// CPI client generated from idls/pm_amm.json (pm-AMM SDK 0.2.0 IDL).
declare_program!(pm_amm);

#[program]
pub mod longshot {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>, params: ConfigParams) -> Result<()> {
        handle_initialize(ctx, params)
    }

    pub fn update_config(ctx: Context<UpdateConfig>, params: ConfigParams, paused: bool) -> Result<()> {
        handle_update_config(ctx, params, paused)
    }

    pub fn deposit_pool(ctx: Context<PoolFunds>, amount: u64) -> Result<()> {
        handle_deposit_pool(ctx, amount)
    }

    pub fn withdraw_pool(ctx: Context<PoolFunds>, amount: u64) -> Result<()> {
        handle_withdraw_pool(ctx, amount)
    }

    pub fn list_market(ctx: Context<ListMarket>) -> Result<()> {
        handle_list_market(ctx)
    }

    pub fn update_twap(ctx: Context<UpdateTwap>) -> Result<()> {
        handle_update_twap(ctx)
    }

    pub fn open_position(
        ctx: Context<OpenPosition>,
        position_id: u64,
        side: Side,
        collateral: u64,
        leverage_bps: u16,
        min_tokens_out: u64,
    ) -> Result<()> {
        handle_open_position(ctx, position_id, side, collateral, leverage_bps, min_tokens_out)
    }

    pub fn close_position(ctx: Context<ClosePosition>, min_usdc_out: u64) -> Result<()> {
        handle_close_position(ctx, min_usdc_out)
    }

    pub fn liquidate(ctx: Context<Liquidate>) -> Result<()> {
        handle_liquidate(ctx)
    }

    pub fn liquidate_partial(ctx: Context<LiquidatePartial>, tokens: u64) -> Result<()> {
        handle_liquidate_partial(ctx, tokens)
    }

    pub fn settle_market(ctx: Context<SettleMarket>) -> Result<()> {
        handle_settle_market(ctx)
    }

    pub fn settle_position(ctx: Context<SettlePosition>) -> Result<()> {
        handle_settle_position(ctx)
    }
}
