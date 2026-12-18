import { runBacktest } from "@/lib/terminal-backtest";
import { fetchBarsPage } from "@/lib/server/ema-scan.server";
import { IwmAlpacaError } from "@/lib/server/iwm-alpaca.server";
import { TERMINAL_CRYPTO, TERMINAL_WEI, activeRow, assetDetails, backtestBars, barDay, chartRanges, chartSeries, chartWindow, emptyTerminalData, isCryptoPair, moverRow, newsItems, snapshotQuote, snapshotRow, type AlpacaTerminalDataRequest, type TerminalData, type TerminalFeed } from "@/lib/terminal-data";

/** Read-only fetcher: the Terminal is only ever handed GET access, so it cannot submit or cancel orders. */
export type TerminalGet = (path: string, marketData: boolean) => Promise<any>;

/** Restrict the broker capability and share the Scanner's existing request budget and 429 backoff. */
export function terminalMarketGet(api: { call: (path: string, method?: string, body?: undefined, marketData?: boolean) => Promise<any> }, sleep?: (ms: number) => Promise<void>): TerminalGet {
  return async (path, marketData) => {
    const pathname = path.split("?")[0];
    const allowed = marketData
      ? /^\/v2\/stocks\/(?:[A-Z]{1,6}(?:\.[A-Z]{1,6})?\/(?:bars|snapshot)|snapshots)$/.test(pathname)
        || /^\/v1beta3\/crypto\/us\/(?:bars|snapshots)$/.test(pathname)
        || /^\/v1beta1\/(?:news|screener\/stocks\/(?:movers|most-actives))$/.test(pathname)
      : /^\/v2\/assets\/[A-Z]{1,6}(?:\.[A-Z]{1,6})?$/.test(pathname) || /^\/v2\/assets\/[A-Z]{1,6}%2F[A-Z]{1,6}$/.test(pathname);
    if (!allowed) throw new Error("Terminal access is restricted to market data and listing details.");
    // The adapter deliberately retains the validated original URL. Only the shared budget/backoff is reused;
    // Terminal loadBars owns its SIP fallback, so a listing/quote failure cannot alter the Scanner's feed state.
    return fetchBarsPage({ call: async () => {
      try { return await api.call(path, "GET", undefined, marketData); }
      catch (error) {
        if (error instanceof IwmAlpacaError && (error.status === 403 || error.status === 422)) {
          throw Object.assign(new Error(error.message), { status: error.status });
        }
        throw error;
      }
    // The Scanner may already be using delayed SIP. Give its internal parameter rewrite a valid date,
    // even for quotes/listings, while the adapter above still sends the unchanged original Terminal URL.
    } }, { end: new Date().toISOString() }, sleep);
  };
}
const MAX_BAR_PAGES = 8;
const SIP_DELAY_MS = 16 * 60_000;
/** Calendar days fetched before a backtest so 200 trading days of warm-up exist. */
const BACKTEST_WARMUP_DAYS = 320;
type BarWindow = ReturnType<typeof chartWindow>;

/** Pages one stretch of bars, oldest first. `more` means the page allowance ran out before the stretch ended. */
async function barPages(get: TerminalGet, path: string, params: Record<string, string>, pick: (result: any) => unknown) {
  const raw: any[] = [];
  let token: string | undefined;
  for (let page = 0; page < MAX_BAR_PAGES; page++) {
    const result = await get(`${path}?${new URLSearchParams({ ...params, ...(token ? { page_token: token } : {}) })}`, true);
    const rows = pick(result);
    if (Array.isArray(rows)) raw.push(...rows);
    token = typeof result?.next_page_token === "string" && result.next_page_token ? result.next_page_token : undefined;
    if (!token) break;
  }
  return { raw, more: !!token };
}

/**
 * Daily and weekly stock bars come from the consolidated tape, held back 15 minutes as the data plan requires, for full
 * volume and the longest history; intraday bars stay on IEX to match the quote. Intraday pages are small, so a long
 * span is split into stretches that load side by side.
 */
async function loadBars(get: TerminalGet, symbol: string, crypto: boolean, window: BarWindow, now: Date, adjustment: "split" | "all" = "split"): Promise<{ raw: any[]; truncated: boolean; feed: TerminalFeed }> {
  const base = { timeframe: window.alpacaTimeframe, limit: "10000", sort: "asc" };
  const span = (start: Date, end: Date) => ({ ...base, start: start.toISOString(), end: end.toISOString() });
  if (crypto) {
    const { raw, more } = await barPages(get, "/v1beta3/crypto/us/bars", { ...span(window.start, now), symbols: symbol }, result => result?.bars?.[symbol]);
    return { raw, truncated: more, feed: "crypto" };
  }
  const path = `/v2/stocks/${encodeURIComponent(symbol)}/bars`;
  const stock = (feed: "sip" | "iex", start: Date, end: Date) => barPages(get, path, { ...span(start, end), feed, adjustment }, result => result?.bars);
  if (window.daily) {
    try {
      const { raw, more } = await stock("sip", window.start, new Date(now.getTime() - SIP_DELAY_MS));
      if (raw.length) return { raw, truncated: more, feed: "sip" };
    } catch (error) {
      const status = (error as { status?: number } | null)?.status;
      if (status !== 403 && status !== 422) throw error; // only a plan restriction falls back to IEX
    }
    const { raw, more } = await stock("iex", window.start, now);
    return { raw, truncated: more, feed: "iex" };
  }
  const total = now.getTime() - window.start.getTime();
  const count = Math.max(1, Math.ceil(total / (120 * 86_400_000)));
  const parts = await Promise.all(Array.from({ length: count }, (_, i) =>
    stock("iex", new Date(window.start.getTime() + (total * i) / count), i === count - 1 ? now : new Date(window.start.getTime() + (total * (i + 1)) / count))));
  // A stretch cut short leaves a gap, so history is reported as shortened; repeated boundary bars are dropped by the mapper.
  return { raw: parts.flatMap(part => part.raw), truncated: parts.some(part => part.more), feed: "iex" };
}
const UNAVAILABLE = "Market data is unavailable right now. Try again in a minute.";
const keyed = (result: any) => (result?.snapshots ?? result ?? {}) as Record<string, any>;

export async function loadTerminalData(get: TerminalGet, request: AlpacaTerminalDataRequest, now: Date): Promise<TerminalData> {
  const asOf = now.toISOString();
  const fail = (message: string) => emptyTerminalData(request, asOf, message);
  try {
    switch (request.kind) {
      case "q": {
        const crypto = isCryptoPair(request.symbol);
        const result = crypto
          ? keyed(await get(`/v1beta3/crypto/us/snapshots?${new URLSearchParams({ symbols: request.symbol })}`, true))[request.symbol]
          : await get(`/v2/stocks/${encodeURIComponent(request.symbol)}/snapshot?feed=iex`, true);
        const quote = snapshotQuote(request.symbol, result);
        return quote ? { kind: "q", symbol: request.symbol, quote, asOf, error: null } : fail(`No quote is available for ${request.symbol}.`);
      }
      case "des": {
        const asset = assetDetails(await get(`/v2/assets/${encodeURIComponent(request.symbol)}`, false));
        return asset ? { kind: "des", symbol: request.symbol, asset, asOf, error: null } : fail(`No listing was found for ${request.symbol}.`);
      }
      case "n": {
        const params = new URLSearchParams({ limit: "25", sort: "desc", ...(request.symbol ? { symbols: request.symbol.replace("/", "") } : {}) });
        return { kind: "n", symbol: request.symbol ?? null, items: newsItems(await get(`/v1beta1/news?${params}`, true)), asOf, error: null };
      }
      case "wei": {
        const snapshots = keyed(await get(`/v2/stocks/snapshots?${new URLSearchParams({ symbols: TERMINAL_WEI.map(item => item.symbol).join(","), feed: "iex" })}`, true));
        return { kind: "wei", rows: TERMINAL_WEI.map(item => snapshotRow(item.symbol, snapshots[item.symbol], item.label, item.group)), asOf, error: null };
      }
      case "crypto": {
        const snapshots = keyed(await get(`/v1beta3/crypto/us/snapshots?${new URLSearchParams({ symbols: TERMINAL_CRYPTO.join(",") })}`, true));
        return { kind: "crypto", rows: TERMINAL_CRYPTO.map(pair => snapshotRow(pair, snapshots[pair])), asOf, error: null };
      }
      case "gp": {
        if (!chartRanges(request.timeframe).includes(request.range)) return fail(`The ${request.timeframe} chart does not support the ${request.range} range.`);
        const crypto = isCryptoPair(request.symbol);
        const window = chartWindow(request.timeframe, request.range, now);
        const { raw, truncated, feed } = await loadBars(get, request.symbol, crypto, window, now);
        const series = chartSeries(raw, request.timeframe, crypto, window.from);
        if (!series.bars.length) return fail(`No price history is available for ${request.symbol} at ${request.timeframe} over ${request.range}.`);
        return { kind: "gp", symbol: request.symbol, timeframe: request.timeframe, range: request.range, ...series, truncated, feed, asOf, error: null };
      }
      case "bt": {
        // Daily bars adjusted for splits and dividends, plus extra days so the 200-bar average exists at the first tested bar.
        const crypto = isCryptoPair(request.symbol);
        const from = new Date(now);
        from.setUTCFullYear(from.getUTCFullYear() - request.years);
        const window = { alpacaTimeframe: "1Day", daily: true, from, start: new Date(from.getTime() - BACKTEST_WARMUP_DAYS * 86_400_000) };
        const { raw, truncated, feed } = await loadBars(get, request.symbol, crypto, window, now, "all");
        const bars = backtestBars(raw, crypto), fromDay = barDay(from.getTime(), crypto);
        const startIndex = bars.findIndex(bar => bar.t >= fromDay);
        const result = startIndex < 0 ? null : runBacktest(bars, request.rule, { feePct: request.feePct, slippagePct: request.slippagePct }, startIndex, crypto ? 365 : 252);
        if (!result) return fail(`Not enough daily price history for ${request.symbol} to backtest ${request.rule}.`);
        return { kind: "bt", symbol: request.symbol, rule: request.rule, years: request.years, feePct: request.feePct, slippagePct: request.slippagePct, result, truncated, feed, asOf, error: null };
      }
      case "most": {
        const [movers, active] = await Promise.all([
          get("/v1beta1/screener/stocks/movers?top=10", true).catch(() => null),
          get("/v1beta1/screener/stocks/most-actives?by=volume&top=10", true).catch(() => null),
        ]);
        if (!movers && !active) return fail(UNAVAILABLE);
        return { kind: "most", gainers: (movers?.gainers ?? []).map(moverRow), losers: (movers?.losers ?? []).map(moverRow), active: (active?.most_actives ?? []).map(activeRow),
          listAt: movers?.last_updated ?? active?.last_updated ?? null, asOf, error: null };
      }
    }
  } catch (error) {
    const status = (error as { status?: number } | null)?.status;
    // Messages from the Alpaca helper hold only the method, path and status; broker bodies are never read.
    console.error("terminal data failed", request.kind, error instanceof Error ? error.message : "");
    if (status === 404 || status === 422) return fail("symbol" in request && request.symbol ? `${request.symbol} was not found.` : UNAVAILABLE);
    return fail(UNAVAILABLE);
  }
}
