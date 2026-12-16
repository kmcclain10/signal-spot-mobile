import { describe, expect, it, vi } from "vitest";
import { parseTerminalCommand, type TerminalExecutableCommand } from "@/lib/terminal-commands";
import { TERMINAL_CRYPTO, TERMINAL_WEI, newsItems, snapshotQuote, snapshotRow, terminalDataRequest, terminalDataRequestSchema } from "@/lib/terminal-data";
import { loadTerminalData } from "@/lib/server/terminal-data.server";

const NOW = new Date("2026-12-15T21:00:00Z");
const request = (input: string) => terminalDataRequest(parseTerminalCommand(input) as TerminalExecutableCommand);
const snapshot = { latestTrade: { p: 110, t: "2026-12-15T20:59:00Z" }, latestQuote: { bp: 109.9, ap: 110.1, bs: 2, as: 4 }, dailyBar: { o: 101, h: 111, l: 100, c: 109, v: 5000 }, prevDailyBar: { c: 100 } };

describe("Terminal data requests", () => {
  it("maps Stage 3 commands to data requests and leaves later stages unrequested", () => {
    expect(request("aapl q")).toEqual({ kind: "q", symbol: "AAPL" });
    expect(request("BTC/USD DES")).toEqual({ kind: "des", symbol: "BTC/USD" });
    expect(request("N")).toEqual({ kind: "n" });
    expect(request("TSLA N")).toEqual({ kind: "n", symbol: "TSLA" });
    expect(request("WEI")).toEqual({ kind: "wei" });
    expect(request("MOST")).toEqual({ kind: "most" });
    expect(request("CRYPTO")).toEqual({ kind: "crypto" });
    for (const later of ["NVDA GP", "AAPL FIL", "ECO", "NVDA BT EMA9_20", "HELP"]) expect(request(later)).toBeNull();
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

describe("Terminal data loader", () => {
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
    for (const item of [{ kind: "q", symbol: "AAPL" }, { kind: "des", symbol: "AAPL" }, { kind: "n" }, { kind: "wei" }, { kind: "most" }, { kind: "crypto" }] as const) await loadTerminalData(get, item, NOW);
    for (const [path] of get.mock.calls as unknown as [string][]) expect(path).not.toMatch(/orders|positions|account/);
  });
});
