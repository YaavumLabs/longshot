/**
 * Longshot trade-ticket and PnL math (pure; no chain calls).
 *
 * Units: token / USDC amounts are RAW 6-dp integers (1_000_000 = 1 mUSDC or
 * 1 YES/NO token). Prices and probabilities are floats in [0, 1].
 *
 *   notional = collateral × leverage
 *   debt     = collateral × (leverage − 1)                (lent by the LP pool)
 *   tokens   = quoteSwap(m, long ? usdcToYes : usdcToNo, notional).out   (2% fee included)
 *   s        = side price: YES price p for a long, (1 − p) for a short
 *   equity   = tokens × s − debt
 *   s_liq    = debt / (tokens × (1 − mm))   → long p_liq = s_liq, short p_liq = 1 − s_liq
 *
 * No loan is held to resolution. The last taper band sets maintenance to 99.99%, so there the
 * keeper sells part of every position that still has a loan to repay it (see `riskBand`). What
 * is left has no loan and pays 1 per token if its side wins.
 */
import type { BN } from "@anchor-lang/core";
import type { MarketAccount, SwapDirection } from "@pm-amm/sdk";
import { marketState, minOutput, quoteSwap } from "@/lib/pm-amm-kit/pm-amm-helpers";

/** Base margin estimate for previews before market configuration is available. */
export const MAINTENANCE_MARGIN = 0.05;
/** pm-AMM swap fee on the USDC leg, charged on entry AND on exit. */
export const PM_AMM_FEE_RATE = 0.02;
export const MIN_LEVERAGE = 2;
export const MAX_LEVERAGE = 5;
export const LEVERAGE_STEP = 0.5;
/** Default slippage tolerance for minTokensOut / minUsdcOut. */
export const DEFAULT_SLIPPAGE_BPS = 100;
/** On-chain price scale: 1_000_000 = 1.0 (YES price / entry price / TWAP). */
export const PRICE_SCALE = 1_000_000;
export const USDC_SCALE = 1_000_000;

export type Side = "long" | "short";

export const buyDirection = (side: Side): SwapDirection => (side === "long" ? "usdcToYes" : "usdcToNo");
export const sellDirection = (side: Side): SwapDirection => (side === "long" ? "yesToUsdc" : "noToUsdc");

/** Price of the token the side holds: YES for long, NO for short. */
export const sidePrice = (yesPrice: number, side: Side) => (side === "long" ? yesPrice : 1 - yesPrice);
/** Convert a side price back to a YES probability. */
export const sidePriceToProb = (s: number, side: Side) => (side === "long" ? s : 1 - s);

/** 5x → 50_000 (u16 basis points used by `openPosition`). */
export const leverageToBps = (leverage: number) => Math.round(leverage * 10_000);
export const bpsToLeverage = (bps: number) => bps / 10_000;

export function clampLeverage(lev: number): number {
  if (!Number.isFinite(lev)) return MIN_LEVERAGE;
  return Math.min(MAX_LEVERAGE, Math.max(MIN_LEVERAGE, lev));
}

/** Side price at which the position hits maintenance: debt / (tokens × (1 − mm)). */
export function liquidationSidePrice(debt: number, tokens: number, mm = MAINTENANCE_MARGIN): number {
  if (tokens <= 0) return Number.POSITIVE_INFINITY;
  return debt / (tokens * (1 - mm));
}

/** Liquidation level expressed as a YES probability. */
export function liquidationProb(debt: number, tokens: number, side: Side, mm = MAINTENANCE_MARGIN): number {
  return sidePriceToProb(liquidationSidePrice(debt, tokens, mm), side);
}

export interface OneXQuote {
  /** YES/NO tokens bought with `collateral` straight on pm-AMM. */
  tokens: number;
  /** Average side price paid, fee included. */
  entryPrice: number;
  /** Profit if the side wins at expiry (each token redeems for 1 mUSDC). */
  profitIfWin: number;
}

export interface TicketQuote {
  side: Side;
  leverage: number;
  leverageBps: number;
  /** Raw 6-dp amounts. */
  collateral: number;
  notional: number;
  debt: number;
  tokens: number;
  minTokensOut: number;
  /** Current YES price and side price (0..1). */
  yesPrice: number;
  sideSpot: number;
  /** Average side price paid = notional / tokens (fee + price impact included). */
  entryPrice: number;
  /** Entry expressed as a YES probability. */
  entryProb: number;
  /** entryPrice / sideSpot − 1 (fee + impact vs spot). */
  costVsSpot: number;
  /** 2% pm-AMM fee on the entry swap (raw). */
  entryFee: number;
  /** Estimated 2% pm-AMM fee on the exit swap at today's price (raw). */
  exitFeeEstimate: number;
  totalFeesEstimate: number;
  /** Equity marked at spot right after opening: tokens × s − debt (raw). */
  equityAtSpot: number;
  /** Liquidation side price and the same level as a YES probability. */
  liqSidePrice: number;
  liqProb: number;
  /** How far the YES probability can move against you before liquidation (prob points). */
  liqDistance: number;
  /** Already at/below maintenance at entry: the program would reject or liquidate it. */
  instantlyLiquidatable: boolean;
  /** The most you can lose (raw) = collateral. */
  maxLoss: number;
  /**
   * If the side wins, at most this: the tokens left after the loan is repaid redeem at 1. The
   * loan is repaid by selling tokens before expiry, and the fewest are sold when they trade near
   * 1 by then (the loan plus the 2% swap fee). At a lower price more are sold and less is left.
   */
  payoutIfWin: number;
  profitIfWin: number;
  oneX: OneXQuote;
}

export interface TicketInput {
  market: MarketAccount;
  side: Side;
  /** Raw 6-dp collateral. */
  collateral: number;
  leverage: number;
  /** Unix seconds. Pass it explicitly from client state (no Date.now during render). */
  now: number;
  slippageBps?: number;
  mm?: number;
}

/**
 * Full trade-ticket quote. Throws if the market is expired or resolved
 * (pm-AMM accepts no swaps then).
 */
export function quoteTicket(input: TicketInput): TicketQuote {
  const { market, side, now } = input;
  const leverage = clampLeverage(input.leverage);
  const mm = input.mm ?? MAINTENANCE_MARGIN;
  const collateral = Math.max(0, Math.floor(input.collateral));
  const notional = Math.floor(collateral * leverage);
  const debt = notional - collateral;

  const state = marketState(market, now);
  const yesPrice = state.price;
  const sideSpot = sidePrice(yesPrice, side);

  const q = quoteSwap(market, buyDirection(side), notional, now);
  const tokens = q.out;
  const entryPrice = tokens > 0 ? notional / tokens : 0;
  const entryFee = q.fee;
  const exitFeeEstimate = Math.floor(tokens * sideSpot * PM_AMM_FEE_RATE);

  const liqSidePrice = liquidationSidePrice(debt, tokens, mm);
  const liqProb = sidePriceToProb(liqSidePrice, side);
  const liqDistance = side === "long" ? yesPrice - liqProb : liqProb - yesPrice;

  const one = quoteSwap(market, buyDirection(side), collateral, now);
  // Fewest tokens the loan repayment can take: sold near 1, less the swap fee.
  const loanTokens = Math.ceil(debt / (1 - PM_AMM_FEE_RATE));

  return {
    side,
    leverage,
    leverageBps: leverageToBps(leverage),
    collateral,
    notional,
    debt,
    tokens,
    minTokensOut: minOutput(q, input.slippageBps ?? DEFAULT_SLIPPAGE_BPS),
    yesPrice,
    sideSpot,
    entryPrice,
    entryProb: sidePriceToProb(entryPrice, side),
    costVsSpot: sideSpot > 0 && entryPrice > 0 ? entryPrice / sideSpot - 1 : 0,
    entryFee,
    exitFeeEstimate,
    totalFeesEstimate: entryFee + exitFeeEstimate,
    equityAtSpot: Math.floor(tokens * sideSpot) - debt,
    liqSidePrice,
    liqProb,
    liqDistance,
    instantlyLiquidatable: !(liqSidePrice < sideSpot),
    maxLoss: collateral,
    payoutIfWin: tokens - loanTokens,
    profitIfWin: tokens - loanTokens - collateral,
    oneX: {
      tokens: one.out,
      entryPrice: one.out > 0 ? collateral / one.out : 0,
      profitIfWin: one.out - collateral,
    },
  };
}

// ---- positions ------------------------------------------------------------

export interface PositionLike {
  side: Side;
  /** Raw 6-dp amounts. */
  collateral: number;
  debt: number;
  tokens: number;
  /** Side price at entry (0..1). */
  entryPrice: number;
}

export interface RiskConfig {
  taperTimeLeftBps: number[];
  taperMaintenanceBps: number[];
  taperMaxLeverageBps: number[];
  maxStalenessSecs: number;
  /** update_twap is rejected if called sooner than this after the last sample. */
  twapMinIntervalSecs: number;
  minCollateral: BN;
  oiCapBps: number;
  positionCapBps: number;
}

/**
 * Size limits `open_position` enforces, from the pm-AMM pool depth V(P) = L_eff · φ(z).
 * All amounts are raw 6-dp mUSDC.
 */
export interface SizeLimits {
  /** The pm-AMM pool value V(P) now. The caps below are shares of it. */
  depth: number;
  /** Open interest one side may hold. */
  sideCap: number;
  /** Largest single position (notional). */
  positionCap: number;
  /**
   * Largest notional the ticket offers for a new position on this side: what the caps allow, less
   * SIZE_MARGIN, because depth shrinks every second and this clock can run behind the chain's.
   */
  maxNotional: number;
}

/** Share of the on-chain limit the ticket offers. */
export const SIZE_MARGIN = 0.97;

export function sizeLimits(
  state: { x: number; y: number; lEff: number },
  params: Pick<RiskConfig, "oiCapBps" | "positionCapBps">,
  /** Notional already open on the side being opened. */
  sideOi: number,
): SizeLimits {
  const z = state.lEff > 0 ? (state.y - state.x) / state.lEff : 0;
  const depth = Math.floor((state.lEff * Math.exp((-z * z) / 2)) / Math.sqrt(2 * Math.PI));
  const sideCap = Math.floor((depth * params.oiCapBps) / 10_000);
  const positionCap = Math.floor((sideCap * params.positionCapBps) / 10_000);
  const maxNotional = Math.max(0, Math.floor(Math.min(sideCap - sideOi, positionCap) * SIZE_MARGIN));
  return { depth, sideCap, positionCap, maxNotional };
}

/** Largest collateral (raw) at `leverage`: the position must fit `maxNotional` and the pool must cover the loan. */
export function maxCollateralAt(maxNotional: number, leverage: number, poolLiquidity: number): number {
  if (leverage <= 1) return 0;
  return Math.max(0, Math.floor(Math.min(maxNotional / leverage, poolLiquidity / (leverage - 1))));
}

/**
 * Highest leverage, on the slider's steps, at which the minimum collateral still fits `maxNotional`.
 * Below MIN_LEVERAGE means the market has no room for a new position.
 */
export function maxLeverageForSize(maxNotional: number, minCollateral: number): number {
  if (minCollateral <= 0) return MAX_LEVERAGE;
  const steps = Math.floor(maxNotional / minCollateral / LEVERAGE_STEP + 1e-9);
  return Math.min(MAX_LEVERAGE, steps * LEVERAGE_STEP);
}

/** A band with maintenance at or above this asks every loan back: any position with a loan is liquidatable in it. */
export const LOAN_REPAY_MM = 0.99;

export function riskBand(config: RiskConfig, market: { startTs: number; endTs: number }, now: number) {
  const life = Math.max(1, market.endTs - market.startTs);
  const left = Math.max(0, market.endTs - now);
  const leftBps = Math.floor(10_000 * left / life);
  const band = config.taperTimeLeftBps.findIndex(threshold => leftBps > threshold);
  const index = band < 0 ? config.taperTimeLeftBps.length : band;
  // The first band that asks every loan back, and the time it starts (unix seconds).
  const repayBand = config.taperMaintenanceBps.findIndex(bps => bps / 10_000 >= LOAN_REPAY_MM);
  const repayFrom =
    repayBand < 0 ? null : repayBand === 0 ? market.startTs : market.endTs - Math.floor((life * config.taperTimeLeftBps[repayBand - 1]) / 10_000);
  return {
    mm: config.taperMaintenanceBps[index] / 10_000,
    maxLeverage: config.taperMaxLeverageBps[index] / 10_000,
    /** When the keeper starts repaying loans from the positions; null if the config has no such band. */
    repayFrom,
    repaying: repayFrom !== null && now >= repayFrom,
  };
}

export interface TaperStep {
  /** Unix seconds. */
  from: number;
  to: number;
  /** Highest leverage a new position may take in this part; 0 = close-only. */
  maxLeverage: number;
  /** Every loan is asked back here (see LOAN_REPAY_MM). */
  repay: boolean;
}

/** The parts of a market's life, first to last, with the leverage each one allows. */
export function taperSchedule(config: RiskConfig, market: { startTs: number; endTs: number }): TaperStep[] {
  const life = Math.max(1, market.endTs - market.startTs);
  const cuts = [market.startTs, ...config.taperTimeLeftBps.map((bps) => market.endTs - Math.floor((life * bps) / 10_000)), market.endTs];
  return config.taperMaxLeverageBps.map((lev, i) => ({
    from: cuts[i],
    to: cuts[i + 1],
    maxLeverage: lev / 10_000,
    repay: config.taperMaintenanceBps[i] / 10_000 >= LOAN_REPAY_MM,
  }));
}

/** The YES odds after a move of `points` in the position's favour, kept inside 3%..97%. */
export function favourableOdds(yesPrice: number, side: Side, points = 0.1): number {
  return side === "long" ? Math.max(yesPrice, Math.min(0.97, yesPrice + points)) : Math.min(yesPrice, Math.max(0.03, yesPrice - points));
}

export interface MovePnl {
  /** Profit of the leveraged position (raw); the whole collateral is lost once it is liquidated. */
  leveraged: number;
  /** Profit of the same collateral spent on the token at 1x (raw). */
  oneX: number;
  liquidated: boolean;
}

/**
 * Estimated profit if the position is sold when the YES odds stand at `yesProb`: the tokens at
 * that price, less the 2% swap fee, the loan and the collateral. The price impact of the sale is
 * not included, so this is an estimate.
 */
export function pnlAtOdds(q: TicketQuote, yesProb: number): MovePnl {
  const s = sidePrice(Math.min(1, Math.max(0, yesProb)), q.side);
  const liquidated = q.debt > 0 && s <= q.liqSidePrice;
  const sale = (tokens: number) => Math.floor(tokens * s * (1 - PM_AMM_FEE_RATE));
  return {
    leveraged: liquidated ? -q.collateral : sale(q.tokens) - q.debt - q.collateral,
    oneX: sale(q.oneX.tokens) - q.collateral,
    liquidated,
  };
}

export interface PositionMark {
  yesPrice: number;
  sideSpot: number;
  /** tokens × s (raw). */
  markValue: number;
  /** USDC from selling all tokens now (2% fee + impact), or null if the market cannot trade. */
  closeOut: number | null;
  /** tokens × s − debt. */
  equityMark: number;
  /** closeOut − debt (what you would actually receive). */
  equityClose: number | null;
  /** PnL vs collateral, using closeOut when available, else the mark. */
  pnl: number;
  pnlPct: number;
  liqSidePrice: number;
  liqProb: number;
  /** equity < mm × value at the current mark. */
  liquidatable: boolean;
  /** The pm-AMM market resolved; null while open. */
  won: boolean | null;
}

export function markPosition(
  market: MarketAccount,
  pos: PositionLike,
  now: number,
  mm = MAINTENANCE_MARGIN,
  twap?: number,
): PositionMark {
  const state = marketState(market, now);
  const yesPrice = state.price;
  const sideSpot = sidePrice(yesPrice, pos.side);
  const riskPrice = state.resolved ? sideSpot : sidePrice(twap ?? yesPrice, pos.side);
  const markValue = Math.floor(pos.tokens * riskPrice);
  let closeOut: number | null = null;
  if (!state.resolved && !state.expired && pos.tokens > 0) {
    try {
      closeOut = quoteSwap(market, sellDirection(pos.side), pos.tokens, now).out;
    } catch {
      closeOut = null;
    }
  }
  const equityMark = markValue - pos.debt;
  const equityClose = closeOut === null ? null : closeOut - pos.debt;
  const pnl = Math.max(0, equityClose ?? equityMark) - pos.collateral;
  const liqSidePrice = liquidationSidePrice(pos.debt, pos.tokens, mm);
  const won = state.winner === null ? null : (state.winner === "yes") === (pos.side === "long");
  return {
    yesPrice,
    sideSpot,
    markValue,
    closeOut,
    equityMark,
    equityClose,
    pnl,
    pnlPct: pos.collateral > 0 ? pnl / pos.collateral : 0,
    liqSidePrice,
    liqProb: sidePriceToProb(liqSidePrice, pos.side),
    liquidatable: !state.resolved && !state.expired && equityMark < mm * markValue,
    won,
  };
}

/** `minUsdcOut` for closing: the exit-swap quote minus slippage. */
export function minUsdcOutForClose(
  market: MarketAccount,
  pos: Pick<PositionLike, "side" | "tokens">,
  now: number,
  slippageBps = DEFAULT_SLIPPAGE_BPS,
): number {
  const q = quoteSwap(market, sellDirection(pos.side), pos.tokens, now);
  return minOutput(q, slippageBps);
}

// ---- Shield sizing --------------------------------------------------------

/**
 * Smallest collateral (raw, rounded up to 0.01) whose `profitIfWin` reaches
 * `targetProfit` (raw) at `leverage`. Profit grows with size until price
 * impact eats it, so: double until the target is reached (or profit starts
 * falling = unreachable), then bisect. Null when unreachable on this market.
 */
export function collateralForTargetProfit(
  market: MarketAccount,
  side: Side,
  leverage: number,
  targetProfit: number,
  now: number,
  maxCollateral = 100_000 * USDC_SCALE,
): number | null {
  if (!(targetProfit > 0)) return null;
  const profit = (c: number) => {
    try {
      return quoteTicket({ market, side, collateral: c, leverage, now }).profitIfWin;
    } catch {
      return Number.NEGATIVE_INFINITY;
    }
  };
  let lo = 0;
  let hi = USDC_SCALE;
  let prev = Number.NEGATIVE_INFINITY;
  for (;;) {
    if (hi > maxCollateral) return null;
    const p = profit(hi);
    if (p >= targetProfit) break;
    if (p <= prev) return null; // past the peak: this market is too thin for that payout
    prev = p;
    lo = hi;
    hi *= 2;
  }
  for (let i = 0; i < 40 && hi - lo > USDC_SCALE / 100; i++) {
    const mid = Math.floor((lo + hi) / 2);
    if (profit(mid) >= targetProfit) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi / 10_000) * 10_000;
}
