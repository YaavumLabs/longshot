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

// ------------------------------------------- loans and the resolution jump
//
// At resolution a pm-AMM token jumps to 0 or 1. A position that still has a
// loan then either wins (tokens pay 1 each, the loan is repaid) or loses (the
// tokens pay 0 and the pool writes the loan off). So no loan may be left when
// a market resolves: the last taper band sets maintenance to 99.99%, which
// makes every position with a loan liquidatable there.

/// Moves the clock to `left_bps` of the market's life before its end and
/// refreshes the TWAP.
fn go_to_time_left(env: &mut Env, left_bps: i64) {
    let target = env.mkt.end_ts - MARKET_SECS * left_bps / 10_000;
    env.advance(target - env.now);
    env.update_twap().expect("update_twap");
}

/// One wallet opens a long and a short of the same size at the same leverage.
/// Returns the wallet and its USDC balance before the two opens.
fn open_pair(env: &mut Env, leverage_bps: u16) -> (solana_keypair::Keypair, u64) {
    let trader = env.trader_with_usdc(100 * USDC);
    let before = env.usdc_balance(&trader.pubkey());
    env.open(&trader, 1, Side::Long, 10 * USDC, leverage_bps).expect("open long");
    env.open(&trader, 2, Side::Short, 10 * USDC, leverage_bps).expect("open short");
    (trader, before)
}

/// Resolves YES, settles the market and both positions. Returns the pair's
/// profit (negative = loss) in raw USDC.
fn settle_pair(env: &mut Env, trader: &solana_keypair::Keypair, before: u64) -> i64 {
    env.resolve(PmSide::Yes).expect("resolve YES");
    env.settle_market().expect("settle_market");
    for id in [1, 2] {
        env.settle_position(&trader.pubkey(), id).expect("settle_position");
    }
    env.usdc_balance(&trader.pubkey()) as i64 - before as i64
}

/// What the keeper does in the last band: sell only what repays the loan, at
/// most half of the position per call. Returns the number of partial sales.
fn repay_loan(env: &mut Env, keeper: &solana_keypair::Keypair, owner: &anchor_lang::prelude::Pubkey, id: u64) -> usize {
    let mut calls = 0;
    loop {
        let pos = env.position(owner, id);
        if pos.debt == 0 {
            return calls;
        }
        let twap = env.perp().twap;
        let price = if pos.side == longshot::constants::SIDE_LONG { twap } else { longshot::constants::PRICE_SCALE - twap };
        // Tokens whose sale covers the loan after the 2% pm-AMM fee, plus 5% for price impact.
        let want = (pos.debt as u128 * longshot::constants::PRICE_SCALE as u128 * 105 / 98 / price as u128) as u64;
        env.liquidate_partial(keeper, owner, id, want.min(pos.tokens / 2)).expect("partial sale repays the loan");
        calls += 1;
        assert!(calls <= 4, "the loan is not repaid after 4 partial sales");
    }
}

/// Why the last band's maintenance is 99.99%. With the first devnet setting
/// (20%) a long and a short of the same size are never liquidated while the
/// price stays near 50%. At resolution the winner is paid in full and the
/// loser's loan is written off: a sure profit for the pair, paid by the pool.
#[test]
fn a_loan_held_to_resolution_is_paid_by_the_pool() {
    for (leverage_bps, label) in [(X2, "2x"), (X3, "3x")] {
        let mut env = Env::ready();
        let mut first = env.config_state().params;
        first.taper_maintenance_bps[3] = 2_000;
        env.update_config(first).expect("first devnet setting");

        let keeper = env.trader_with_usdc(USDC);
        let (trader, before) = open_pair(&mut env, leverage_bps);
        let owner = trader.pubkey();
        let loan = env.position(&owner, 2).debt;

        go_to_time_left(&mut env, 500);
        for id in [1, 2] {
            assert_err(env.liquidate(&keeper, &owner, id), "NotLiquidatable");
        }
        let profit = settle_pair(&mut env, &trader, before);
        let pool = env.pool_state();
        println!("{label} pair, 20% final maintenance: profit {profit} uUSDC on 20 USDC, pool bad debt {}", pool.bad_debt);
        assert!(profit > 0, "the pair profits whichever side wins");
        assert_eq!(pool.bad_debt, loan, "the pool loses the whole loan of the losing side");
    }
}

/// With the last band at 99.99% the keeper repays every loan from the
/// position's own tokens before the market resolves. What is left of each
/// position is the trader's, with no loan on it, and settles as usual. The
/// pair now loses the fees and the pool loses nothing.
#[test]
fn last_band_repays_every_loan_before_resolution() {
    for (leverage_bps, label) in [(X2, "2x"), (X3, "3x")] {
        let mut env = Env::ready();
        assert_eq!(env.config_state().params.taper_maintenance_bps[3], 9_999);
        let keeper = env.trader_with_usdc(USDC);
        let (trader, before) = open_pair(&mut env, leverage_bps);
        let owner = trader.pubkey();

        // 20% of the market's life left: still the third band, nothing to do.
        go_to_time_left(&mut env, 2_000);
        let half = env.position(&owner, 1).tokens / 2;
        assert_err(env.liquidate_partial(&keeper, &owner, 1, half), "NotLiquidatable");

        // 5% left: the last band. Both loans are repaid from the positions.
        go_to_time_left(&mut env, 500);
        let tokens_before = [env.position(&owner, 1).tokens, env.position(&owner, 2).tokens];
        let calls = [repay_loan(&mut env, &keeper, &owner, 1), repay_loan(&mut env, &keeper, &owner, 2)];
        for (i, id) in [1u64, 2].into_iter().enumerate() {
            let pos = env.position(&owner, id);
            println!("{label} {}: {} partial sales, kept {} of {} tokens", if id == 1 { "long" } else { "short" }, calls[i], pos.tokens, tokens_before[i]);
            assert_eq!(pos.debt, 0);
            assert!(pos.tokens > 0, "the rest of the position stays with the trader");
            assert_err(env.liquidate(&keeper, &owner, id), "NotLiquidatable");
        }
        assert_eq!(env.pool_state().total_borrowed, 0, "no loan is left when the market resolves");

        let kept_long = env.position(&owner, 1).tokens;
        let paid_before = env.usdc_balance(&owner);
        let profit = settle_pair(&mut env, &trader, before);
        assert_eq!(env.usdc_balance(&owner) - paid_before, kept_long, "the winning tokens that were kept pay 1 USDC each");
        println!("{label} pair, 99.99% final maintenance: profit {profit} uUSDC on 20 USDC, pool bad debt {}", env.pool_state().bad_debt);
        assert!(profit < 0, "the pair only pays fees");
        assert_eq!(env.pool_state().bad_debt, 0);
    }
}

/// The last band is permissionless like any liquidation: anyone may also sell
/// a whole position that still has a loan there and take the bonus.
#[test]
fn a_position_with_a_loan_can_be_liquidated_in_full_in_the_last_band() {
    let mut env = Env::ready();
    let trader = env.trader_with_usdc(100 * USDC);
    let keeper = env.trader_with_usdc(USDC);
    let owner = trader.pubkey();
    env.open(&trader, 1, Side::Long, 10 * USDC, X2).expect("open 2x long");
    go_to_time_left(&mut env, 2_000);
    assert_err(env.liquidate(&keeper, &owner, 1), "NotLiquidatable");

    go_to_time_left(&mut env, 500);
    let (owner_before, keeper_before) = (env.usdc_balance(&owner), env.usdc_balance(&keeper.pubkey()));
    env.liquidate(&keeper, &owner, 1).expect("liquidate in the last band");
    let (to_owner, bonus) = (env.usdc_balance(&owner) - owner_before, env.usdc_balance(&keeper.pubkey()) - keeper_before);
    println!("2x long sold in full in the last band: owner gets {to_owner} uUSDC of 10 USDC collateral, liquidator {bonus}");
    assert!(to_owner > 0 && bonus > 0 && bonus < to_owner);
    assert_eq!(env.pool_state().total_borrowed, 0);
    assert_eq!(env.pool_state().bad_debt, 0);
}
