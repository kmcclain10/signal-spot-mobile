import { describe, expect, it, vi } from "vitest";
import { cachedJson, createSecFetcher, filingItems, loadTerminalFilings, padCik, type TerminalCache, type TerminalCacheEntry } from "@/lib/server/terminal-macro.server";

const NOW = new Date("2026-12-17T21:00:00Z");
function memoryCache() {
  const values = new Map<string, TerminalCacheEntry>();
  const cache: TerminalCache = {
    get: async key => values.get(key) ?? null,
    set: async (key, payload, expiresAt) => { values.set(key, { payload, expiresAt }); },
  };
  return { cache, values };
}
const tickerPayload = [{ cik_str: 320193, ticker: "AAPL", title: "Apple Inc." }];
function submissions(count = 25) {
  return { filings: { recent: {
    accessionNumber: Array.from({ length: count }, (_, i) => `0000320193-26-${String(i + 1).padStart(6, "0")}`),
    form: Array.from({ length: count }, (_, i) => i === 0 ? "10-K" : i === 1 ? "4" : "8-K"),
    filingDate: Array.from({ length: count }, (_, i) => `2026-12-${String((i % 28) + 1).padStart(2, "0")}`),
    primaryDocDescription: Array.from({ length: count }, (_, i) => `Filing ${i + 1}`),
    primaryDocument: Array.from({ length: count }, (_, i) => `doc${i + 1}.htm`),
  } } };
}

describe("Terminal SEC filings", () => {
  it("pads numeric CIKs to ten digits and rejects invalid identifiers", () => {
    expect(padCik(320193)).toBe("0000320193");
    expect(padCik("789019")).toBe("0000789019");
    expect(() => padCik("32/0193")).toThrow("Invalid SEC CIK");
    expect(() => padCik("12345678901")).toThrow("Invalid SEC CIK");
  });

  it("uses a fresh cache entry, refreshes an expired one, and writes the next expiry", async () => {
    const { cache, values } = memoryCache();
    const load = vi.fn(async () => ({ value: 1 }));
    expect(await cachedJson(cache, "sec:test", 60_000, NOW, load)).toEqual({ value: 1 });
    expect(await cachedJson(cache, "sec:test", 60_000, new Date(NOW.getTime() + 59_999), load)).toEqual({ value: 1 });
    expect(load).toHaveBeenCalledTimes(1);
    expect(await cachedJson(cache, "sec:test", 60_000, new Date(NOW.getTime() + 60_000), load)).toEqual({ value: 1 });
    expect(load).toHaveBeenCalledTimes(2);
    expect(values.get("sec:test")?.expiresAt).toBe("2026-12-17T21:02:00.000Z");
  });

  it("maps only the latest 20 filings to official https filing-index pages", async () => {
    const { cache } = memoryCache();
    const fetchSec = vi.fn(async (url: string) => url.includes("company_tickers") ? tickerPayload : submissions());
    const result = await loadTerminalFilings(cache, fetchSec, "AAPL", NOW);
    expect(result).toMatchObject({ kind: "fil", symbol: "AAPL", cik: "0000320193", error: null });
    if (result.kind !== "fil") throw new Error("expected filings");
    expect(result.items).toHaveLength(20);
    expect(result.items[0]).toMatchObject({ form: "10-K", description: "Filing 1" });
    expect(result.items[0].url).toBe("https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/0000320193-26-000001-index.htm");
    expect(result.items.every(item => item.url.startsWith("https://www.sec.gov/"))).toBe(true);
    expect(fetchSec).toHaveBeenCalledTimes(2);
    expect(fetchSec.mock.calls[1][0]).toBe("https://data.sec.gov/submissions/CIK0000320193.json");
  });

  it("caches ticker mappings for 24 hours and submissions for one hour", async () => {
    const { cache, values } = memoryCache();
    const fetchSec = vi.fn(async (url: string) => url.includes("company_tickers") ? tickerPayload : submissions());
    await loadTerminalFilings(cache, fetchSec, "AAPL", NOW);
    expect(values.get("sec:company-tickers")?.expiresAt).toBe("2026-12-18T21:00:00.000Z");
    expect(values.get("sec:submissions:0000320193")?.expiresAt).toBe("2026-12-17T22:00:00.000Z");
    await loadTerminalFilings(cache, fetchSec, "AAPL", new Date(NOW.getTime() + 30 * 60_000));
    expect(fetchSec).toHaveBeenCalledTimes(2);
  });

  it("shows no filings for ETFs, crypto and unmapped tickers without calling submissions", async () => {
    const { cache } = memoryCache();
    const fetchSec = vi.fn(async () => tickerPayload);
    for (const symbol of ["SPY", "BTC/USD"]) {
      expect(await loadTerminalFilings(cache, fetchSec, symbol, NOW)).toMatchObject({ kind: "fil", message: "NO SEC FILINGS FOR THIS SYMBOL", error: null });
    }
    expect(fetchSec).not.toHaveBeenCalled();
    expect(await loadTerminalFilings(cache, fetchSec, "ZZZZ", NOW)).toMatchObject({ kind: "fil", message: "NO SEC FILINGS FOR THIS SYMBOL", error: null });
    expect(fetchSec).toHaveBeenCalledTimes(1);
  });

  it("identifies every SEC request with the confirmed support contact", async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await createSecFetcher(fetchImpl)("https://www.sec.gov/files/company_tickers.json");
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://www.sec.gov/files/company_tickers.json");
    expect(init?.headers).toMatchObject({ "User-Agent": "TheSignalSpot support@thesignalspot.com", Accept: "application/json" });
  });

  it("drops malformed filing rows and reports provider outages without exposing details", async () => {
    expect(filingItems({ filings: { recent: { accessionNumber: ["bad"], form: ["10-K"], filingDate: ["2026-12-01"] } } }, "0000320193")).toEqual([]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { cache } = memoryCache();
    const result = await loadTerminalFilings(cache, async () => { throw new Error("provider detail"); }, "AAPL", NOW);
    expect(result).toMatchObject({ kind: "fil", items: [], error: "SEC filings are unavailable right now. Try again later." });
  });
});
