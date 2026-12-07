//! Pure math: pm-AMM price and depth, TWAP, leverage taper, margin checks.
//!
//! The pm-AMM curve: x = L(uΦ(u)+φ(u)−u), y = L(uΦ(u)+φ(u)) with u = (y−x)/L
//! and price P = Φ(u). Reserves are stored as of `last_accrual_ts` and scale
//! with L_eff = L0·√(T−t), so u (and the price) is unchanged by accrual:
//! the price can be read from the stored reserves with L_eff at last accrual.
//!
//! Floats are used only to derive prices and caps; token amounts stay integer.
//! `libm` is pure Rust, so results are deterministic on SBF.

use crate::constants::*;

const INV_SQRT_2PI: f64 = 0.398_942_280_401_432_7;
const I80F48_ONE: f64 = 281_474_976_710_656.0; // 2^48

/// Standard normal CDF Φ.
pub fn norm_cdf(z: f64) -> f64 {
    0.5 * (1.0 + libm::erf(z / core::f64::consts::SQRT_2))
}

/// Standard normal PDF φ.
pub fn norm_pdf(z: f64) -> f64 {
    INV_SQRT_2PI * libm::exp(-0.5 * z * z)
}

/// u = (y − x) / L_eff, from raw I80F48 bits (the 2^48 scale cancels).
/// `secs_left_at_accrual` = end_ts − last_accrual_ts.
pub fn curve_z(
    reserve_yes: u128,
    reserve_no: u128,
    l_zero: u128,
    secs_left_at_accrual: i64,
) -> Option<f64> {
    if l_zero == 0 {
        return None;
    }
    let secs = secs_left_at_accrual.max(1) as f64;
    let l_eff = (l_zero as f64) * libm::sqrt(secs);
    let z = ((reserve_no as f64) - (reserve_yes as f64)) / l_eff;
    if z.is_finite() {
        Some(z)
    } else {
        None
    }
}

/// YES price in [0, 1] → PRICE_SCALE units.
pub fn price_to_scaled(p: f64) -> u64 {
    let p = if p.is_finite() { p.clamp(0.0, 1.0) } else { 0.5 };
    libm::round(p * PRICE_SCALE as f64) as u64
}

/// Pool value V = L_eff(now)·φ(u), in raw collateral units (µUSDC).
pub fn pool_value(l_zero: u128, secs_left_now: i64, z: f64) -> u64 {
    if secs_left_now <= 0 {
        return 0;
    }
    let l0 = (l_zero as f64) / I80F48_ONE;
    let v = l0 * libm::sqrt(secs_left_now as f64) * norm_pdf(z);
    if v.is_finite() && v > 0.0 {
        v.min(u64::MAX as f64) as u64
    } else {
        0
    }
}

/// One TWAP step: clamp the sample to ±max_step around the TWAP, then move
/// toward it by dt/window (an exponential moving average in time).
pub fn twap_next(twap: u64, spot: u64, dt: u64, window: u64, max_step: u64) -> u64 {
    let lo = twap.saturating_sub(max_step);
    let hi = twap.saturating_add(max_step).min(PRICE_SCALE);
    let target = spot.clamp(lo, hi);
    let window = window.max(1);
    let dt = dt.min(window);
    if target >= twap {
        twap + ((target - twap) as u128 * dt as u128 / window as u128) as u64
    } else {
        twap - ((twap - target) as u128 * dt as u128 / window as u128) as u64
    }
}

/// Taper band 0..=3 from the share of the market's life that is left.
pub fn taper_band(start_ts: i64, end_ts: i64, now: i64, thresholds: &[u16; 3]) -> usize {
    let life = (end_ts - start_ts).max(1) as u128;
    let left = (end_ts - now).max(0) as u128;
    let left_bps = left * BPS as u128 / life;
    thresholds
        .iter()
        .position(|&t| left_bps > t as u128)
        .unwrap_or(3)
}

/// Price of the token backing a side: YES for longs, NO (= 1 − P) for shorts.
pub fn side_price(side: u8, yes_price: u64) -> u64 {
    if side == SIDE_LONG {
        yes_price
    } else {
        PRICE_SCALE.saturating_sub(yes_price)
    }
}

/// Value of `tokens` at `price` (PRICE_SCALE), in collateral units.
pub fn token_value(tokens: u64, price: u64) -> u64 {
    (tokens as u128 * price as u128 / PRICE_SCALE as u128) as u64
}

/// equity < maintenance × value  ⇔  value × (1 − mm) < debt
pub fn is_liquidatable(value: u64, debt: u64, maintenance_bps: u16) -> bool {
    let haircut = value as u128 * (BPS - maintenance_bps as u64) as u128 / BPS as u128;
    haircut < debt as u128
}

/// Side-token price at which a position hits maintenance: debt / (tokens × (1 − mm)).
pub fn liquidation_side_price(tokens: u64, debt: u64, maintenance_bps: u16) -> u64 {
    let denom = tokens as u128 * (BPS - maintenance_bps as u64) as u128;
    if denom == 0 {
        return PRICE_SCALE;
    }
    let p = debt as u128 * PRICE_SCALE as u128 * BPS as u128 / denom;
    p.min(PRICE_SCALE as u128) as u64
}

/// Minimum collateral a liquidation sell must return: TWAP value minus the
/// pm-AMM fee and the allowed slippage.
pub fn liquidation_min_out(value_at_twap: u64, max_slippage_bps: u16) -> u64 {
    let keep = BPS - PM_SWAP_FEE_BPS - max_slippage_bps as u64;
    (value_at_twap as u128 * keep as u128 / BPS as u128) as u64
}

#[derive(Debug, PartialEq, Eq)]
pub struct Split {
    /// Paid back to the pool.
    pub repay: u64,
    /// Debt the pool could not recover.
    pub bad_debt: u64,
    /// Paid to the liquidator (0 when closing or settling).
    pub bonus: u64,
    /// Paid to the position owner.
    pub to_owner: u64,
}

/// Split what a position returned: repay debt first, then the liquidator
/// bonus out of the remainder, then the owner.
pub fn split_proceeds(proceeds: u64, debt: u64, bonus_bps: u16) -> Split {
    let repay = proceeds.min(debt);
    let bad_debt = debt - repay;
    let rest = proceeds - repay;
    let bonus = (rest as u128 * bonus_bps as u128 / BPS as u128) as u64;
    Split {
        repay,
        bad_debt,
        bonus,
        to_owner: rest - bonus,
    }
}

/// What a partial liquidation changes: the position keeps `tokens_left` and
/// `debt_left`; nothing is written off, because the remaining tokens still
/// back the remaining debt. The liquidator bonus comes only out of proceeds
/// above the debt, as in a full liquidation.
#[derive(Debug, PartialEq, Eq)]
pub struct PartialFill {
    pub repay: u64,
    pub bonus: u64,
    pub to_owner: u64,
    pub tokens_left: u64,
    pub debt_left: u64,
    /// Share of the position's notional and collateral that left with `sold`.
    pub notional_released: u64,
    pub collateral_released: u64,
}

/// A partial liquidation may sell at most half of the position (close factor)
/// and must leave tokens worth at least `min_value` at `price`, so it never
/// leaves dust that a later full liquidation could not sell.
pub fn partial_size_ok(tokens: u64, sold: u64, price: u64, min_value: u64) -> bool {
    sold > 0 && sold <= tokens / 2 && token_value(tokens - sold, price) >= min_value
}

/// Apply the sale of `sold` of a position's `tokens` that returned `proceeds`.
/// Only call after `partial_size_ok`.
pub fn partial_liquidation(
    tokens: u64,
    debt: u64,
    notional: u64,
    collateral: u64,
    sold: u64,
    proceeds: u64,
    bonus_bps: u16,
) -> PartialFill {
    debug_assert!(sold > 0 && sold < tokens);
    let share = |x: u64| (x as u128 * sold as u128 / tokens as u128) as u64;
    let repay = proceeds.min(debt);
    let rest = proceeds - repay;
    let bonus = (rest as u128 * bonus_bps as u128 / BPS as u128) as u64;
    PartialFill {
        repay,
        bonus,
        to_owner: rest - bonus,
        tokens_left: tokens - sold,
        debt_left: debt - repay,
        notional_released: share(notional),
        collateral_released: share(collateral),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raw(v: f64) -> u128 {
        (v * I80F48_ONE) as u128
    }

    #[test]
    fn normal_distribution() {
        assert!((norm_cdf(0.0) - 0.5).abs() < 1e-12);
        assert!((norm_cdf(1.959_963_985) - 0.975).abs() < 1e-9);
        assert!((norm_cdf(-1.0) - 0.158_655_253_9).abs() < 1e-9);
        assert!((norm_pdf(0.0) - INV_SQRT_2PI).abs() < 1e-15);
    }

    /// Real devnet market "SOL ≥ $62.6908 · Dec 07 10:00 UTC · 1h", read on
    /// Dec 7: L0 = 3.0211e6, x = 3.0714e7, y = 7.3783e7 (µUSDC),
    /// end − last_accrual = 1672 s → u ≈ 0.3486, P ≈ 0.636.
    #[test]
    fn price_matches_devnet_market() {
        let z = curve_z(raw(30_714_000.0), raw(73_783_000.0), raw(3_021_100.0), 1_672).unwrap();
        assert!((z - 0.3486).abs() < 1e-3, "z = {z}");
        let p = price_to_scaled(norm_cdf(z));
        assert!((p as i64 - 636_300).abs() < 500, "p = {p}");
    }

    #[test]
    fn price_is_invariant_under_accrual() {
        // Scaling reserves and L_eff by the same factor keeps u, so the price
        // read at last accrual equals the price "now".
        let z_then = curve_z(raw(100.0), raw(140.0), raw(1.0), 400).unwrap();
        let k = (100.0f64 / 400.0).sqrt();
        let z_now = curve_z(raw(100.0 * k), raw(140.0 * k), raw(1.0), 100).unwrap();
        assert!((z_then - z_now).abs() < 1e-9);
    }

    #[test]
    fn pool_value_shrinks_with_time() {
        let early = pool_value(raw(3_021_100.0), 3_600, 0.3486);
        let late = pool_value(raw(3_021_100.0), 900, 0.3486);
        assert!(early > 0 && late > 0);
        assert_eq!(early / late, 2); // √(3600/900) = 2
        assert_eq!(pool_value(raw(1.0), 0, 0.0), 0);
    }

    #[test]
    fn twap_clamps_and_averages() {
        // Full window step lands on the (clamped) target.
        assert_eq!(twap_next(400_000, 480_000, 300, 300, 100_000), 480_000);
        assert_eq!(twap_next(400_000, 900_000, 300, 300, 100_000), 500_000);
        // 15 s of a 300 s window moves 5% of the gap.
        assert_eq!(twap_next(400_000, 500_000, 15, 300, 100_000), 405_000);
        assert_eq!(twap_next(400_000, 300_000, 15, 300, 100_000), 395_000);
        // Never leaves [0, 1].
        assert_eq!(twap_next(990_000, 1_000_000, 300, 300, 100_000), 1_000_000);
        assert_eq!(twap_next(10_000, 0, 300, 300, 100_000), 0);
    }

    #[test]
    fn taper_bands() {
        let t = [5_000, 2_500, 1_000];
        assert_eq!(taper_band(0, 1_000, 0, &t), 0); // 100% left
        assert_eq!(taper_band(0, 1_000, 500, &t), 1); // exactly 50% left
        assert_eq!(taper_band(0, 1_000, 700, &t), 1); // 30% left
        assert_eq!(taper_band(0, 1_000, 800, &t), 2); // 20% left
        assert_eq!(taper_band(0, 1_000, 950, &t), 3); // 5% left
        assert_eq!(taper_band(0, 1_000, 2_000, &t), 3); // expired
    }

    /// The worked example: $100 at 5x long at 40%. pm-AMM takes 2% of the
    /// $500 notional, so ~$490 buys ~1,225 YES; debt is $400; 5% maintenance.
    #[test]
    fn worked_example() {
        let usdc = 1_000_000u64;
        let tokens = 1_225 * usdc;
        let debt = 400 * usdc;
        let liq = liquidation_side_price(tokens, debt, 500);
        assert!((liq as i64 - 343_716).abs() < 10, "liq = {liq}"); // ≈ 34.4%
        assert!(!is_liquidatable(token_value(tokens, 400_000), debt, 500));
        assert!(!is_liquidatable(token_value(tokens, 344_000), debt, 500));
        assert!(is_liquidatable(token_value(tokens, 343_000), debt, 500));
        // Short side prices: NO = 1 − P.
        assert_eq!(side_price(SIDE_SHORT, 400_000), 600_000);
        assert_eq!(side_price(SIDE_LONG, 400_000), 400_000);
    }

    #[test]
    fn proceeds_split() {
        assert_eq!(
            split_proceeds(500, 400, 1_000),
            Split { repay: 400, bad_debt: 0, bonus: 10, to_owner: 90 }
        );
        assert_eq!(
            split_proceeds(300, 400, 1_000),
            Split { repay: 300, bad_debt: 100, bonus: 0, to_owner: 0 }
        );
        assert_eq!(liquidation_min_out(1_000_000, 1_500), 830_000);
    }

    #[test]
    fn partial_fill_repays_without_writing_off_debt() {
        // Sell 40 of 100 tokens for 300 against 400 of debt.
        assert_eq!(
            partial_liquidation(100, 400, 500, 100, 40, 300, 1_000),
            PartialFill {
                repay: 300,
                bonus: 0,
                to_owner: 0,
                tokens_left: 60,
                debt_left: 100,
                notional_released: 200,
                collateral_released: 40,
            }
        );
        // A partial that clears the debt pays the bonus out of the surplus only.
        assert_eq!(
            partial_liquidation(100, 400, 500, 100, 90, 500, 1_000),
            PartialFill {
                repay: 400,
                bonus: 10,
                to_owner: 90,
                tokens_left: 10,
                debt_left: 0,
                notional_released: 450,
                collateral_released: 90,
            }
        );
        // Rounding never releases more than the position held.
        let f = partial_liquidation(3, 10, 7, 2, 1, 0, 1_000);
        assert_eq!((f.notional_released, f.collateral_released, f.debt_left), (2, 0, 10));
    }

    #[test]
    fn partial_size_rules() {
        // 1000 tokens at 0.5: half is the most one partial may sell.
        assert!(partial_size_ok(1_000_000_000, 500_000_000, 500_000, 1_000_000));
        assert!(!partial_size_ok(1_000_000_000, 500_000_001, 500_000, 1_000_000));
        assert!(!partial_size_ok(1_000_000_000, 0, 500_000, 1_000_000));
        // What is left must be worth at least the minimum (1 USDC here).
        assert!(partial_size_ok(4_000_000, 2_000_000, 500_000, 1_000_000));
        assert!(partial_size_ok(3_000_000, 1_000_000, 500_000, 1_000_000)); // leaves exactly 1 USDC
        assert!(!partial_size_ok(3_000_000, 1_500_000, 500_000, 1_000_000)); // leaves 0.75 USDC
    }
}
