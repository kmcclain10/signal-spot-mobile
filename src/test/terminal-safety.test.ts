import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchBarsPage, resetScanState } from "@/lib/server/ema-scan.server";
import { IwmAlpacaError } from "@/lib/server/iwm-alpaca.server";
import { terminalMarketGet } from "@/lib/server/terminal-data.server";

afterEach(() => { vi.useRealTimers(); resetScanState(); });

describe("Terminal read-only capability", () => {
  it("still loads quotes and listings after the Scanner switches to delayed SIP", async () => {
    resetScanState();
    const scanner = { call: vi.fn().mockRejectedValueOnce(new IwmAlpacaError(403, "plan")).mockResolvedValue({ bars: {} }) };
    await fetchBarsPage(scanner, { end: "2026-12-18T00:00:00Z" });
    const api = { call: vi.fn(async () => ({})) }, get = terminalMarketGet(api);
    await expect(get("/v2/stocks/AAPL/snapshot?feed=iex", true)).resolves.toEqual({});
    await expect(get("/v2/assets/MSFT", false)).resolves.toEqual({});
    expect(api.call.mock.calls).toEqual([["/v2/stocks/AAPL/snapshot?feed=iex", "GET", undefined, true], ["/v2/assets/MSFT", "GET", undefined, false]]);
  });

  it("refuses order, position, account, options and foreign URLs before calling Alpaca", async () => {
    const api = { call: vi.fn(async () => ({})) };
    const get = terminalMarketGet(api);
    for (const path of ["/v2/orders", "/v2/positions", "/v2/account", "/v2/options/contracts", "/v1beta1/options/snapshots", "https://example.com/v2/stocks/snapshots", "/v2/assets/../account"]) {
      await expect(get(path, true)).rejects.toThrow("restricted");
      await expect(get(path, false)).rejects.toThrow("restricted");
    }
    expect(api.call).not.toHaveBeenCalled();
  });

  it("passes only GET and no body for quotes, charts, news, listings and crypto", async () => {
    const api = { call: vi.fn(async () => ({})) };
    const get = terminalMarketGet(api);
    const requests: [string, boolean][] = [["/v2/stocks/SPY/bars?feed=sip", true], ["/v2/stocks/AAPL/snapshot?feed=iex", true], ["/v2/stocks/snapshots?symbols=SPY,QQQ", true], ["/v1beta1/news", true], ["/v1beta1/screener/stocks/movers", true], ["/v1beta1/screener/stocks/most-actives", true], ["/v1beta3/crypto/us/snapshots", true], ["/v1beta3/crypto/us/bars", true], ["/v2/assets/BRK.B", false], ["/v2/assets/BTC%2FUSD", false]];
    for (const [path, market] of requests) await get(path, market);
    expect(api.call.mock.calls).toEqual(requests.map(([path, market]) => [path, "GET", undefined, market]));
  });

  it("shares the Scanner budget rather than allowing a second burst of 190 requests", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-18T00:00:00Z")); resetScanState();
    const scanner = { call: vi.fn(async () => ({})) };
    for (let i = 0; i < 190; i++) await fetchBarsPage(scanner, {});
    const api = { call: vi.fn(async () => ({})) }, waits: number[] = [];
    await terminalMarketGet(api, async ms => { waits.push(ms); vi.setSystemTime(Date.now() + ms); })("/v2/stocks/snapshots?symbols=SPY", true);
    expect(waits).toHaveLength(1);
    expect(waits[0]).toBeGreaterThanOrEqual(315);
    expect(api.call).toHaveBeenCalledTimes(1);
  });

  it("retries a 429 with backoff and leaves plan fallback to the Terminal loader", async () => {
    const api = { call: vi.fn().mockRejectedValueOnce(new IwmAlpacaError(429, "limited")).mockResolvedValue({ bars: [] }) };
    const sleep = vi.fn(async (_ms: number) => {});
    await expect(terminalMarketGet(api, sleep)("/v2/stocks/SPY/bars?feed=sip", true)).resolves.toEqual({ bars: [] });
    expect(sleep).toHaveBeenCalledWith(500);
    expect(api.call).toHaveBeenCalledTimes(2);
    const blocked = { call: vi.fn().mockRejectedValue(new IwmAlpacaError(403, "plan")) };
    await expect(terminalMarketGet(blocked, sleep)("/v2/stocks/SPY/bars?feed=sip", true)).rejects.toMatchObject({ status: 403 });
    expect(blocked.call).toHaveBeenCalledTimes(1);
  });
});