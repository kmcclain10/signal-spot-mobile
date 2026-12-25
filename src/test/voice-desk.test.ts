import { describe, it, expect } from "vitest";
import { TOO_MANY_TICKERS, buildBriefing, normalizeSymbols, parseOcc, pickAtmIv, refreshJobs } from "@/lib/voice-desk";
import { marketGet, runVoiceTool } from "@/lib/server/voice-desk.server";

describe("Signal Desk ticker rules", () => {
  it("accepts up to 5 tickers and refuses a sixth", () => {
    expect(normalizeSymbols(["SPY", "QQQ", "NVDA", "AAPL", "MSFT"])).toEqual({ ok: true, symbols: ["SPY", "QQQ", "NVDA", "AAPL", "MSFT"] });
    expect(normalizeSymbols(["SPY", "QQQ", "NVDA", "AAPL", "MSFT", "TSLA"])).toEqual({ ok: false, error: TOO_MANY_TICKERS });
  });
  it("trims and uppercases, and rejects anything that is not a ticker", () => {
    expect(normalizeSymbols([" spy ", "brk.b"])).toEqual({ ok: true, symbols: ["SPY", "BRK.B"] });
    for (const bad of ["SP Y", "1ABC", "TOOLONGX", "SPY;DROP", "$SPY"]) expect(normalizeSymbols([bad]).ok).toBe(false);
    expect(normalizeSymbols([], 5, true).ok).toBe(false);
  });
});

describe("ATM implied volatility snapshot", () => {
  const snap = (iv: number | null, delta = 0.5) => ({ impliedVolatility: iv, greeks: { delta }, latestQuote: { t: "2026-12-28T15:00:00Z" } });
  const chain = {
    SPY261228C00600000: snap(0.18), SPY261228P00600000: snap(0.22, -0.5),
    SPY261228C00605000: snap(0.5), SPY261228P00605000: snap(0.5),
    SPY261231C00600000: snap(0.9), SPY261224C00600000: snap(0.7), // later and already-expired contracts are ignored
  };
  it("reads the OCC symbol", () => {
    expect(parseOcc("SPY261228C00600500")).toEqual({ root: "SPY", expiration: "2026-12-28", type: "call", strike: 600.5 });
    expect(parseOcc("SPY")).toBeNull();
  });
  it("uses the nearest expiration and closest strike, averaging call and put", () => {
    expect(pickAtmIv(chain, 601, "2026-12-28")).toMatchObject({ expiration: "2026-12-28", strike: 600, callIv: 0.18, putIv: 0.22, atmIv: 0.2 });
  });
  it("uses whichever side exists and never estimates a missing one", () => {
    expect(pickAtmIv({ SPY261228C00600000: snap(null), SPY261228P00600000: snap(0.22) }, 601, "2026-12-28")?.atmIv).toBe(0.22);
    expect(pickAtmIv({ SPY261228C00600000: snap(null), SPY261228P00600000: snap(0) }, 601, "2026-12-28")).toBeNull();
  });
});

describe("refresh schedule", () => {
  const day = { isTradingDay: true, openMin: 570, closeMin: 960 };
  it("runs movers and news through the trading day and implied volatility only in the regular session", () => {
    expect(refreshJobs({ ...day, minutes: 600 }, false)).toEqual(["movers", "news", "iv"]);
    expect(refreshJobs({ ...day, minutes: 485 }, false)).toEqual(["movers", "news"]);
  });
  it("rests off-hours except on the half hour, and skips events without a provider key", () => {
    expect(refreshJobs({ ...day, minutes: 1210 }, false)).toEqual([]);
    expect(refreshJobs({ ...day, minutes: 1202 }, false)).toEqual(["movers", "news"]);
    expect(refreshJobs({ ...day, isTradingDay: false, minutes: 600 }, true)).toEqual(["movers", "news"]);
    expect(refreshJobs({ ...day, minutes: 361 }, false)).not.toContain("events");
    expect(refreshJobs({ ...day, minutes: 361 }, true)).toContain("events");
  });
});

describe("welcome briefing", () => {
  const base = { marketOpen: false, asOf: "2026-12-28T15:00:00Z", spyPct: 0.42, qqqPct: -0.3, gainer: { symbol: "ABC", percent_change: 12.5 }, loser: null };
  it("personalizes only the greeting and stays short", () => {
    const named = buildBriefing({ ...base, fullName: "Kevin McClain" }), anon = buildBriefing({ ...base, fullName: "" });
    expect(named.greeting_text).toBe("Welcome back, Kevin.");
    expect(anon.greeting_text).toBe("Welcome back.");
    expect(named.briefing_text.replace(", Kevin", "")).toBe(anon.briefing_text);
    expect(named.briefing_text).toContain("Markets are closed. SPY is up 0.42% and QQQ is down 0.30% at the last close.");
    expect(named.briefing_text.endsWith("How can I assist you?")).toBe(true);
    expect(named.briefing_text.length).toBeLessThanOrEqual(400);
  });
  it("leaves out figures it does not have", () => {
    expect(buildBriefing({ marketOpen: true, asOf: base.asOf, spyPct: null, qqqPct: null }).briefing_text).toBe("Welcome back. Markets are open. How can I assist you?");
  });
});

describe("Signal Desk tools", () => {
  const db = { from: () => ({ select: () => ({ maybeSingle: async () => ({ data: { stock_feed: "iex", options_feed: "indicative" }, error: null }) }) }) };
  it("refuses six tickers before touching any data", async () => {
    const get = async () => { throw new Error("must not be called"); };
    expect(await runVoiceTool("get_implied_volatility", { symbols: ["A", "B", "C", "D", "E", "F"] }, { db, get })).toEqual({ ok: false, error: TOO_MANY_TICKERS });
    expect((await runVoiceTool("get_implied_volatility", { symbols: ["sp!"] }, { db, get })).ok).toBe(false);
  });
  it("can only send read-only market data requests", async () => {
    const calls: unknown[][] = [], get = marketGet({ call: async (...a) => { calls.push(a); return {}; } });
    await get("/v1beta1/options/snapshots/SPY?feed=indicative");
    expect(calls).toEqual([["/v1beta1/options/snapshots/SPY?feed=indicative", "GET", undefined, true]]);
    await expect(get("/v2/orders")).rejects.toThrow();
    await expect(get("/v2/positions/SPY")).rejects.toThrow();
  });
});
