use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::LongshotError;
use crate::events::TwapUpdated;
use crate::math;
use crate::pm::PmMarket;
use crate::state::{Config, PerpMarket};

/// Permissionless crank: read the pm-AMM reserves, fold the spot price into
/// the TWAP. No keeper key, no off-chain price. Guards: minimum interval
/// between samples, and each sample is clamped to ±twap_max_step.
#[derive(Accounts)]
pub struct UpdateTwap<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(
        mut,
        seeds = [PERP_MARKET_SEED, perp_market.pm_market.as_ref()],
        bump = perp_market.bump,
    )]
    pub perp_market: Box<Account<'info, PerpMarket>>,
    /// CHECK: must be the listed pm-AMM market; parsed in the handler.
    #[account(address = perp_market.pm_market @ LongshotError::PmMarketMismatch)]
    pub pm_market: UncheckedAccount<'info>,
}

pub fn handle_update_twap(ctx: Context<UpdateTwap>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let p = ctx.accounts.config.params;
    let m = PmMarket::load(&ctx.accounts.pm_market.to_account_info())?;
    let pm = &mut ctx.accounts.perp_market;

    require!(pm.status == MARKET_ACTIVE, LongshotError::MarketSettled);
    // Freeze at expiry: settlement uses the resolution, never the TWAP.
    require!(!m.resolved, LongshotError::MarketResolved);
    require!(now < m.end_ts, LongshotError::MarketExpired);
    let dt = now - pm.last_update_ts;
    require!(dt >= p.twap_min_interval_secs as i64, LongshotError::TwapTooSoon);

    let spot = m.spot_price()?;
    let max_dt = (p.twap_min_interval_secs as u64).saturating_mul(TWAP_MAX_DT_INTERVALS);
    pm.twap = math::twap_next(
        pm.twap,
        spot,
        (dt as u64).min(max_dt),
        p.twap_window_secs as u64,
        p.twap_max_step as u64,
    );
    pm.last_spot = spot;
    pm.last_update_ts = now;

    emit!(TwapUpdated {
        perp_market: pm.key(),
        spot,
        twap: pm.twap,
        ts: now,
    });
    Ok(())
}
