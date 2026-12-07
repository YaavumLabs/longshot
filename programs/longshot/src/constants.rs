use anchor_lang::prelude::*;

// ---- PDA seeds ----
pub const CONFIG_SEED: &[u8] = b"config";
pub const POOL_SEED: &[u8] = b"pool";
/// Data-less PDA that owns the pool vault and the YES/NO custody accounts and
/// signs every CPI into the pm-AMM.
pub const AUTHORITY_SEED: &[u8] = b"authority";
pub const PERP_MARKET_SEED: &[u8] = b"perp_market";
pub const POSITION_SEED: &[u8] = b"position";

// ---- fixed-point scales ----
/// Prices (YES probability) are stored as u64 with 1_000_000 = 1.0.
pub const PRICE_SCALE: u64 = 1_000_000;
pub const BPS: u64 = 10_000;
/// 1x leverage in bps.
pub const ONE_X_BPS: u16 = 10_000;

// ---- pm-AMM facts (devnet program GV1FMGHR…N16y, SDK 0.2.0) ----
/// 2% fee on the USDC leg of every pm-AMM swap.
pub const PM_SWAP_FEE_BPS: u64 = 200;
/// Anchor discriminator of the pm-AMM `Market` account.
pub const PM_MARKET_DISCRIMINATOR: [u8; 8] = [219, 190, 213, 55, 0, 227, 198, 154];
/// Bytes we read from a pm-AMM `Market` (the account is allocated at 443).
pub const PM_MARKET_MIN_LEN: usize = 429;
/// Receives 50% of every pm-AMM swap fee.
pub const PM_PROTOCOL_DAO: Pubkey = pubkey!("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");
/// `Market.winning_side` values.
pub const PM_WINNER_YES: u8 = 1;
pub const PM_WINNER_NO: u8 = 2;

// ---- PerpMarket.status ----
pub const MARKET_ACTIVE: u8 = 0;
pub const MARKET_SETTLED: u8 = 1;

// ---- Position.side ----
pub const SIDE_LONG: u8 = 0;
pub const SIDE_SHORT: u8 = 1;

/// One TWAP update counts for at most this many minimum intervals, so the first
/// sample after a keeper outage cannot carry a whole window's weight.
pub const TWAP_MAX_DT_INTERVALS: u64 = 4;
