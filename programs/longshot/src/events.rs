//! Events for the indexer and the stats page (users, trades, volume, fees).

use anchor_lang::prelude::*;

#[event]
pub struct MarketListed {
    pub perp_market: Pubkey,
    pub pm_market: Pubkey,
    pub end_ts: i64,
    pub twap: u64,
}

#[event]
pub struct TwapUpdated {
    pub perp_market: Pubkey,
    pub spot: u64,
    pub twap: u64,
    pub ts: i64,
}

#[event]
pub struct PositionOpened {
    pub position: Pubkey,
    pub owner: Pubkey,
    pub perp_market: Pubkey,
    pub side: u8,
    pub collateral: u64,
    pub notional: u64,
    pub debt: u64,
    pub tokens: u64,
    pub entry_price: u64,
    pub twap: u64,
    pub ts: i64,
}

/// `reason`: 0 = closed by owner, 1 = liquidated, 2 = settled at resolution.
#[event]
pub struct PositionClosed {
    pub position: Pubkey,
    pub owner: Pubkey,
    pub perp_market: Pubkey,
    pub side: u8,
    pub reason: u8,
    pub proceeds: u64,
    pub repay: u64,
    pub bad_debt: u64,
    pub bonus: u64,
    pub to_owner: u64,
    pub liquidator: Pubkey,
    pub ts: i64,
}

/// A liquidation that sold `tokens_sold` and left the rest of the position open.
#[event]
pub struct PositionReduced {
    pub position: Pubkey,
    pub owner: Pubkey,
    pub perp_market: Pubkey,
    pub side: u8,
    pub tokens_sold: u64,
    pub proceeds: u64,
    pub repay: u64,
    pub bonus: u64,
    pub to_owner: u64,
    pub tokens_left: u64,
    pub debt_left: u64,
    pub liquidator: Pubkey,
    pub ts: i64,
}

#[event]
pub struct MarketSettled {
    pub perp_market: Pubkey,
    pub winning_side: u8,
    pub payout: u64,
    pub ts: i64,
}
