use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use super::pay_from_pool;
use crate::constants::*;
use crate::errors::LongshotError;
use crate::events::MarketListed;
use crate::pm::PmMarket;
use crate::state::{Config, ConfigParams, PerpMarket, Pool};

// ---------------------------------------------------------------- initialize

/// Only the program's upgrade authority can create the singleton config, so
/// nobody can initialize a fresh deployment first and take the admin role.
#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(constraint = program.programdata_address()? == Some(program_data.key()) @ LongshotError::Unauthorized)]
    pub program: Program<'info, crate::program::Longshot>,
    #[account(constraint = program_data.upgrade_authority_address == Some(admin.key()) @ LongshotError::Unauthorized)]
    pub program_data: Account<'info, ProgramData>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(init, payer = admin, space = 8 + Pool::INIT_SPACE, seeds = [POOL_SEED], bump)]
    pub pool: Box<Account<'info, Pool>>,
    /// CHECK: data-less PDA that owns the pool vault and signs CPIs.
    #[account(seeds = [AUTHORITY_SEED], bump)]
    pub authority: UncheckedAccount<'info>,
    pub collateral_mint: Box<Account<'info, Mint>>,
    #[account(
        init_if_needed,
        payer = admin,
        associated_token::mint = collateral_mint,
        associated_token::authority = authority,
    )]
    pub pool_vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_initialize(ctx: Context<Initialize>, params: ConfigParams) -> Result<()> {
    params.validate()?;
    let config = &mut ctx.accounts.config;
    config.admin = ctx.accounts.admin.key();
    config.collateral_mint = ctx.accounts.collateral_mint.key();
    config.params = params;
    config.paused = false;
    config.bump = ctx.bumps.config;

    let pool = &mut ctx.accounts.pool;
    pool.total_deposits = 0;
    pool.total_borrowed = 0;
    pool.bad_debt = 0;
    pool.total_liquidation_bonus = 0;
    pool.reserved = 0;
    pool.bump = ctx.bumps.pool;
    pool.authority_bump = ctx.bumps.authority;
    Ok(())
}

// ------------------------------------------------------------- update_config

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,
    #[account(mut, has_one = admin, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
}

pub fn handle_update_config(ctx: Context<UpdateConfig>, params: ConfigParams, paused: bool) -> Result<()> {
    params.validate()?;
    let config = &mut ctx.accounts.config;
    config.params = params;
    config.paused = paused;
    Ok(())
}

// ----------------------------------------------------- deposit / withdraw pool

/// The team seeds the pool. LP shares for outside depositors are a stretch goal.
#[derive(Accounts)]
pub struct PoolFunds<'info> {
    pub admin: Signer<'info>,
    #[account(has_one = admin, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Box<Account<'info, Pool>>,
    /// CHECK: data-less PDA, seeds checked.
    #[account(seeds = [AUTHORITY_SEED], bump = pool.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    #[account(address = config.collateral_mint)]
    pub collateral_mint: Box<Account<'info, Mint>>,
    #[account(
        mut,
        associated_token::mint = collateral_mint,
        associated_token::authority = authority,
    )]
    pub pool_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = collateral_mint, token::authority = admin)]
    pub admin_usdc: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_deposit_pool(ctx: Context<PoolFunds>, amount: u64) -> Result<()> {
    let a = &ctx.accounts;
    let accounts = TransferChecked {
        from: a.admin_usdc.to_account_info(),
        mint: a.collateral_mint.to_account_info(),
        to: a.pool_vault.to_account_info(),
        authority: a.admin.to_account_info(),
    };
    token::transfer_checked(
        CpiContext::new(a.token_program.key(), accounts),
        amount,
        a.collateral_mint.decimals,
    )?;
    let pool = &mut ctx.accounts.pool;
    pool.total_deposits = pool
        .total_deposits
        .checked_add(amount)
        .ok_or(LongshotError::MathOverflow)?;
    Ok(())
}

/// Only free liquidity can leave: loans are out of the vault and settlement
/// payouts owed to positions are reserved.
pub fn handle_withdraw_pool(ctx: Context<PoolFunds>, amount: u64) -> Result<()> {
    let a = &ctx.accounts;
    require!(
        a.pool.free_liquidity(a.pool_vault.amount) >= amount,
        LongshotError::InsufficientPoolLiquidity
    );
    pay_from_pool(
        &a.token_program,
        &a.collateral_mint,
        &a.pool_vault,
        a.admin_usdc.to_account_info(),
        a.authority.to_account_info(),
        a.pool.authority_bump,
        amount,
    )?;
    let pool = &mut ctx.accounts.pool;
    pool.total_deposits = pool.total_deposits.saturating_sub(amount);
    Ok(())
}

// --------------------------------------------------------------- list_market

#[derive(Accounts)]
pub struct ListMarket<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(has_one = admin, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Box<Account<'info, Pool>>,
    /// CHECK: pm-AMM Market; owner, discriminator and fields checked in the handler.
    pub pm_market: UncheckedAccount<'info>,
    #[account(
        init,
        payer = admin,
        space = 8 + PerpMarket::INIT_SPACE,
        seeds = [PERP_MARKET_SEED, pm_market.key().as_ref()],
        bump,
    )]
    pub perp_market: Box<Account<'info, PerpMarket>>,
    /// CHECK: data-less PDA, seeds checked.
    #[account(seeds = [AUTHORITY_SEED], bump = pool.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    pub yes_mint: Box<Account<'info, Mint>>,
    pub no_mint: Box<Account<'info, Mint>>,
    #[account(
        init_if_needed,
        payer = admin,
        associated_token::mint = yes_mint,
        associated_token::authority = authority,
    )]
    pub custody_yes: Box<Account<'info, TokenAccount>>,
    #[account(
        init_if_needed,
        payer = admin,
        associated_token::mint = no_mint,
        associated_token::authority = authority,
    )]
    pub custody_no: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_list_market(ctx: Context<ListMarket>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = PmMarket::load(&ctx.accounts.pm_market.to_account_info())?;
    require_keys_eq!(m.collateral_mint, ctx.accounts.config.collateral_mint, LongshotError::CollateralMismatch);
    require_keys_eq!(m.yes_mint, ctx.accounts.yes_mint.key(), LongshotError::PmMarketMismatch);
    require_keys_eq!(m.no_mint, ctx.accounts.no_mint.key(), LongshotError::PmMarketMismatch);
    require!(!m.resolved, LongshotError::MarketResolved);
    require!(now < m.end_ts, LongshotError::MarketExpired);
    let spot = m.spot_price()?;

    let pm = &mut ctx.accounts.perp_market;
    pm.pm_market = ctx.accounts.pm_market.key();
    pm.yes_mint = m.yes_mint;
    pm.no_mint = m.no_mint;
    pm.start_ts = m.start_ts;
    pm.end_ts = m.end_ts;
    pm.twap = spot;
    pm.last_spot = spot;
    pm.last_update_ts = now;
    pm.long_notional = 0;
    pm.short_notional = 0;
    pm.long_tokens = 0;
    pm.short_tokens = 0;
    pm.open_positions = 0;
    pm.status = MARKET_ACTIVE;
    pm.winning_side = 0;
    pm.bump = ctx.bumps.perp_market;

    emit!(MarketListed {
        perp_market: pm.key(),
        pm_market: pm.pm_market,
        end_ts: pm.end_ts,
        twap: spot,
    });
    Ok(())
}
