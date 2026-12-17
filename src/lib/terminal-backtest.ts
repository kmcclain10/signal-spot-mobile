/** Pure Terminal backtester. No I/O. Long-only: fully invested or fully in cash. Results are hypothetical. */
import { ema, rsi, sma } from "./pulse-bots/indicators";
import type { TerminalBacktestRule } from "./terminal-commands";

/** Daily bars, oldest first. `t` is a calendar day or ISO time. */
export type BacktestBar = { t: string; o: number; h: number; l: number; c: number };
/** Percent of trade value charged on each side. */
export type BacktestCosts = { feePct: number; slippagePct: number };
/** Returns and rates are fractions (0.12 = 12%). Null means the figure cannot be measured, never zero. */
export type BacktestMetrics = { totalReturn: number; cagr: number | null; maxDrawdown: number; volatility: number | null; sharpe: number | null; trades: number; winRate: number | null; avgTrade: number | null; timeInMarket: number };
/** `exitTime` is null while the position is still open at the last bar; its return is then marked at the last close. */
export type BacktestTrade = { entryTime: string; entryPrice: number; exitTime: string | null; exitPrice: number | null; net: number };
export type BacktestPeriodKey = "inSample" | "outOfSample" | "full";
export type BacktestPeriod = { from: string; to: string; bars: number; strategy: BacktestMetrics; buyHold: BacktestMetrics };
/** Account value per bar over the full period, starting from 1 before costs. */
export type BacktestPoint = { time: string; strategy: number; buyHold: number; close: number };
export type BacktestResult = { periods: Record<BacktestPeriodKey, BacktestPeriod>; points: BacktestPoint[]; trades: BacktestTrade[]; splitTime: string; partial: boolean; warnings: string[] };

export const BACKTEST_DEFAULT_COSTS: BacktestCosts = { feePct: 0.05, slippagePct: 0.05 };
export const BACKTEST_MAX_COST_PCT = 2;
export const BACKTEST_IN_SAMPLE = 0.7;
export const BACKTEST_MIN_BARS = 30;
/** First bar whose close can produce a signal, so no trade happens before the indicators exist. */
export const BACKTEST_WARMUP: Record<TerminalBacktestRule, number> = { SMA50_200: 199, EMA9_20: 19, RSI30_70: 15, PRICE_SMA200: 199 };
export const BACKTEST_RULE_TEXT: Record<TerminalBacktestRule, string> = {
  SMA50_200: "Long while SMA50 is above SMA200",
  EMA9_20: "Long while EMA9 is above EMA20",
  RSI30_70: "Buy when RSI14 crosses up through 30, sell when it crosses down through 70",
  PRICE_SMA200: "Long while the close is above SMA200",
};

type Decide = (i: number, held: boolean) => boolean;

/** Whether to hold after bar i's close, from data up to and including bar i only. */
function decider(bars: BacktestBar[], rule: TerminalBacktestRule): Decide {
  const close = bars.map(bar => bar.c);
  switch (rule) {
    case "SMA50_200": { const fast = sma(close, 50), slow = sma(close, 200); return i => fast[i] > slow[i]; }
    case "EMA9_20": { const fast = ema(close, 9), slow = ema(close, 20); return i => fast[i] > slow[i]; }
    case "PRICE_SMA200": { const slow = sma(close, 200); return i => close[i] > slow[i]; }
    case "RSI30_70": { const r = rsi(close, 14); return (i, held) => held ? !(r[i] < 70 && r[i - 1] >= 70) : r[i] > 30 && r[i - 1] <= 30; }
  }
}

function metrics(equity: number[], from: string, to: string, trades: number[], heldBars: number, perYear: number): BacktestMetrics {
  const last = equity[equity.length - 1];
  const returns = equity.slice(1).map((value, i) => value / equity[i] - 1);
  const mean = returns.reduce((sum, value) => sum + value, 0) / (returns.length || 1);
  const deviation = returns.length > 1 ? Math.sqrt(returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1)) : null;
  let peak = equity[0], drawdown = 0;
  for (const value of equity) { peak = Math.max(peak, value); drawdown = Math.max(drawdown, 1 - value / peak); }
  const years = (Date.parse(to) - Date.parse(from)) / (365.25 * 86_400_000);
  return {
    totalReturn: last - 1,
    // Annualizing less than a year of results would overstate them.
    cagr: years >= 1 && last > 0 ? last ** (1 / years) - 1 : null,
    maxDrawdown: drawdown,
    volatility: deviation === null ? null : deviation * Math.sqrt(perYear),
    sharpe: deviation ? (mean / deviation) * Math.sqrt(perYear) : null,
    trades: trades.length,
    winRate: trades.length ? trades.filter(net => net > 0).length / trades.length : null,
    avgTrade: trades.length ? trades.reduce((sum, net) => sum + net, 0) / trades.length : null,
    timeInMarket: heldBars / equity.length,
  };
}

/** Runs bars[start..end] from cash. A signal on bar i's close fills at bar i+1's open; each fill pays the cost. */
function simulate(bars: BacktestBar[], decide: Decide, start: number, end: number, cost: number) {
  const equity = [1], trades: BacktestTrade[] = [];
  let cash = 1, shares = 0, want = false, held = 0, open: BacktestTrade | null = null;
  for (let i = start; i <= end; i++) {
    const bar = bars[i];
    if (i > start) {
      if (want && !open) {
        shares = (cash * (1 - cost)) / bar.o; cash = 0;
        open = { entryTime: bar.t, entryPrice: bar.o, exitTime: null, exitPrice: null, net: 0 };
        trades.push(open);
      } else if (!want && open) {
        cash = shares * bar.o * (1 - cost); shares = 0;
        open.exitTime = bar.t; open.exitPrice = bar.o; open.net = (bar.o / open.entryPrice) * (1 - cost) ** 2 - 1;
        open = null;
      }
      equity.push(cash + shares * bar.c);
    }
    if (open) held++;
    want = decide(i, !!open);
  }
  // A position still open is valued at the last close; no exit cost is charged because no exit happened.
  if (open) open.net = (bars[end].c / open.entryPrice) * (1 - cost) - 1;
  return { equity, trades, held };
}

/** One purchase at the first bar's close with the same entry cost, held to the last close. */
function hold(bars: BacktestBar[], start: number, end: number, cost: number) {
  const equity: number[] = [];
  for (let i = start; i <= end; i++) equity.push(((1 - cost) * bars[i].c) / bars[start].c);
  return equity;
}

/**
 * Backtests `rule` on daily bars. Bars before `startIndex` only warm up the indicators. The tested bars are split
 * chronologically, the first 70% in-sample and the rest out-of-sample; each period is run on its own from cash, so its
 * trades and costs are its own. Returns null when too few bars remain after warm-up.
 */
export function runBacktest(bars: BacktestBar[], rule: TerminalBacktestRule, costs: BacktestCosts = BACKTEST_DEFAULT_COSTS, startIndex = 0, perYear = 252): BacktestResult | null {
  const first = Math.max(startIndex, BACKTEST_WARMUP[rule]);
  const count = bars.length - first;
  if (count < BACKTEST_MIN_BARS) return null;
  const cost = (costs.feePct + costs.slippagePct) / 100;
  const split = first + Math.floor(count * BACKTEST_IN_SAMPLE), last = bars.length - 1;
  const decide = decider(bars, rule);
  const period = (start: number, end: number) => {
    const run = simulate(bars, decide, start, end, cost), base = hold(bars, start, end, cost);
    const from = bars[start].t, to = bars[end].t;
    return { run, base, period: { from, to, bars: end - start + 1,
      strategy: metrics(run.equity, from, to, run.trades.map(trade => trade.net), run.held, perYear),
      buyHold: metrics([1, ...base], from, to, [base[base.length - 1] - 1], base.length, perYear) } satisfies BacktestPeriod };
  };
  const inSample = period(first, split - 1).period, outOfSample = period(split, last).period, full = period(first, last);
  // The purchase happens at the first close, so buy & hold is always in the market.
  for (const item of [inSample, outOfSample, full.period]) item.buyHold.timeInMarket = 1;
  const warnings: string[] = [];
  if (outOfSample.strategy.trades < 5) warnings.push(`Only ${outOfSample.strategy.trades} out-of-sample trade${outOfSample.strategy.trades === 1 ? "" : "s"}: too few trades to trust.`);
  if (inSample.strategy.totalReturn > inSample.buyHold.totalReturn && outOfSample.strategy.totalReturn < outOfSample.buyHold.totalReturn) warnings.push("Beats buy & hold in-sample but loses to it out-of-sample: likely overfit.");
  return {
    periods: { inSample, outOfSample, full: full.period },
    points: full.run.equity.map((strategy, i) => ({ time: bars[first + i].t, strategy, buyHold: full.base[i], close: bars[first + i].c })),
    trades: full.run.trades, splitTime: bars[split].t, partial: first > startIndex, warnings,
  };
}
