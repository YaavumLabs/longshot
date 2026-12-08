use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::LongshotError;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum Side {
    /// Gains when the YES probability rises. Backed by YES tokens.
    Long,
    /// Gains when the YES probability falls. Backed by NO tokens.
    Short,
}

impl Side {
    pub fn as_u8(self) -> u8 {
        match self {
            Side::Long => SIDE_LONG,
            Side::Short => SIDE_SHORT,
        }
    }
}

/// Risk parameters. All "starting values" are proposals to tune on devnet.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace, Debug)]
pub struct ConfigParams {
    /// Time-left thresholds (bps of the market's life), strictly descending,
    /// e.g. [5000, 2500, 1000] = bands >50%, 25-50%, 10-25%, <10%.
    pub taper_time_left_bps: [u16; 3],
    /// Max leverage for NEW positions per band (bps, 10_000 = 1x, 0 = close-only).
    pub taper_max_leverage_bps: [u16; 4],
    /// Maintenance margin per band (bps of position value). Rises toward expiry
    /// so positions de-risk before the market jumps to 0 or 1. The last band is
    /// 9_999: every position that still has a loan is liquidatable there, so no
    /// loan is left when the market resolves.
    pub taper_maintenance_bps: [u16; 4],
    /// Share of the post-debt remainder paid to the liquidator.
    pub liq_bonus_bps: u16,
    /// Liquidation sells must fill within this distance of the TWAP value
    /// (on top of the 2% pm-AMM fee), or they revert.
    pub liq_max_slippage_bps: u16,
    /// TWAP time constant.
    pub twap_window_secs: u32,
    /// Minimum seconds between two TWAP updates.
    pub twap_min_interval_secs: u32,
    /// Max distance (PRICE_SCALE units) a single sample may pull from the TWAP.
    pub twap_max_step: u32,
    /// open / liquidate fail if the TWAP is older than this.
    pub max_staleness_secs: u32,
    /// Per-side open-interest cap, in bps of the pm-AMM pool value V(P).
    pub oi_cap_bps: u16,
    /// Per-position cap, in bps of the per-side cap.
    pub position_cap_bps: u16,
    /// Minimum collateral per position (raw collateral units).
    pub min_collateral: u64,
}

impl ConfigParams {
    pub fn validate(&self) -> Result<()> {
        let t = self.taper_time_left_bps;
        require!(
            (t[0] as u64) <= BPS && t[0] > t[1] && t[1] > t[2],
            LongshotError::InvalidParams
        );
        for lev in self.taper_max_leverage_bps {
            require!(lev == 0 || lev > ONE_X_BPS, LongshotError::InvalidParams);
        }
        for mm in self.taper_maintenance_bps {
            require!((mm as u64) < BPS, LongshotError::InvalidParams);
        }
        require!((self.liq_bonus_bps as u64) <= BPS, LongshotError::InvalidParams);
        require!(
            (self.liq_max_slippage_bps as u64) + PM_SWAP_FEE_BPS < BPS,
            LongshotError::InvalidParams
        );
        require!(self.twap_window_secs > 0, LongshotError::InvalidParams);
        require!(
            (self.twap_max_step as u64) <= PRICE_SCALE,
            LongshotError::InvalidParams
        );
        require!((self.position_cap_bps as u64) <= BPS, LongshotError::InvalidParams);
        Ok(())
    }

    /// Starting values from the plan: 5x / 3x / 2x / close-only, and loans
    /// repaid in the close-only band.
    pub fn starting_values() -> Self {
        Self {
            taper_time_left_bps: [5_000, 2_500, 1_000],
            taper_max_leverage_bps: [50_000, 30_000, 20_000, 0],
            taper_maintenance_bps: [500, 800, 1_200, 9_999],
            liq_bonus_bps: 1_000,
            liq_max_slippage_bps: 1_500,
            twap_window_secs: 300,
            twap_min_interval_secs: 15,
            twap_max_step: 100_000,
            max_staleness_secs: 60,
            oi_cap_bps: 5_000,
            position_cap_bps: 2_500,
            min_collateral: 1_000_000,
        }
    }
}

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub collateral_mint: Pubkey,
    pub params: ConfigParams,
    /// Blocks new positions only. Closing, liquidating and settling still work.
    pub paused: bool,
    pub bump: u8,
}

/// The lender behind every position. Seeded by the team (LP shares are a stretch goal).
#[account]
#[derive(InitSpace)]
pub struct Pool {
    pub total_deposits: u64,
    /// Outstanding loans to open positions (raw collateral units).
    pub total_borrowed: u64,
    /// Losses the pool absorbed when a position could not repay its debt.
    pub bad_debt: u64,
    pub total_liquidation_bonus: u64,
    /// Winning-token redemptions sitting in the vault for positions that have
    /// not settled yet. Not lendable, not withdrawable.
    pub reserved: u64,
    pub bump: u8,
    pub authority_bump: u8,
}

impl Pool {
    /// Vault balance that can be lent or withdrawn.
    pub fn free_liquidity(&self, vault_amount: u64) -> u64 {
        vault_amount.saturating_sub(self.reserved)
    }
}

/// One per listed pm-AMM market.
#[account]
#[derive(InitSpace)]
pub struct PerpMarket {
    pub pm_market: Pubkey,
    pub yes_mint: Pubkey,
    pub no_mint: Pubkey,
    /// Copied from the pm-AMM market (drives the leverage taper).
    pub start_ts: i64,
    pub end_ts: i64,
    /// Mark price (YES probability, PRICE_SCALE). Liquidations use this, never spot.
    pub twap: u64,
    /// Last raw spot read from the pm-AMM reserves.
    pub last_spot: u64,
    pub last_update_ts: i64,
    /// Open interest in collateral units (notional at open).
    pub long_notional: u64,
    pub short_notional: u64,
    /// YES tokens (longs) and NO tokens (shorts) held in custody.
    pub long_tokens: u64,
    pub short_tokens: u64,
    pub open_positions: u32,
    pub status: u8,
    /// pm-AMM winning side once settled: 1 = YES, 2 = NO.
    pub winning_side: u8,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub owner: Pubkey,
    pub perp_market: Pubkey,
    pub position_id: u64,
    /// 0 = long (YES tokens), 1 = short (NO tokens).
    pub side: u8,
    pub collateral: u64,
    /// collateral × leverage, spent on the pm-AMM swap.
    pub notional: u64,
    /// Borrowed from the pool: notional − collateral.
    pub debt: u64,
    /// YES or NO tokens received from the swap (fee already taken).
    pub tokens: u64,
    /// Effective entry price of the side token (PRICE_SCALE), fee included.
    pub entry_price: u64,
    pub opened_at: i64,
    pub bump: u8,
}
