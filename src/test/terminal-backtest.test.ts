import { describe, expect, it } from "vitest";
import { ema, rsi } from "@/lib/pulse-bots/indicators";
import { BACKTEST_WARMUP, runBacktest, type BacktestBar } from "@/lib/terminal-backtest";

const day = (i: number) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
/** Opens sit 0.5 above the prior close so a fill at the open is distinguishable from one at a close. */
const bars = (closes: number[]): BacktestBar[] => closes.map((c, i) => ({ t: day(i), o: (closes[i - 1] ?? c) + 0.5, h: c + 2, l: c - 2, c }));
const FREE = { feePct: 0, slippagePct: 0 };
const COSTS = { feePct: 0.05, slippagePct: 0.05 };

// Falls for 30 days, jumps and holds, then collapses: one EMA9/EMA20 round trip.
const roundTrip = [...Array.from({ length: 30 }, (_, i) => 100 - i * 0.5), ...Array.from({ length: 12 }, () => 120), ...Array.from({ length: 30 }, () => 60)];

describe("Terminal backtester", () => {
  it("fills at the next bar's open, never on the signal bar", () => {
    const data = bars(roundTrip), fast = ema(roundTrip, 9), slow = ema(roundTrip, 20);
    const up = roundTrip.findIndex((_, i) => i >= BACKTEST_WARMUP.EMA9_20 && fast[i] > slow[i]);
    const down = roundTrip.findIndex((_, i) => i > up && fast[i] <= slow[i]);
    expect(up).toBe(30);
    const result = runBacktest(data, "EMA9_20", FREE)!;
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]).toMatchObject({ entryTime: day(up + 1), entryPrice: data[up + 1].o, exitTime: day(down + 1), exitPrice: data[down + 1].o });
    // The signal bar's own jump is not captured: equity is still 1 at its close.
    expect(result.points[up - BACKTEST_WARMUP.EMA9_20].strategy).toBe(1);
    expect(result.trades[0].net).toBeCloseTo(data[down + 1].o / data[up + 1].o - 1, 12);
  });

  it("charges fee and slippage on both the entry and the exit", () => {
    const data = bars(roundTrip);
    const free = runBacktest(data, "EMA9_20", FREE)!, paid = runBacktest(data, "EMA9_20", COSTS)!;
    const gross = free.trades[0].net + 1;
    expect(paid.trades[0].net).toBeCloseTo(gross * 0.999 * 0.999 - 1, 12);
    expect(paid.periods.full.strategy.totalReturn).toBeCloseTo(gross * 0.999 * 0.999 - 1, 12);
    expect(paid.periods.full.strategy.totalReturn).toBeLessThan(free.periods.full.strategy.totalReturn);
    expect(runBacktest(data, "EMA9_20", { feePct: 0.5, slippagePct: 0 })!.trades[0].net).toBeCloseTo(gross * 0.995 ** 2 - 1, 12);
  });

  it("makes no trade before the indicators exist", () => {
    const rising = bars(Array.from({ length: 300 }, (_, i) => 100 + i));
    const cross = runBacktest(rising, "SMA50_200", FREE)!;
    expect(cross.points[0].time).toBe(day(199));
    expect(cross.trades[0].entryTime).toBe(day(200));
    expect(cross.partial).toBe(true);
    expect(runBacktest(rising, "EMA9_20", FREE)!.trades[0].entryTime).toBe(day(20));
    expect(runBacktest(rising, "PRICE_SMA200", FREE)!.trades[0].entryTime).toBe(day(200));
    // With warm-up bars supplied ahead of the tested range, the range starts where asked.
    const warmed = runBacktest(rising, "SMA50_200", FREE, 220)!;
    expect(warmed.partial).toBe(false);
    expect(warmed.trades[0].entryTime).toBe(day(221));
    expect(runBacktest(rising.slice(0, 210), "SMA50_200", FREE)).toBeNull();
  });

  it("splits the tested bars 70/30 in time order", () => {
    const result = runBacktest(bars(Array.from({ length: 119 }, (_, i) => 100 + Math.sin(i / 3) * 5)), "EMA9_20", FREE)!;
    const { inSample, outOfSample, full } = result.periods;
    expect(full.bars).toBe(100);
    expect(inSample.bars).toBe(70);
    expect(outOfSample.bars).toBe(30);
    expect(inSample.from).toBe(day(19));
    expect(inSample.to).toBe(day(88));
    expect(outOfSample.from).toBe(day(89));
    expect(result.splitTime).toBe(day(89));
    expect(outOfSample.to).toBe(full.to);
    expect(result.points).toHaveLength(100);
  });

  it("matches a manual buy and hold with one entry cost", () => {
    const data = bars(roundTrip), first = BACKTEST_WARMUP.EMA9_20;
    const { full, inSample } = runBacktest(data, "EMA9_20", COSTS)!.periods;
    expect(full.buyHold.totalReturn).toBeCloseTo((60 / roundTrip[first]) * 0.999 - 1, 12);
    expect(inSample.buyHold.totalReturn).toBeCloseTo((roundTrip[first + inSample.bars - 1] / roundTrip[first]) * 0.999 - 1, 12);
    expect(full.buyHold).toMatchObject({ trades: 1, timeInMarket: 1, winRate: 0 });
    expect(runBacktest(data, "EMA9_20", FREE)!.periods.full.buyHold.totalReturn).toBeCloseTo(60 / roundTrip[first] - 1, 12);
  });

  it("measures drawdown, time in market and trade statistics", () => {
    const data = bars(roundTrip);
    const { strategy } = runBacktest(data, "EMA9_20", FREE)!.periods.full;
    const trade = runBacktest(data, "EMA9_20", FREE)!.trades[0];
    expect(strategy).toMatchObject({ trades: 1, winRate: 0, cagr: null });
    expect(strategy.avgTrade).toBeCloseTo(trade.net, 12);
    expect(strategy.maxDrawdown).toBeCloseTo(1 - 60 / trade.entryPrice, 12); // from the cash peak before entry to the close at 60 while still held
    const heldBars = (Date.parse(trade.exitTime!) - Date.parse(trade.entryTime)) / 86_400_000;
    expect(strategy.timeInMarket).toBeCloseTo(heldBars / (roundTrip.length - BACKTEST_WARMUP.EMA9_20), 12);
    expect(strategy.sharpe).toBeLessThan(0);
  });

  it("values an open position at the last close without an exit cost", () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + i);
    const result = runBacktest(bars(closes), "EMA9_20", COSTS)!;
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0].exitTime).toBeNull();
    expect(result.trades[0].net).toBeCloseTo((159 / result.trades[0].entryPrice) * 0.999 - 1, 12);
  });

  it("enters on RSI crossing up through 30 and exits on crossing down through 70", () => {
    const closes = [...Array.from({ length: 20 }, (_, i) => 100 - i * 2), ...Array.from({ length: 20 }, (_, i) => 62 + i * 3), ...Array.from({ length: 20 }, (_, i) => 119 - i * 2)];
    const result = runBacktest(bars(closes), "RSI30_70", FREE)!;
    expect(result.trades).toHaveLength(1);
    const r = rsi(closes, 14);
    const up = closes.findIndex((_, i) => i >= BACKTEST_WARMUP.RSI30_70 && r[i] > 30 && r[i - 1] <= 30);
    const down = closes.findIndex((_, i) => i > up && r[i] < 70 && r[i - 1] >= 70);
    expect(up).toBeGreaterThan(19);
    expect(down).toBeGreaterThan(39);
    expect(result.trades[0]).toMatchObject({ entryTime: day(up + 1), exitTime: day(down + 1) });
  });

  it("warns when out-of-sample trades are few and when the edge disappears out-of-sample", () => {
    const few = runBacktest(bars(roundTrip), "EMA9_20", COSTS)!;
    expect(few.warnings[0]).toMatch(/too few trades to trust/);
    // In-sample: a rally then a crash the rule exits. Out-of-sample: an upward zigzag that whipsaws it.
    const closes = [...Array.from({ length: 20 }, () => 100), ...Array.from({ length: 45 }, (_, i) => 101 + i), ...Array.from({ length: 30 }, (_, i) => 143 - i * 3), ...Array.from({ length: 30 }, () => 56),
      ...Array.from({ length: 45 }, (_, i) => 56 + i * 0.6 + (i % 8 < 4 ? 8 : -8))];
    const overfit = runBacktest(bars(closes), "EMA9_20", COSTS, 20)!;
    expect(overfit.periods.inSample.bars).toBe(105);
    expect(overfit.periods.inSample.strategy.totalReturn).toBeGreaterThan(overfit.periods.inSample.buyHold.totalReturn);
    expect(overfit.periods.outOfSample.strategy.totalReturn).toBeLessThan(overfit.periods.outOfSample.buyHold.totalReturn);
    expect(overfit.warnings.some(text => /likely overfit/.test(text))).toBe(true);
  });
});
