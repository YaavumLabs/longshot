//! Longshot against the real pm-AMM program (dumped from devnet) in LiteSVM.
//!
//! Needs `target/deploy/longshot.so` (`anchor build` or `cargo build-sbf`).
//! Run: `cargo test -p longshot-litesvm -- --nocapture --test-threads=1`
//! Tests print the compute units of the Longshot instructions they send.

mod harness;

use harness::*;
use longshot::pm_amm::types::{Side as PmSide, SwapDirection};
use longshot::state::Side;

/// Leverage in basis points (10_000 = 1x).
const X2: u16 = 20_000;
const X3: u16 = 30_000;
const X5: u16 = 50_000;
/// TWAP cranks: 15 updates, 60 s apart, pull the EMA most of the way to spot.
const CRANKS: usize = 15;
const CRANK_SECS: i64 = 60;

/// Pushes YES down by buying NO with `usdc` from a fresh whale wallet.
fn dump_yes(env: &mut Env, usdc: u64) {
    let whale = env.whale(usdc);
    env.pm_swap(&whale, SwapDirection::UsdcToNo, usdc).expect("whale swap");
}

#[test]
fn initialize_requires_upgrade_authority() {
    let mut env = Env::new();
    let stranger = env.funded_keypair();
    assert_err(env.initialize_with(&stranger), "Unauthorized");
    env.initialize_with_admin().expect("upgrade authority can initialize");
}

#[test]
fn long_and_short_open_twap_close() {
    let mut env = Env::ready();
    let trader = env.trader_with_usdc(1_000 * USDC);

    for (id, side) in [(1u64, Side::Long), (2u64, Side::Short)] {
        let before = env.usdc_balance(&trader.pubkey());
        let cu_open = env.open(&trader, id, side, 10 * USDC, X3).expect("open");
        assert!(env.position(&trader.pubkey(), id).tokens > 0, "position holds outcome tokens");

        env.advance(20);
        let cu_twap = env.update_twap().expect("update_twap");
        let cu_close = env.close(&trader, id, 0).expect("close");
        let after = env.usdc_balance(&trader.pubkey());

        println!("{side:?} 3x: open {cu_open} CU, update_twap {cu_twap} CU, close {cu_close} CU, {before} -> {after} uUSDC");
        assert!(cu_open <= CU_BUDGET && cu_close <= CU_BUDGET, "over the {CU_BUDGET} CU budget");
        assert!(after < before, "a round trip pays the swap fee both ways");
        assert!(after > before - 10 * USDC, "a quick round trip keeps most of the collateral");
        assert!(env.account_missing(&env.position_address(&trader.pubkey(), id)), "position account closed");
    }
    let pool = env.pool_state();
    assert_eq!(pool.total_borrowed, 0, "every loan repaid");
    assert_eq!(env.perp().open_positions, 0);
}

#[test]
fn market_creator_can_open_close_and_liquidate() {
    // The admin created the pm-AMM market, so its USDC account is also
    // `creator_usdc` in PmTrade. These trades pass it twice in one transaction.
    let mut env = Env::ready();
    let admin = env.admin.insecure_clone();
    env.fund_usdc(&admin.pubkey(), 100 * USDC);
    env.open(&admin, 7, Side::Long, 10 * USDC, X2).expect("creator opens");
    env.advance(20);
    env.close(&admin, 7, 0).expect("creator closes");

    let trader = env.trader_with_usdc(100 * USDC);
    env.open(&trader, 1, Side::Long, 10 * USDC, X5).expect("trader opens 5x long");
    dump_yes(&mut env, 2_500 * USDC);
    let twap = env.crank_twap(CRANKS, CRANK_SECS);
    let cu = env.liquidate(&admin, &trader.pubkey(), 1).expect("creator liquidates");
    println!("liquidate at twap {twap}: {cu} CU");
    assert!(cu <= CU_BUDGET);
    // The creator fee lands in the liquidator's own account here, so check the
    // position is gone and the loan is off the books rather than the balance.
    assert!(env.account_missing(&env.position_address(&trader.pubkey(), 1)));
    assert_eq!(env.pool_state().total_borrowed, 0);
    assert_eq!(env.perp().open_positions, 0);
}

#[test]
fn healthy_position_cannot_be_liquidated() {
    let mut env = Env::ready();
    let trader = env.trader_with_usdc(100 * USDC);
    let keeper = env.trader_with_usdc(USDC);
    env.open(&trader, 1, Side::Long, 10 * USDC, X5).expect("open");
    env.advance(20);
    env.update_twap().expect("update_twap");
    assert_err(env.liquidate(&keeper, &trader.pubkey(), 1), "NotLiquidatable");
    let half = env.position(&trader.pubkey(), 1).tokens / 2;
    assert_err(env.liquidate_partial(&keeper, &trader.pubkey(), 1, half), "NotLiquidatable");
}

#[test]
fn close_below_debt_needs_a_fill_near_the_twap() {
    let mut env = Env::ready();
    let trader = env.trader_with_usdc(100 * USDC);
    env.open(&trader, 1, Side::Long, 10 * USDC, X5).expect("open 5x long");
    let debt = env.position(&trader.pubkey(), 1).debt;

    // Spot crashes, the TWAP has not moved: the fill is far below the TWAP value.
    dump_yes(&mut env, 2_500 * USDC);
    assert_err(env.close(&trader, 1, 0), "ShortfallSlippage");

    // Once the TWAP catches up with spot, the same close is allowed and the
    // pool books the shortfall as bad debt.
    env.crank_twap(CRANKS, CRANK_SECS);
    env.close(&trader, 1, 0).expect("close within the liquidation bound");
    let pool = env.pool_state();
    println!("debt {debt}, bad debt booked {}", pool.bad_debt);
    assert!(pool.bad_debt > 0 && pool.bad_debt < debt);
    assert_eq!(pool.total_borrowed, 0);
}

#[test]
fn liquidate_works_when_owner_is_not_system_owned() {
    let mut env = Env::ready();
    let trader = env.trader_with_usdc(100 * USDC);
    let keeper = env.trader_with_usdc(USDC);
    env.open(&trader, 1, Side::Long, 10 * USDC, X5).expect("open");
    env.make_non_system_owned(&trader.pubkey());

    dump_yes(&mut env, 2_500 * USDC);
    env.crank_twap(CRANKS, CRANK_SECS);
    let position = env.position_address(&trader.pubkey(), 1);
    let rent = env.lamports(&position);
    let owner_before = env.lamports(&trader.pubkey());
    env.liquidate(&keeper, &trader.pubkey(), 1).expect("liquidate");
    assert!(env.account_missing(&position));
    assert_eq!(env.lamports(&trader.pubkey()), owner_before + rent, "position rent goes back to the owner");
}

#[test]
fn settled_payouts_are_reserved_until_positions_settle() {
    let mut env = Env::ready();
    let first = env.mkt;
    // A second, longer market that stays open after the first one resolves.
    let second = env.add_market(2, 2 * MARKET_SECS);
    env.use_market(second);
    env.list_market().expect("list second market");

    env.use_market(first);
    let trader = env.trader_with_usdc(100 * USDC);
    env.open(&trader, 1, Side::Long, 10 * USDC, X2).expect("open long on the first market");
    env.resolve(PmSide::Yes).expect("resolve YES");
    let cu = env.settle_market().expect("settle_market");
    println!("settle_market: {cu} CU");

    let reserved = env.pool_state().reserved;
    let vault = env.token_balance(&env.pool_vault());
    assert!(reserved > 0, "the winning payout is reserved");
    assert_err(env.withdraw_pool(vault), "InsufficientPoolLiquidity");
    env.withdraw_pool(vault - reserved).expect("free liquidity can leave");

    // Only reserved money is left, so a new loan on the other market is refused.
    env.use_market(second);
    env.crank_twap(1, CRANK_SECS);
    let other = env.trader_with_usdc(100 * USDC);
    assert_err(env.open(&other, 1, Side::Long, 10 * USDC, X2), "InsufficientPoolLiquidity");

    // The winner settles even from a non-system-owned address.
    env.use_market(first);
    env.make_non_system_owned(&trader.pubkey());
    let pos = env.position(&trader.pubkey(), 1);
    let before = env.usdc_balance(&trader.pubkey());
    env.settle_position(&trader.pubkey(), 1).expect("settle_position");
    let paid = env.usdc_balance(&trader.pubkey()) - before;
    assert_eq!(paid, pos.tokens - pos.debt, "winner gets 1 USDC per token minus the loan");
    assert_eq!(env.pool_state().total_borrowed, 0, "loan repaid from the redeemed payout");
    assert_eq!(env.pool_state().reserved, 0, "reservation released");
}

#[test]
fn partial_liquidation_when_the_full_sale_cannot_fill() {
    let mut env = Env::ready();
    let trader = env.trader_with_usdc(60 * USDC);
    let keeper = env.trader_with_usdc(USDC);
    env.open(&trader, 1, Side::Long, 60 * USDC, X5).expect("open 5x long");
    dump_yes(&mut env, 1_500 * USDC);
    env.crank_twap(40, CRANK_SECS);

    // Selling the whole position moves this pm-AMM pool about 2.3% on top of
    // the 2% fee. With a 2% slippage bound the full sale cannot fill.
    let defaults = env.config_state().params;
    let mut tight = defaults;
    tight.liq_max_slippage_bps = 200;
    env.update_config(tight).expect("tighten slippage");
    assert_err(env.liquidate(&keeper, &trader.pubkey(), 1), "SlippageExceeded");

    let pos = env.position(&trader.pubkey(), 1);
    assert_err(env.liquidate_partial(&keeper, &trader.pubkey(), 1, 0), "InvalidPartialSize");
    assert_err(env.liquidate_partial(&keeper, &trader.pubkey(), 1, pos.tokens), "InvalidPartialSize");
    assert_err(env.liquidate_partial(&keeper, &trader.pubkey(), 1, pos.tokens / 2 + 1), "InvalidPartialSize");

    // A quarter of it fills inside the bound.
    let sold = pos.tokens / 4;
    let market_before = env.perp();
    let borrowed_before = env.pool_state().total_borrowed;
    let owner_before = env.usdc_balance(&trader.pubkey());
    let cu = env.liquidate_partial(&keeper, &trader.pubkey(), 1, sold).expect("partial liquidation");
    println!("liquidate_partial 1/4: {cu} CU");
    assert!(cu <= CU_BUDGET);

    let after = env.position(&trader.pubkey(), 1);
    let repaid = pos.debt - after.debt;
    assert_eq!(after.tokens, pos.tokens - sold, "only the sold tokens leave the position");
    assert!(repaid > 0 && after.debt > 0, "proceeds repay part of the debt");
    assert_eq!(env.pool_state().total_borrowed, borrowed_before - repaid, "the pool books the repayment");
    assert_eq!(env.pool_state().bad_debt, 0, "nothing is written off while tokens remain");
    assert_eq!(env.usdc_balance(&trader.pubkey()), owner_before, "no surplus to pay out yet");
    let market = env.perp();
    assert_eq!(market.long_tokens, market_before.long_tokens - sold);
    assert_eq!(market.open_positions, 1, "the position stays open");
    assert!(after.notional < pos.notional && after.collateral < pos.collateral);

    // With the default bound restored, the rest is liquidated in full.
    env.update_config(defaults).expect("restore slippage");
    env.liquidate(&keeper, &trader.pubkey(), 1).expect("liquidate the rest");
    assert!(env.account_missing(&env.position_address(&trader.pubkey(), 1)));
    assert_eq!(env.pool_state().total_borrowed, 0);
    assert_eq!(env.perp().open_positions, 0);
    assert_eq!(env.perp().long_tokens, 0);
}
