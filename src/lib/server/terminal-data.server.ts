import { TERMINAL_CRYPTO, TERMINAL_WEI, activeRow, assetDetails, emptyTerminalData, isCryptoPair, moverRow, newsItems, snapshotQuote, snapshotRow, type TerminalData, type TerminalDataRequest } from "@/lib/terminal-data";

/** Read-only fetcher: the Terminal is only ever handed GET access, so it cannot submit or cancel orders. */
export type TerminalGet = (path: string, marketData: boolean) => Promise<any>;
const UNAVAILABLE = "Market data is unavailable right now. Try again in a minute.";
const keyed = (result: any) => (result?.snapshots ?? result ?? {}) as Record<string, any>;

export async function loadTerminalData(get: TerminalGet, request: TerminalDataRequest, now: Date): Promise<TerminalData> {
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
