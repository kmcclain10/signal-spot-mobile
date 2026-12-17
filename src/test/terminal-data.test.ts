import { describe, expect, it, vi } from "vitest";
import { parseTerminalCommand, type TerminalExecutableCommand } from "@/lib/terminal-commands";
import { TERMINAL_CRYPTO, TERMINAL_WEI, chartRanges, chartSeries, chartWindow, sma, newsItems, snapshotQuote, snapshotRow, terminalDataRequest, terminalDataRequestSchema } from "@/lib/terminal-data";
import { loadTerminalData } from "@/lib/server/terminal-data.server";

const NOW = new Date("2026-12-15T21:00:00Z");
const request = (input: string) => terminalDataRequest(parseTerminalCommand(input) as TerminalExecutableCommand);
const snapshot = { latestTrade: { p: 110, t: "2026-12-15T20:59:00Z" }, latestQuote: { bp: 109.9, ap: 110.1, bs: 2, as: 4 }, dailyBar: { o: 101, h: 111, l: 100, c: 109, v: 5000 }, prevDailyBar: { c: 100 } };

describe("Terminal data requests", () => {
  it("maps Stage 3 commands to data requests and leaves later stages unrequested", () => {
    expect(request("aapl q")).toEqual({ kind: "q", symbol: "AAPL" });
    expect(request("BTC/USD DES")).toEqual({ kind: "des", symbol: "BTC/USD" });
    expect(request("AAPL FIL")).toEqual({ kind: "fil", symbol: "AAPL" });
    expect(request("N")).toEqual({ kind: "n" });
    expect(request("TSLA N")).toEqual({ kind: "n", symbol: "TSLA" });
    expect(request("WEI")).toEqual({ kind: "wei" });
    expect(request("MOST")).toEqual({ kind: "most" });
    expect(request("CRYPTO")).toEqual({ kind: "crypto" });
    expect(request("nvda gp 1w 5y")).toEqual({ kind: "gp", symbol: "NVDA", timeframe: "1W", range: "5Y" });
    expect(request("BTC/USD")).toEqual({ kind: "gp", symbol: "BTC/USD", timeframe: "1D", range: "1Y" });
    expect(request("nvda bt ema9_20 3")).toEqual({ kind: "bt", symbol: "NVDA", rule: "EMA9_20", years: 3, feePct: 0.05, slippagePct: 0.05 });
    for (const later of ["ECO", "HELP"]) expect(request(later)).toBeNull();
  });

  it("rejects symbols that could alter a request path", () => {
    for (const symbol of ["AAPL/../orders", "aapl", "AAPL?x=1", "", "TOOLONGX"]) expect(terminalDataRequestSchema.safeParse({ kind: "q", symbol }).success).toBe(false);
    expect(terminalDataRequestSchema.safeParse({ kind: "order", symbol: "AAPL" }).success).toBe(false);
  });
});

describe("Terminal data mapping", () => {
  it("computes change against the prior close and the bid/ask spread", () => {
    const quote = snapshotQuote("AAPL", snapshot)!;
    expect(quote.price).toBe(110);
    expect(quote.change).toBe(10);
    expect(quote.percent).toBeCloseTo(10);
    expect(quote.spread).toBeCloseTo(0.2);
    expect(quote).toMatchObject({ bidSize: 2, askSize: 4, open: 101, high: 111, low: 100, previous: 100, volume: 5000 });
  });

  it("leaves missing values empty instead of estimating them", () => {
    expect(snapshotRow("XYZ", undefined)).toMatchObject({ price: null, change: null, percent: null, at: null });
    expect(snapshotRow("XYZ", { dailyBar: { c: 50 } })).toMatchObject({ price: 50, change: null, percent: null });
    expect(snapshotQuote("XYZ", {})).toBeNull();
  });

  it("keeps only https headlines and strips markup from summaries", () => {
    const items = newsItems({ news: [
      { id: 1, headline: "Good", url: "https://example.com/a", summary: "<b>Bold</b> text", source: "benzinga", created_at: "2026-12-15T20:00:00Z", symbols: ["AAPL"] },
      { id: 2, headline: "Script", url: "javascript:alert(1)" },
      { id: 3, headline: "", url: "https://example.com/b" },
    ] });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: "Good", summary: "Bold text", symbols: ["AAPL"] });
  });
});

describe("Terminal chart series", () => {
  const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i, 5)).toISOString();
  const bar = (i: number, c: number) => ({ t: day(i), o: c, h: c + 1, l: c - 1, c, v: 100 + i });

  it("offers exactly the ranges the command grammar accepts", () => {
    expect(chartRanges("1D")).toEqual(["1M", "6M", "1Y", "2Y", "5Y", "10Y"]);
    expect(chartRanges("1W")).toEqual(["1M", "6M", "1Y", "2Y", "5Y", "10Y"]);
    expect(chartRanges("1H")).toEqual(["1M", "6M", "1Y", "2Y"]);
    expect(chartRanges("15M")).toEqual(["1M"]);
    expect(chartRanges("5M")).toEqual(["1M"]);
  });

  it("starts the visible range at the requested span and fetches earlier bars only to warm up the averages", () => {
    const window = chartWindow("1D", "1Y", NOW);
    expect(window.alpacaTimeframe).toBe("1Day");
    expect(window.from.toISOString()).toBe("2025-12-15T21:00:00.000Z");
    expect(window.start.getTime()).toBeLessThan(window.from.getTime() - 280 * 86_400_000);
    expect(chartWindow("5M", "1M", NOW).alpacaTimeframe).toBe("5Min");
  });

  it("averages only once enough bars exist", () => {
    const values = sma([1, 2, 3, 4, 5], 3);
    expect(values.slice(0, 2).every(Number.isNaN)).toBe(true);
    expect(values.slice(2)).toEqual([2, 3, 4]);
  });

  it("marks golden and death crosses and trims the warm-up bars", () => {
    // 200 flat bars, a rally that lifts SMA50 above SMA200, then a slide that drops it back below.
    const closes = [...Array.from({ length: 200 }, () => 100), ...Array.from({ length: 60 }, (_, i) => 101 + i), ...Array.from({ length: 200 }, (_, i) => 160 - i * 0.7)];
    const raw = closes.map((c, i) => bar(i, c));
    const { bars, crosses, partial } = chartSeries(raw, "1D", false, new Date(day(150)));
    expect(partial).toBe(false);
    expect(chartSeries(raw, "1D", false, new Date(0)).partial).toBe(true);
    expect(bars).toHaveLength(closes.length - 150);
    expect(bars[0]).toMatchObject({ time: "2026-05-31", sma200: null });
    expect(bars[0].sma50).toBe(100);
    expect(bars[49].sma200).toBe(100);
    expect(crosses.map(cross => cross.kind)).toEqual(["golden", "death"]);
    expect(crosses[0].time).toBe(bars[50].time);
    const death = bars.findIndex(item => item.time === crosses[1].time);
    expect(bars[death].sma50!).toBeLessThan(bars[death].sma200!);
    expect(bars[death - 1].sma50!).toBeGreaterThanOrEqual(bars[death - 1].sma200!);
  });

  it("drops unusable bars, dates crypto days in UTC and stamps intraday bars in seconds", () => {
    const raw = [{ t: "2026-12-14T00:00:00Z", o: 1, h: 2, l: 1, c: 2, v: 5 }, { t: "2026-12-14T00:00:00Z", o: 9, h: 9, l: 9, c: 9, v: 9 }, { t: "bad", o: 1, h: 1, l: 1, c: 1 }, { t: "2026-12-15T00:00:00Z", o: 2, h: 3, l: 0, c: 2 }, { t: "2026-12-16T00:00:00Z", o: 2, h: 3, l: 2, c: 3 }];
    const crypto = chartSeries(raw, "1D", true, new Date(0));
    expect(crypto.bars.map(item => item.time)).toEqual(["2026-12-14", "2026-12-16"]);
    expect(crypto.bars[1]).toMatchObject({ volume: 0, sma50: null, sma200: null });
    expect(chartSeries(raw, "1D", false, new Date(0)).bars[0].time).toBe("2026-12-13");
    expect(chartSeries(raw, "5M", false, new Date(0)).bars[0].time).toBe(Date.parse("2026-12-14T00:00:00Z") / 1000);
  });
});

describe("Terminal data loader", () => {
  it("backtests daily bars adjusted for splits and dividends and reports short history", async () => {
    // 400 daily bars ending today: a rise, then a fall.
    const bars = Array.from({ length: 400 }, (_, i) => { const c = i < 250 ? 100 + i : 350 - (i - 250); return { t: new Date(NOW.getTime() - (399 - i) * 86_400_000).toISOString(), o: c, h: c + 1, l: c - 1, c, v: 10 }; });
    const get = vi.fn(async (_path: string, _marketData: boolean) => ({ bars }));
    const result = await loadTerminalData(get, { kind: "bt", symbol: "AAPL", rule: "EMA9_20", years: 1, feePct: 0.05, slippagePct: 0.05 }, NOW);
    expect(get).toHaveBeenCalledTimes(1);
    const params = new URLSearchParams(get.mock.calls[0][0].split("?")[1]);
    expect(get.mock.calls[0][0]).toMatch(/^\/v2\/stocks\/AAPL\/bars\?/);
    expect(Object.fromEntries(params)).toMatchObject({ timeframe: "1Day", adjustment: "all", feed: "sip" });
    expect(Date.parse(params.get("start")!)).toBeLessThan(Date.parse("2025-12-15T21:00:00Z") - 300 * 86_400_000);
    if (result.kind !== "bt" || !result.result) throw new Error("expected a backtest");
    const { inSample, outOfSample, full } = result.result.periods;
    expect(full.from).toBe("2025-12-15");
    expect(inSample.bars + outOfSample.bars).toBe(full.bars);
    expect(result.result.partial).toBe(false);
    expect(full.buyHold.totalReturn).toBeCloseTo((bars[399].c / bars[399 - 365].c) * 0.999 - 1, 10);

    const ten = await loadTerminalData(get, { kind: "bt", symbol: "AAPL", rule: "SMA50_200", years: 10, feePct: 0, slippagePct: 0 }, NOW);
    expect(ten).toMatchObject({ kind: "bt", error: null, result: { partial: true } });
    const short = await loadTerminalData(vi.fn(async (_path: string, _marketData: boolean) => ({ bars: bars.slice(0, 210) })), { kind: "bt", symbol: "AAPL", rule: "SMA50_200", years: 10, feePct: 0, slippagePct: 0 }, NOW);
    expect(short).toMatchObject({ kind: "bt", result: null, error: "Not enough daily price history for AAPL to backtest SMA50_200." });
    expect(terminalDataRequestSchema.safeParse({ kind: "bt", symbol: "AAPL", rule: "EMA9_20", years: 11, feePct: 0, slippagePct: 0 }).success).toBe(false);
    expect(terminalDataRequestSchema.safeParse({ kind: "bt", symbol: "AAPL", rule: "EMA9_20", years: 1, feePct: 5, slippagePct: 0 }).success).toBe(false);
  });

  it("loads daily bars from the delayed consolidated tape, following every page, and crypto pairs from the crypto feed", async () => {
    const pages = [{ bars: [{ t: "2026-12-14T05:00:00Z", o: 10, h: 12, l: 9, c: 11, v: 50 }], next_page_token: "abc" }, { bars: [{ t: "2026-12-15T05:00:00Z", o: 11, h: 13, l: 10, c: 12, v: 60 }] }];
    const get = vi.fn(async (_path: string, _marketData: boolean) => pages.shift());
    const result = await loadTerminalData(get, { kind: "gp", symbol: "AAPL", timeframe: "1D", range: "1M" }, NOW);
    expect(result).toMatchObject({ kind: "gp", error: null, truncated: false, feed: "sip", bars: [{ time: "2026-12-14", close: 11 }, { time: "2026-12-15", close: 12 }] });
    const [first, second] = get.mock.calls;
    expect(first[0]).toMatch(/^\/v2\/stocks\/AAPL\/bars\?/);
    expect(first[0]).toContain("timeframe=1Day");
    expect(first[0]).toContain("feed=sip");
    expect(new URLSearchParams(first[0].split("?")[1]).get("end")).toBe("2026-12-15T20:44:00.000Z"); // 16 minutes behind
    expect(first[1]).toBe(true);
    expect(second[0]).toContain("page_token=abc");

    const cryptoGet = vi.fn(async (_path: string, _marketData: boolean) => ({ bars: { "BTC/USD": [{ t: "2026-12-15T00:00:00Z", o: 1, h: 2, l: 1, c: 2, v: 3 }] } }));
    expect(await loadTerminalData(cryptoGet, { kind: "gp", symbol: "BTC/USD", timeframe: "1D", range: "1M" }, NOW)).toMatchObject({ feed: "crypto", bars: [{ time: "2026-12-15" }] });
    expect(cryptoGet.mock.calls[0][0]).toMatch(/^\/v1beta3\/crypto\/us\/bars\?.*symbols=BTC%2FUSD/);
  });

  it("falls back to IEX when the plan blocks the consolidated tape, and keeps intraday bars on IEX in order", async () => {
    const bars = { bars: [{ t: "2026-12-15T05:00:00Z", o: 11, h: 13, l: 10, c: 12, v: 60 }] };
    const blocked = vi.fn(async (path: string, _marketData: boolean) => { if (path.includes("feed=sip")) throw Object.assign(new Error("blocked"), { status: 403 }); return bars; });
    expect(await loadTerminalData(blocked, { kind: "gp", symbol: "AAPL", timeframe: "1D", range: "1M" }, NOW)).toMatchObject({ feed: "iex", error: null, bars: [{ close: 12 }] });

    // Two years of hourly bars load as several stretches; a bar repeated at a boundary appears once.
    const hourly = vi.fn(async (path: string, _marketData: boolean) => {
      const start = new URLSearchParams(path.split("?")[1]).get("start")!;
      return { bars: [{ t: start, o: 1, h: 2, l: 1, c: 2, v: 1 }, { t: "2026-12-15T20:00:00Z", o: 2, h: 3, l: 2, c: 3, v: 1 }] };
    });
    const result = await loadTerminalData(hourly, { kind: "gp", symbol: "SPY", timeframe: "1H", range: "2Y" }, NOW);
    expect(hourly.mock.calls.length).toBeGreaterThan(3);
    for (const [path] of hourly.mock.calls) expect(path).toContain("feed=iex");
    if (result.kind !== "gp") throw new Error("expected a chart");
    const times = result.bars.map(item => item.time as number);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(new Set(times).size).toBe(times.length);
    expect(times.filter(time => time === Date.parse("2026-12-15T20:00:00Z") / 1000)).toHaveLength(1);
  });

  it("refuses unsupported chart ranges and reports empty history without sending a blank chart", async () => {
    const get = vi.fn(async (_path: string, _marketData: boolean) => ({ bars: [] }));
    expect((await loadTerminalData(get, { kind: "gp", symbol: "AAPL", timeframe: "5M", range: "1Y" }, NOW)).error).toBe("The 5M chart does not support the 1Y range.");
    expect(get).not.toHaveBeenCalled();
    expect(await loadTerminalData(get, { kind: "gp", symbol: "AAPL", timeframe: "1D", range: "1Y" }, NOW)).toMatchObject({ bars: [], error: "No price history is available for AAPL at 1D over 1Y." });
  });

  it("routes stock and crypto quotes to their own market-data feeds", async () => {
    const get = vi.fn(async (path: string) => path.startsWith("/v1beta3/crypto") ? { snapshots: { "BTC/USD": snapshot } } : snapshot);
    expect((await loadTerminalData(get, { kind: "q", symbol: "AAPL" }, NOW))).toMatchObject({ kind: "q", error: null, quote: { price: 110 } });
    expect(get).toHaveBeenLastCalledWith("/v2/stocks/AAPL/snapshot?feed=iex", true);
    expect((await loadTerminalData(get, { kind: "q", symbol: "BTC/USD" }, NOW))).toMatchObject({ kind: "q", error: null, quote: { symbol: "BTC/USD" } });
    expect(get).toHaveBeenLastCalledWith("/v1beta3/crypto/us/snapshots?symbols=BTC%2FUSD", true);
  });

  it("returns every WEI proxy and crypto pair, with blanks where the feed has no data", async () => {
    const wei = await loadTerminalData(async () => ({ SPY: snapshot }), { kind: "wei" }, NOW);
    if (wei.kind !== "wei") throw new Error("unexpected kind");
    expect(wei.rows.map(row => row.symbol)).toEqual(TERMINAL_WEI.map(item => item.symbol));
    expect(wei.rows[0]).toMatchObject({ symbol: "SPY", label: "S&P 500", price: 110 });
    expect(wei.rows[1]).toMatchObject({ symbol: "QQQ", price: null, percent: null });
    const crypto = await loadTerminalData(async () => ({ snapshots: {} }), { kind: "crypto" }, NOW);
    if (crypto.kind !== "crypto") throw new Error("unexpected kind");
    expect(crypto.rows.map(row => row.symbol)).toEqual([...TERMINAL_CRYPTO]);
  });

  it("keeps movers when the most-active list is unavailable", async () => {
    const result = await loadTerminalData(async path => {
      if (path.includes("most-actives")) throw new Error("down");
      return { gainers: [{ symbol: "UP", price: 5, change: 1, percent_change: 25 }], losers: [{ symbol: "DN", price: 4, change: -1, percent_change: -20 }], last_updated: "2026-12-15T20:55:00Z" };
    }, { kind: "most" }, NOW);
    expect(result).toMatchObject({ kind: "most", error: null, gainers: [{ symbol: "UP", percent: 25 }], losers: [{ symbol: "DN", percent: -20 }], active: [] });
  });

  it("reports unknown symbols and outages without exposing provider details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const missing = await loadTerminalData(async () => { throw Object.assign(new Error("Alpaca GET /v2/assets/ZZZZ failed (404)"), { status: 404 }); }, { kind: "des", symbol: "ZZZZ" }, NOW);
    expect(missing).toMatchObject({ kind: "des", asset: null, error: "ZZZZ was not found." });
    const outage = await loadTerminalData(async () => { throw new Error("secret detail"); }, { kind: "n" }, NOW);
    expect(outage.error).toBe("Market data is unavailable right now. Try again in a minute.");
  });

  it("only ever issues read requests", async () => {
    const get = vi.fn(async () => ({}));
    for (const item of [{ kind: "q", symbol: "AAPL" }, { kind: "des", symbol: "AAPL" }, { kind: "n" }, { kind: "wei" }, { kind: "most" }, { kind: "crypto" }, { kind: "gp", symbol: "AAPL", timeframe: "1D", range: "1Y" }] as const) await loadTerminalData(get, item, NOW);
    for (const [path] of get.mock.calls as unknown as [string][]) expect(path).not.toMatch(/orders|positions|account/);
  });
});
