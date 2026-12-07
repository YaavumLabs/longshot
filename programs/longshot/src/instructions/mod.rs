pub mod admin;
pub mod feed;
pub mod settle;
pub mod trade;

pub use admin::*;
pub use feed::*;
pub use settle::*;
pub use trade::*;

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::constants::*;
use crate::errors::LongshotError;
use crate::math::Split;
use crate::state::{PerpMarket, Pool, Position};

/// a × b / c with a u128 intermediate.
pub(crate) fn mul_div(a: u64, b: u64, c: u64) -> Result<u64> {
    require!(c != 0, LongshotError::MathOverflow);
    u64::try_from(a as u128 * b as u128 / c as u128).map_err(|_| error!(LongshotError::MathOverflow))
}

/// Pay `amount` out of the pool vault, signed by the authority PDA.
pub(crate) fn pay_from_pool<'info>(
    token_program: &Program<'info, Token>,
    mint: &Account<'info, Mint>,
    pool_vault: &Account<'info, TokenAccount>,
    to: AccountInfo<'info>,
    authority: AccountInfo<'info>,
    authority_bump: u8,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let seeds: &[&[u8]] = &[AUTHORITY_SEED, &[authority_bump]];
    let signer = &[seeds];
    let accounts = TransferChecked {
        from: pool_vault.to_account_info(),
        mint: mint.to_account_info(),
        to,
        authority,
    };
    token::transfer_checked(
        CpiContext::new(token_program.key(), accounts).with_signer(signer),
        amount,
        mint.decimals,
    )
}

/// Remove a finished position from the pool and market books.
pub(crate) fn release_position(
    pool: &mut Pool,
    market: &mut PerpMarket,
    position: &Position,
    split: &Split,
) {
    pool.total_borrowed = pool.total_borrowed.saturating_sub(position.debt);
    pool.bad_debt = pool.bad_debt.saturating_add(split.bad_debt);
    pool.total_liquidation_bonus = pool.total_liquidation_bonus.saturating_add(split.bonus);
    if position.side == SIDE_LONG {
        market.long_notional = market.long_notional.saturating_sub(position.notional);
        market.long_tokens = market.long_tokens.saturating_sub(position.tokens);
    } else {
        market.short_notional = market.short_notional.saturating_sub(position.notional);
        market.short_tokens = market.short_tokens.saturating_sub(position.tokens);
    }
    market.open_positions = market.open_positions.saturating_sub(1);
}
