//! Settlement reads the pm-AMM resolution on-chain. No keeper, no TWAP:
//! the program redeems its winning tokens 1:1 and pays each position out.

use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use super::{pay_from_pool, release_position};
use crate::constants::*;
use crate::errors::LongshotError;
use crate::events::{MarketSettled, PositionClosed};
use crate::math;
use crate::pm::PmMarket;
use crate::pm_amm::{self, program::PmAmm};
use crate::state::{Config, PerpMarket, Pool, Position};

// ------------------------------------------------------------- settle_market

#[derive(Accounts)]
pub struct SettleMarket<'info> {
    pub caller: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Box<Account<'info, Pool>>,
    #[account(
        mut,
        seeds = [PERP_MARKET_SEED, perp_market.pm_market.as_ref()],
        bump = perp_market.bump,
    )]
    pub perp_market: Box<Account<'info, PerpMarket>>,
    /// CHECK: data-less PDA, seeds checked.
    #[account(mut, seeds = [AUTHORITY_SEED], bump = pool.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    /// CHECK: the listed pm-AMM market; parsed in the handler.
    #[account(address = perp_market.pm_market @ LongshotError::PmMarketMismatch)]
    pub pm_market: UncheckedAccount<'info>,
    #[account(address = config.collateral_mint)]
    pub collateral_mint: Box<Account<'info, Mint>>,
    #[account(mut, address = perp_market.yes_mint)]
    pub yes_mint: Box<Account<'info, Mint>>,
    #[account(mut, address = perp_market.no_mint)]
    pub no_mint: Box<Account<'info, Mint>>,
    /// CHECK: pm-AMM market vault, checked against the market in the handler.
    #[account(mut)]
    pub pm_vault: UncheckedAccount<'info>,
    #[account(
        mut,
        associated_token::mint = collateral_mint,
        associated_token::authority = authority,
    )]
    pub pool_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        associated_token::mint = yes_mint,
        associated_token::authority = authority,
    )]
    pub custody_yes: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        associated_token::mint = no_mint,
        associated_token::authority = authority,
    )]
    pub custody_no: Box<Account<'info, TokenAccount>>,
    pub pm_amm_program: Program<'info, PmAmm>,
    pub token_program: Program<'info, Token>,
}

/// Permissionless once the pm-AMM market is resolved.
pub fn handle_settle_market(mut ctx: Context<SettleMarket>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let a = &mut ctx.accounts;
    require!(a.perp_market.status == MARKET_ACTIVE, LongshotError::MarketSettled);
    let m = PmMarket::load(&a.pm_market.to_account_info())?;
    require!(m.resolved, LongshotError::MarketNotResolved);
    require!(
        m.winning_side == PM_WINNER_YES || m.winning_side == PM_WINNER_NO,
        LongshotError::MarketNotResolved
    );
    require_keys_eq!(a.pm_vault.key(), m.vault, LongshotError::PmMarketMismatch);

    let before = a.pool_vault.amount;
    if a.custody_yes.amount > 0 || a.custody_no.amount > 0 {
        let seeds: &[&[u8]] = &[AUTHORITY_SEED, &[a.pool.authority_bump]];
        let signer = &[seeds];
        let accounts = pm_amm::cpi::accounts::ClaimWinnings {
            signer: a.authority.to_account_info(),
            market: a.pm_market.to_account_info(),
            collateral_mint: a.collateral_mint.to_account_info(),
            yes_mint: a.yes_mint.to_account_info(),
            no_mint: a.no_mint.to_account_info(),
            vault: a.pm_vault.to_account_info(),
            user_yes: a.custody_yes.to_account_info(),
            user_no: a.custody_no.to_account_info(),
            user_collateral: a.pool_vault.to_account_info(),
            token_program: a.token_program.to_account_info(),
        };
        // `amount` is ignored on-chain: the whole balance is settled.
        pm_amm::cpi::claim_winnings(
            CpiContext::new(a.pm_amm_program.key(), accounts).with_signer(signer),
            0,
        )?;
        a.pool_vault.reload()?;
    }
    let payout = a.pool_vault.amount.saturating_sub(before);
    // Owed to this market's winning positions until each one settles.
    a.pool.reserved = a.pool.reserved.saturating_add(payout);

    let pm = &mut a.perp_market;
    pm.status = MARKET_SETTLED;
    pm.winning_side = m.winning_side;
    emit!(MarketSettled {
        perp_market: pm.key(),
        winning_side: m.winning_side,
        payout,
        ts: now,
    });
    Ok(())
}

// ----------------------------------------------------------- settle_position

#[derive(Accounts)]
pub struct SettlePosition<'info> {
    pub caller: Signer<'info>,
    /// CHECK: position owner, only receives the position account's rent (see
    /// `Liquidate::owner`).
    #[account(mut, address = position.owner)]
    pub owner: UncheckedAccount<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Box<Account<'info, Pool>>,
    #[account(
        mut,
        seeds = [PERP_MARKET_SEED, perp_market.pm_market.as_ref()],
        bump = perp_market.bump,
    )]
    pub perp_market: Box<Account<'info, PerpMarket>>,
    #[account(
        mut,
        close = owner,
        has_one = perp_market,
        seeds = [
            POSITION_SEED,
            perp_market.key().as_ref(),
            position.owner.as_ref(),
            position.position_id.to_le_bytes().as_ref(),
        ],
        bump = position.bump,
    )]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = position.owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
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
    pub token_program: Program<'info, Token>,
}

/// Winning tokens were redeemed 1:1 in `settle_market`, so a winning position
/// is worth `tokens`; a losing one is worth 0. Debt first, then the owner.
pub fn handle_settle_position(mut ctx: Context<SettlePosition>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let a = &mut ctx.accounts;
    require!(a.perp_market.status == MARKET_SETTLED, LongshotError::MarketNotSettled);

    let pos = (**a.position).clone();
    let won = (pos.side == SIDE_LONG && a.perp_market.winning_side == PM_WINNER_YES)
        || (pos.side == SIDE_SHORT && a.perp_market.winning_side == PM_WINNER_NO);
    let proceeds = if won { pos.tokens } else { 0 };
    let split = math::split_proceeds(proceeds, pos.debt, 0);
    a.pool.reserved = a.pool.reserved.saturating_sub(proceeds);

    pay_from_pool(
        &a.token_program,
        &a.collateral_mint,
        &a.pool_vault,
        a.owner_usdc.to_account_info(),
        a.authority.to_account_info(),
        a.pool.authority_bump,
        split.to_owner,
    )?;
    release_position(&mut a.pool, &mut a.perp_market, &pos, &split);

    emit!(PositionClosed {
        position: a.position.key(),
        owner: pos.owner,
        perp_market: pos.perp_market,
        side: pos.side,
        reason: 2,
        proceeds,
        repay: split.repay,
        bad_debt: split.bad_debt,
        bonus: 0,
        to_owner: split.to_owner,
        liquidator: Pubkey::default(),
        ts: now,
    });
    Ok(())
}
