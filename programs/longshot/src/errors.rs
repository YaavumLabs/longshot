use anchor_lang::prelude::*;

#[error_code]
pub enum LongshotError {
    #[msg("Protocol is paused for new positions")]
    Paused,
    #[msg("Invalid config parameters")]
    InvalidParams,
    #[msg("Account is not a pm-AMM Market")]
    InvalidPmMarket,
    #[msg("pm-AMM account does not match the listed market")]
    PmMarketMismatch,
    #[msg("Collateral mint does not match the config")]
    CollateralMismatch,
    #[msg("pm-AMM market is already resolved")]
    MarketResolved,
    #[msg("pm-AMM market is not resolved yet")]
    MarketNotResolved,
    #[msg("pm-AMM market has expired")]
    MarketExpired,
    #[msg("Perp market is already settled")]
    MarketSettled,
    #[msg("Perp market is not settled yet")]
    MarketNotSettled,
    #[msg("Price feed is stale; call update_twap first")]
    StaleFeed,
    #[msg("TWAP was updated too recently")]
    TwapTooSoon,
    #[msg("Leverage must be above 1x")]
    LeverageTooLow,
    #[msg("Leverage is above the current limit for this market")]
    LeverageTooHigh,
    #[msg("Market is close-only this close to expiry")]
    CloseOnly,
    #[msg("Collateral is below the minimum")]
    CollateralTooSmall,
    #[msg("Not enough free liquidity in the pool")]
    InsufficientPoolLiquidity,
    #[msg("Open interest cap reached for this side")]
    OpenInterestCap,
    #[msg("Position is larger than the per-position cap")]
    PositionCap,
    #[msg("Swap returned no tokens")]
    NoTokensReceived,
    #[msg("Position would be under maintenance margin at the TWAP")]
    InitialMarginTooLow,
    #[msg("Position is not liquidatable")]
    NotLiquidatable,
    #[msg("Fee account owner is wrong")]
    InvalidFeeAccount,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Only the program's upgrade authority can initialize")]
    Unauthorized,
    #[msg("A close that leaves debt unpaid must fill near the mark")]
    ShortfallSlippage,
    #[msg("A partial liquidation may sell at most half and must leave at least the minimum collateral in value")]
    InvalidPartialSize,
}
