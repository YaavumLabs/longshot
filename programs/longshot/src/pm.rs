//! pm-AMM integration: read the `Market` account, and CPI into `swap` /
//! `claim_winnings` with the `authority` PDA as signer.

use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::constants::*;
use crate::errors::LongshotError;
use crate::math;
use crate::pm_amm::{self, program::PmAmm, types::SwapDirection};
use crate::state::{Config, PerpMarket};

// Byte offsets in the pm-AMM `Market` account (Borsh, after the 8-byte
// discriminator). Checked against live devnet accounts on Dec 7.
const OFF_AUTHORITY: usize = 8;
const OFF_COLLATERAL_MINT: usize = 48;
const OFF_YES_MINT: usize = 80;
const OFF_NO_MINT: usize = 112;
const OFF_VAULT: usize = 144;
const OFF_START_TS: usize = 176;
const OFF_END_TS: usize = 184;
const OFF_L_ZERO: usize = 192;
const OFF_RESERVE_YES: usize = 208;
const OFF_RESERVE_NO: usize = 224;
const OFF_LAST_ACCRUAL_TS: usize = 240;
const OFF_RESOLVED: usize = 312;
const OFF_WINNING_SIDE: usize = 313;

/// The fields Longshot needs from a pm-AMM `Market`.
#[derive(Clone, Copy, Debug)]
pub struct PmMarket {
    pub authority: Pubkey,
    pub collateral_mint: Pubkey,
    pub yes_mint: Pubkey,
    pub no_mint: Pubkey,
    pub vault: Pubkey,
    pub start_ts: i64,
    pub end_ts: i64,
    pub l_zero: u128,
    pub reserve_yes: u128,
    pub reserve_no: u128,
    pub last_accrual_ts: i64,
    pub resolved: bool,
    /// 0 unresolved, 1 YES, 2 NO.
    pub winning_side: u8,
}

fn pubkey_at(d: &[u8], o: usize) -> Pubkey {
    Pubkey::new_from_array(d[o..o + 32].try_into().unwrap())
}
fn i64_at(d: &[u8], o: usize) -> i64 {
    i64::from_le_bytes(d[o..o + 8].try_into().unwrap())
}
fn u128_at(d: &[u8], o: usize) -> u128 {
    u128::from_le_bytes(d[o..o + 16].try_into().unwrap())
}

impl PmMarket {
    /// Owner, discriminator and length are checked before any field is read.
    pub fn load(info: &AccountInfo) -> Result<Self> {
        require_keys_eq!(*info.owner, pm_amm::ID, LongshotError::InvalidPmMarket);
        let d = info.try_borrow_data()?;
        require!(
            d.len() >= PM_MARKET_MIN_LEN && d[..8] == PM_MARKET_DISCRIMINATOR,
            LongshotError::InvalidPmMarket
        );
        Ok(Self {
            authority: pubkey_at(&d, OFF_AUTHORITY),
            collateral_mint: pubkey_at(&d, OFF_COLLATERAL_MINT),
            yes_mint: pubkey_at(&d, OFF_YES_MINT),
            no_mint: pubkey_at(&d, OFF_NO_MINT),
            vault: pubkey_at(&d, OFF_VAULT),
            start_ts: i64_at(&d, OFF_START_TS),
            end_ts: i64_at(&d, OFF_END_TS),
            l_zero: u128_at(&d, OFF_L_ZERO),
            reserve_yes: u128_at(&d, OFF_RESERVE_YES),
            reserve_no: u128_at(&d, OFF_RESERVE_NO),
            last_accrual_ts: i64_at(&d, OFF_LAST_ACCRUAL_TS),
            resolved: d[OFF_RESOLVED] != 0,
            winning_side: d[OFF_WINNING_SIDE],
        })
    }

    fn z(&self) -> Result<f64> {
        math::curve_z(
            self.reserve_yes,
            self.reserve_no,
            self.l_zero,
            self.end_ts - self.last_accrual_ts,
        )
        .ok_or_else(|| error!(LongshotError::MathOverflow))
    }

    /// Spot YES price (PRICE_SCALE) straight from the reserves. Manipulable
    /// inside one transaction: only ever feed it into the TWAP.
    pub fn spot_price(&self) -> Result<u64> {
        Ok(math::price_to_scaled(math::norm_cdf(self.z()?)))
    }

    /// Pool value V(P) now, in collateral units. Shrinks with √(T − t).
    pub fn pool_value_now(&self, now: i64) -> Result<u64> {
        Ok(math::pool_value(self.l_zero, self.end_ts - now, self.z()?))
    }
}

/// Every account a pm-AMM swap needs, validated against the listed market.
#[derive(Accounts)]
pub struct PmTrade<'info> {
    /// CHECK: data-less PDA (seeds checked) that signs the CPI and owns the
    /// pool vault and the custody accounts.
    #[account(mut, seeds = [AUTHORITY_SEED], bump)]
    pub authority: UncheckedAccount<'info>,
    /// CHECK: pm-AMM Market; owner, discriminator and address are checked in
    /// `PmTrade::load` against the PerpMarket.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,
    pub collateral_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub yes_mint: Box<Account<'info, Mint>>,
    #[account(mut)]
    pub no_mint: Box<Account<'info, Mint>>,
    /// CHECK: pm-AMM market vault, checked against the market in `load`.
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
    /// pm-AMM protocol DAO fee account (owner checked in `load`). `dup`: it
    /// may also be the caller's own USDC account; token accounts are never
    /// serialized by this program, so aliasing is safe.
    #[account(mut, dup, token::mint = collateral_mint)]
    pub dao_usdc: Box<Account<'info, TokenAccount>>,
    /// Market creator fee account (owner checked in `load`). `dup`: when the
    /// creator trades, closes or liquidates on its own market this is also its
    /// trader/owner/liquidator USDC account.
    #[account(mut, dup, token::mint = collateral_mint)]
    pub creator_usdc: Box<Account<'info, TokenAccount>>,
    pub pm_amm_program: Program<'info, PmAmm>,
    pub token_program: Program<'info, Token>,
}

impl<'info> PmTrade<'info> {
    /// Check every account against the listed market and return its state.
    pub fn load(&self, perp_market: &PerpMarket, config: &Config) -> Result<PmMarket> {
        require_keys_eq!(
            self.pm_market.key(),
            perp_market.pm_market,
            LongshotError::PmMarketMismatch
        );
        let m = PmMarket::load(&self.pm_market.to_account_info())?;
        require_keys_eq!(m.collateral_mint, config.collateral_mint, LongshotError::CollateralMismatch);
        require_keys_eq!(self.collateral_mint.key(), m.collateral_mint, LongshotError::CollateralMismatch);
        require_keys_eq!(self.yes_mint.key(), m.yes_mint, LongshotError::PmMarketMismatch);
        require_keys_eq!(self.no_mint.key(), m.no_mint, LongshotError::PmMarketMismatch);
        require_keys_eq!(self.pm_vault.key(), m.vault, LongshotError::PmMarketMismatch);
        require_keys_eq!(self.dao_usdc.owner, PM_PROTOCOL_DAO, LongshotError::InvalidFeeAccount);
        require_keys_eq!(self.creator_usdc.owner, m.authority, LongshotError::InvalidFeeAccount);
        Ok(m)
    }

    /// Custody account holding the tokens of `side`.
    pub fn custody(&self, side: u8) -> &Account<'info, TokenAccount> {
        if side == SIDE_LONG {
            &self.custody_yes
        } else {
            &self.custody_no
        }
    }

    pub fn reload_balances(&mut self) -> Result<()> {
        self.pool_vault.reload()?;
        self.custody_yes.reload()?;
        self.custody_no.reload()?;
        Ok(())
    }

    /// Swap on the pm-AMM, signed by the authority PDA.
    pub fn swap(
        &self,
        direction: SwapDirection,
        amount_in: u64,
        min_output: u64,
        authority_bump: u8,
    ) -> Result<()> {
        let seeds: &[&[u8]] = &[AUTHORITY_SEED, &[authority_bump]];
        let signer = &[seeds];
        let accounts = pm_amm::cpi::accounts::Swap {
            signer: self.authority.to_account_info(),
            market: self.pm_market.to_account_info(),
            collateral_mint: self.collateral_mint.to_account_info(),
            yes_mint: self.yes_mint.to_account_info(),
            no_mint: self.no_mint.to_account_info(),
            vault: self.pm_vault.to_account_info(),
            user_collateral: self.pool_vault.to_account_info(),
            user_yes: self.custody_yes.to_account_info(),
            user_no: self.custody_no.to_account_info(),
            dao_usdc: self.dao_usdc.to_account_info(),
            creator_usdc: Some(self.creator_usdc.to_account_info()),
            token_program: self.token_program.to_account_info(),
        };
        let ctx = CpiContext::new(self.pm_amm_program.key(), accounts).with_signer(signer);
        pm_amm::cpi::swap(ctx, direction, amount_in, min_output)
    }
}

/// Buy direction for a side: longs hold YES, shorts hold NO.
pub fn buy_direction(side: u8) -> SwapDirection {
    if side == SIDE_LONG {
        SwapDirection::UsdcToYes
    } else {
        SwapDirection::UsdcToNo
    }
}

pub fn sell_direction(side: u8) -> SwapDirection {
    if side == SIDE_LONG {
        SwapDirection::YesToUsdc
    } else {
        SwapDirection::NoToUsdc
    }
}
