//! Open, close and liquidate. Every position is backed by real pm-AMM tokens:
//! opening buys YES (long) or NO (short) with collateral + a pool loan,
//! closing or liquidating sells them back on the pm-AMM.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, TokenAccount, TransferChecked};

use super::{mul_div, pay_from_pool, release_position};
use crate::constants::*;
use crate::errors::LongshotError;
use crate::events::{PositionClosed, PositionOpened, PositionReduced};
use crate::math;
use crate::pm::*;
use crate::state::{Config, ConfigParams, PerpMarket, Pool, Position, Side};

// ------------------------------------------------------------- open_position

#[derive(Accounts)]
#[instruction(position_id: u64)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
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
        init,
        payer = trader,
        space = 8 + Position::INIT_SPACE,
        seeds = [
            POSITION_SEED,
            perp_market.key().as_ref(),
            trader.key().as_ref(),
            position_id.to_le_bytes().as_ref(),
        ],
        bump,
    )]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = trader)]
    pub trader_usdc: Box<Account<'info, TokenAccount>>,
    pub pm: PmTrade<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handle_open_position(
    mut ctx: Context<OpenPosition>,
    position_id: u64,
    side: Side,
    collateral: u64,
    leverage_bps: u16,
    min_tokens_out: u64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let side = side.as_u8();
    let a = &mut ctx.accounts;
    let p = a.config.params;
    require!(!a.config.paused, LongshotError::Paused);

    let m = a.pm.load(&a.perp_market, &a.config)?;
    require!(a.perp_market.status == MARKET_ACTIVE, LongshotError::MarketSettled);
    require!(!m.resolved, LongshotError::MarketResolved);
    require!(now < m.end_ts, LongshotError::MarketExpired);
    require!(
        now - a.perp_market.last_update_ts <= p.max_staleness_secs as i64,
        LongshotError::StaleFeed
    );

    // Leverage taper: lower max leverage as the market ages, close-only at the end.
    let band = math::taper_band(m.start_ts, m.end_ts, now, &p.taper_time_left_bps);
    let max_lev = p.taper_max_leverage_bps[band];
    require!(max_lev > 0, LongshotError::CloseOnly);
    require!(leverage_bps > ONE_X_BPS, LongshotError::LeverageTooLow);
    require!(leverage_bps <= max_lev, LongshotError::LeverageTooHigh);
    require!(collateral >= p.min_collateral, LongshotError::CollateralTooSmall);

    let notional = mul_div(collateral, leverage_bps as u64, BPS)?;
    let debt = notional - collateral;
    require!(
        a.pool.free_liquidity(a.pm.pool_vault.amount) >= debt,
        LongshotError::InsufficientPoolLiquidity
    );

    // Open interest per side capped to the pm-AMM pool's depth V(P).
    let side_cap = mul_div(m.pool_value_now(now)?, p.oi_cap_bps as u64, BPS)?;
    let side_oi = if side == SIDE_LONG {
        a.perp_market.long_notional
    } else {
        a.perp_market.short_notional
    };
    require!(
        side_oi.saturating_add(notional) <= side_cap,
        LongshotError::OpenInterestCap
    );
    require!(
        notional <= mul_div(side_cap, p.position_cap_bps as u64, BPS)?,
        LongshotError::PositionCap
    );

    // Collateral in, then buy the side token with collateral + loan.
    token::transfer_checked(
        CpiContext::new(
            a.pm.token_program.key(),
            TransferChecked {
                from: a.trader_usdc.to_account_info(),
                mint: a.pm.collateral_mint.to_account_info(),
                to: a.pm.pool_vault.to_account_info(),
                authority: a.trader.to_account_info(),
            },
        ),
        collateral,
        a.pm.collateral_mint.decimals,
    )?;
    let before = a.pm.custody(side).amount;
    a.pm.swap(buy_direction(side), notional, min_tokens_out, a.pool.authority_bump)?;
    a.pm.reload_balances()?;
    let tokens = a.pm.custody(side).amount.saturating_sub(before);
    require!(tokens > 0, LongshotError::NoTokensReceived);

    // Must start above maintenance at the mark, so nobody opens pre-liquidated.
    let mm = p.taper_maintenance_bps[band];
    let value = math::token_value(tokens, math::side_price(side, a.perp_market.twap));
    require!(
        !math::is_liquidatable(value, debt, mm),
        LongshotError::InitialMarginTooLow
    );

    let entry_price = mul_div(notional, PRICE_SCALE, tokens)?;
    let pos = &mut a.position;
    pos.owner = a.trader.key();
    pos.perp_market = a.perp_market.key();
    pos.position_id = position_id;
    pos.side = side;
    pos.collateral = collateral;
    pos.notional = notional;
    pos.debt = debt;
    pos.tokens = tokens;
    pos.entry_price = entry_price;
    pos.opened_at = now;
    pos.bump = ctx.bumps.position;

    let mk = &mut a.perp_market;
    if side == SIDE_LONG {
        mk.long_notional = mk.long_notional.saturating_add(notional);
        mk.long_tokens = mk.long_tokens.saturating_add(tokens);
    } else {
        mk.short_notional = mk.short_notional.saturating_add(notional);
        mk.short_tokens = mk.short_tokens.saturating_add(tokens);
    }
    mk.open_positions = mk.open_positions.saturating_add(1);
    a.pool.total_borrowed = a.pool.total_borrowed.saturating_add(debt);

    emit!(PositionOpened {
        position: a.position.key(),
        owner: a.trader.key(),
        perp_market: a.perp_market.key(),
        side,
        collateral,
        notional,
        debt,
        tokens,
        entry_price,
        twap: a.perp_market.twap,
        ts: now,
    });
    Ok(())
}

// ------------------------------------------------------------ close_position

#[derive(Accounts)]
pub struct ClosePosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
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
        has_one = owner,
        has_one = perp_market,
        seeds = [
            POSITION_SEED,
            perp_market.key().as_ref(),
            owner.key().as_ref(),
            position.position_id.to_le_bytes().as_ref(),
        ],
        bump = position.bump,
    )]
    pub position: Box<Account<'info, Position>>,
    #[account(mut, token::mint = config.collateral_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,
    pub pm: PmTrade<'info>,
}

/// Sell the tokens at the pm-AMM price (the owner's own fill, so `min_usdc_out`
/// is their slippage guard), repay the loan, send the rest to the owner. If the
/// fill does not cover the debt, the pool takes the loss, so the fill must then
/// be as good as a liquidation's (within `liq_max_slippage_bps` of the TWAP).
pub fn handle_close_position(mut ctx: Context<ClosePosition>, min_usdc_out: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let a = &mut ctx.accounts;
    let m = a.pm.load(&a.perp_market, &a.config)?;
    require!(!m.resolved, LongshotError::MarketResolved);
    require!(now < m.end_ts, LongshotError::MarketExpired);

    let pos = (**a.position).clone();
    let before = a.pm.pool_vault.amount;
    a.pm.swap(sell_direction(pos.side), pos.tokens, min_usdc_out, a.pool.authority_bump)?;
    a.pm.reload_balances()?;
    let proceeds = a.pm.pool_vault.amount.saturating_sub(before);
    if proceeds < pos.debt {
        let p = a.config.params;
        let value = math::token_value(pos.tokens, math::side_price(pos.side, a.perp_market.twap));
        require!(
            proceeds >= math::liquidation_min_out(value, p.liq_max_slippage_bps),
            LongshotError::ShortfallSlippage
        );
    }

    let split = math::split_proceeds(proceeds, pos.debt, 0);
    pay_from_pool(
        &a.pm.token_program,
        &a.pm.collateral_mint,
        &a.pm.pool_vault,
        a.owner_usdc.to_account_info(),
        a.pm.authority.to_account_info(),
        a.pool.authority_bump,
        split.to_owner,
    )?;
    release_position(&mut a.pool, &mut a.perp_market, &pos, &split);

    emit!(PositionClosed {
        position: a.position.key(),
        owner: pos.owner,
        perp_market: pos.perp_market,
        side: pos.side,
        reason: 0,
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

// ----------------------------------------------------------------- liquidate

#[derive(Accounts)]
pub struct Liquidate<'info> {
    #[account(mut)]
    pub liquidator: Signer<'info>,
    /// CHECK: position owner, only receives the position account's rent. Not
    /// `SystemAccount`: an owner could reassign its address to another program
    /// and make the position impossible to liquidate.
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
    #[account(mut, token::mint = config.collateral_mint)]
    pub liquidator_usdc: Box<Account<'info, TokenAccount>>,
    pub pm: PmTrade<'info>,
}

/// Anyone can liquidate when equity at the TWAP is below maintenance. The sell
/// must fill within `liq_max_slippage_bps` (+ the 2% fee) of the TWAP value, so
/// a liquidator cannot dump the tokens into a price they pushed themselves.
pub fn handle_liquidate(mut ctx: Context<Liquidate>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let a = &mut ctx.accounts;
    let p = a.config.params;
    let m = a.pm.load(&a.perp_market, &a.config)?;
    let pos = (**a.position).clone();
    let price = liquidatable_price(&p, &a.perp_market, &m, &pos, now)?;
    let value = math::token_value(pos.tokens, price);
    let min_out = math::liquidation_min_out(value, p.liq_max_slippage_bps);
    let before = a.pm.pool_vault.amount;
    a.pm.swap(sell_direction(pos.side), pos.tokens, min_out, a.pool.authority_bump)?;
    a.pm.reload_balances()?;
    let proceeds = a.pm.pool_vault.amount.saturating_sub(before);

    let split = math::split_proceeds(proceeds, pos.debt, p.liq_bonus_bps);
    let bump = a.pool.authority_bump;
    pay_from_pool(
        &a.pm.token_program,
        &a.pm.collateral_mint,
        &a.pm.pool_vault,
        a.owner_usdc.to_account_info(),
        a.pm.authority.to_account_info(),
        bump,
        split.to_owner,
    )?;
    pay_from_pool(
        &a.pm.token_program,
        &a.pm.collateral_mint,
        &a.pm.pool_vault,
        a.liquidator_usdc.to_account_info(),
        a.pm.authority.to_account_info(),
        bump,
        split.bonus,
    )?;
    release_position(&mut a.pool, &mut a.perp_market, &pos, &split);

    emit!(PositionClosed {
        position: a.position.key(),
        owner: pos.owner,
        perp_market: pos.perp_market,
        side: pos.side,
        reason: 1,
        proceeds,
        repay: split.repay,
        bad_debt: split.bad_debt,
        bonus: split.bonus,
        to_owner: split.to_owner,
        liquidator: a.liquidator.key(),
        ts: now,
    });
    Ok(())
}

/// Checks a position can be liquidated now and returns its side-token TWAP
/// price: live market, fresh feed, equity below the current maintenance margin.
fn liquidatable_price(
    p: &ConfigParams,
    market: &PerpMarket,
    m: &PmMarket,
    pos: &Position,
    now: i64,
) -> Result<u64> {
    require!(!m.resolved, LongshotError::MarketResolved);
    require!(now < m.end_ts, LongshotError::MarketExpired);
    require!(
        now - market.last_update_ts <= p.max_staleness_secs as i64,
        LongshotError::StaleFeed
    );
    let band = math::taper_band(m.start_ts, m.end_ts, now, &p.taper_time_left_bps);
    let price = math::side_price(pos.side, market.twap);
    require!(
        math::is_liquidatable(math::token_value(pos.tokens, price), pos.debt, p.taper_maintenance_bps[band]),
        LongshotError::NotLiquidatable
    );
    Ok(price)
}

// --------------------------------------------------------- liquidate_partial

#[derive(Accounts)]
pub struct LiquidatePartial<'info> {
    pub liquidator: Signer<'info>,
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
    #[account(mut, token::mint = config.collateral_mint)]
    pub liquidator_usdc: Box<Account<'info, TokenAccount>>,
    pub pm: PmTrade<'info>,
}

/// Sells `tokens` of a liquidatable position, when selling all of it cannot
/// fill within the slippage bound (a thin pool or a price gap). At most half
/// per call, and what stays must be worth at least `min_collateral`. Same checks
/// and the same fill bound as `liquidate`, applied to the part sold. The
/// proceeds repay debt; the rest of the position stays open with what is left.
pub fn handle_liquidate_partial(mut ctx: Context<LiquidatePartial>, tokens: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let a = &mut ctx.accounts;
    let p = a.config.params;
    let m = a.pm.load(&a.perp_market, &a.config)?;
    let pos = (**a.position).clone();
    let price = liquidatable_price(&p, &a.perp_market, &m, &pos, now)?;
    require!(
        math::partial_size_ok(pos.tokens, tokens, price, p.min_collateral),
        LongshotError::InvalidPartialSize
    );

    let min_out = math::liquidation_min_out(math::token_value(tokens, price), p.liq_max_slippage_bps);
    let before = a.pm.pool_vault.amount;
    a.pm.swap(sell_direction(pos.side), tokens, min_out, a.pool.authority_bump)?;
    a.pm.reload_balances()?;
    let proceeds = a.pm.pool_vault.amount.saturating_sub(before);

    let fill = math::partial_liquidation(
        pos.tokens,
        pos.debt,
        pos.notional,
        pos.collateral,
        tokens,
        proceeds,
        p.liq_bonus_bps,
    );
    let bump = a.pool.authority_bump;
    pay_from_pool(
        &a.pm.token_program,
        &a.pm.collateral_mint,
        &a.pm.pool_vault,
        a.owner_usdc.to_account_info(),
        a.pm.authority.to_account_info(),
        bump,
        fill.to_owner,
    )?;
    pay_from_pool(
        &a.pm.token_program,
        &a.pm.collateral_mint,
        &a.pm.pool_vault,
        a.liquidator_usdc.to_account_info(),
        a.pm.authority.to_account_info(),
        bump,
        fill.bonus,
    )?;

    a.pool.total_borrowed = a.pool.total_borrowed.saturating_sub(fill.repay);
    a.pool.total_liquidation_bonus = a.pool.total_liquidation_bonus.saturating_add(fill.bonus);
    let market = &mut a.perp_market;
    if pos.side == SIDE_LONG {
        market.long_notional = market.long_notional.saturating_sub(fill.notional_released);
        market.long_tokens = market.long_tokens.saturating_sub(tokens);
    } else {
        market.short_notional = market.short_notional.saturating_sub(fill.notional_released);
        market.short_tokens = market.short_tokens.saturating_sub(tokens);
    }
    let position = &mut a.position;
    position.tokens = fill.tokens_left;
    position.debt = fill.debt_left;
    position.notional -= fill.notional_released;
    position.collateral -= fill.collateral_released;

    emit!(PositionReduced {
        position: position.key(),
        owner: pos.owner,
        perp_market: pos.perp_market,
        side: pos.side,
        tokens_sold: tokens,
        proceeds,
        repay: fill.repay,
        bonus: fill.bonus,
        to_owner: fill.to_owner,
        tokens_left: fill.tokens_left,
        debt_left: fill.debt_left,
        liquidator: a.liquidator.key(),
        ts: now,
    });
    Ok(())
}
