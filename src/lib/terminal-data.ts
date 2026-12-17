/** Client-safe Terminal data contracts and pure mappers from Alpaca payloads. No I/O. */
import { z } from "zod";
import { crossOver, crossUnder } from "./pulse-bots/indicators";
import { BACKTEST_DEFAULT_COSTS, BACKTEST_MAX_COST_PCT, type BacktestBar, type BacktestCosts, type BacktestResult } from "./terminal-backtest";
import { TERMINAL_BACKTEST_RULES, TERMINAL_RANGES, TERMINAL_TIMEFRAMES, parseTerminalCommand, type TerminalBacktestRule, type TerminalExecutableCommand, type TerminalRange, type TerminalTimeframe } from "./terminal-commands";

/** US-listed ETFs used as stand-ins; these are proxies, not the indexes themselves. */
export const TERMINAL_WEI = [
  { symbol: "SPY", label: "S&P 500", group: "US" },
  { symbol: "QQQ", label: "Nasdaq 100", group: "US" },
  { symbol: "DIA", label: "Dow 30", group: "US" },
  { symbol: "IWM", label: "Russell 2000", group: "US" },
  { symbol: "VGK", label: "Europe", group: "WORLD" },
  { symbol: "EWJ", label: "Japan", group: "WORLD" },
  { symbol: "FXI", label: "China large-cap", group: "WORLD" },
  { symbol: "EEM", label: "Emerging markets", group: "WORLD" },
  { symbol: "TLT", label: "20Y+ Treasuries", group: "RATES / COMMODITIES" },
  { symbol: "GLD", label: "Gold", group: "RATES / COMMODITIES" },
  { symbol: "USO", label: "Crude oil", group: "RATES / COMMODITIES" },
  { symbol: "VIXY", label: "VIX short-term futures", group: "RATES / COMMODITIES" },
] as const;
export const TERMINAL_CRYPTO = ["BTC/USD", "ETH/USD", "SOL/USD", "XRP/USD", "DOGE/USD", "AVAX/USD", "LINK/USD", "LTC/USD"] as const;

const symbol = z.string().regex(/^(?:[A-Z]{1,6}(?:\.[A-Z]{1,6})?|[A-Z]{1,6}\/[A-Z]{1,6})$/);
const costPct = z.number().min(0).max(BACKTEST_MAX_COST_PCT);
export const terminalDataRequestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("q"), symbol }),
  z.object({ kind: z.literal("des"), symbol }),
  z.object({ kind: z.literal("fil"), symbol }),
  z.object({ kind: z.literal("n"), symbol: symbol.optional() }),
  z.object({ kind: z.literal("wei") }),
  z.object({ kind: z.literal("most") }),
  z.object({ kind: z.literal("crypto") }),
  z.object({ kind: z.literal("gp"), symbol, timeframe: z.enum(TERMINAL_TIMEFRAMES), range: z.enum(TERMINAL_RANGES) }),
  z.object({ kind: z.literal("bt"), symbol, rule: z.enum(TERMINAL_BACKTEST_RULES), years: z.number().int().min(1).max(10), feePct: costPct, slippagePct: costPct }),
]);
export type TerminalDataRequest = z.infer<typeof terminalDataRequestSchema>;
export type AlpacaTerminalDataRequest = Exclude<TerminalDataRequest, { kind: "fil" }>;

export type TerminalRow = { symbol: string; label: string | null; group: string | null; price: number | null; change: number | null; percent: number | null; at: string | null };
export type TerminalQuote = TerminalRow & { bid: number | null; ask: number | null; bidSize: number | null; askSize: number | null; spread: number | null; open: number | null; high: number | null; low: number | null; previous: number | null; volume: number | null };
export type TerminalAsset = { symbol: string; name: string; exchange: string; assetClass: string; status: string; tradable: boolean; marginable: boolean; shortable: boolean; easyToBorrow: boolean; fractionable: boolean; optionable: boolean };
export type TerminalNewsItem = { id: string; title: string; summary: string; source: string; at: string; url: string; symbols: string[] };
export type TerminalActive = { symbol: string; volume: number | null; trades: number | null };
export type TerminalFiling = { accession: string; date: string; form: string; description: string; url: string };
/** Daily and weekly bars carry a calendar day; intraday bars carry epoch seconds. */
export type TerminalBar = { time: string | number; open: number; high: number; low: number; close: number; volume: number; sma50: number | null; sma200: number | null };
/** `sip` is the consolidated tape (15 minutes behind); `iex` is one exchange. */
export type TerminalFeed = "sip" | "iex" | "crypto";
export type TerminalCross = { time: string | number; kind: "golden" | "death" };
type Meta = { asOf: string; error: string | null };
export type TerminalData = Meta & (
  | { kind: "q"; symbol: string; quote: TerminalQuote | null }
  | { kind: "des"; symbol: string; asset: TerminalAsset | null }
  | { kind: "fil"; symbol: string; cik: string | null; items: TerminalFiling[]; message: string | null }
  | { kind: "n"; symbol: string | null; items: TerminalNewsItem[] }
  | { kind: "wei" | "crypto"; rows: TerminalRow[] }
  | { kind: "gp"; symbol: string; timeframe: TerminalTimeframe; range: TerminalRange; bars: TerminalBar[]; crosses: TerminalCross[]; truncated: boolean; partial: boolean; feed: TerminalFeed }
  | { kind: "bt"; symbol: string; rule: TerminalBacktestRule; years: number; feePct: number; slippagePct: number; result: BacktestResult | null; truncated: boolean; feed: TerminalFeed }
  | { kind: "most"; gainers: TerminalRow[]; losers: TerminalRow[]; active: TerminalActive[]; listAt: string | null }
);

type Raw = Record<string, any> | null | undefined;
export const isCryptoPair = (value: string) => value.includes("/");

/** Maps a parsed command to a data request, or null when a later stage supplies its data. */
export function terminalDataRequest(command: TerminalExecutableCommand, costs: BacktestCosts = BACKTEST_DEFAULT_COSTS): TerminalDataRequest | null {
  switch (command.kind) {
    case "q": case "des": case "fil": return { kind: command.kind, symbol: command.symbol };
    case "n": return command.symbol ? { kind: "n", symbol: command.symbol } : { kind: "n" };
    case "wei": case "most": case "crypto": return { kind: command.kind };
    case "gp": return { kind: "gp", symbol: command.symbol, timeframe: command.args.timeframe, range: command.args.range };
    case "bt": return { kind: "bt", symbol: command.symbol, rule: command.args.rule, years: command.args.years, feePct: costs.feePct, slippagePct: costs.slippagePct };
    default: return null;
  }
}

/** An empty, typed result carrying a customer-safe error for any request. */
export function emptyTerminalData(request: TerminalDataRequest, asOf: string, error: string): TerminalData {
  switch (request.kind) {
    case "q": return { kind: "q", symbol: request.symbol, quote: null, asOf, error };
    case "des": return { kind: "des", symbol: request.symbol, asset: null, asOf, error };
    case "fil": return { kind: "fil", symbol: request.symbol, cik: null, items: [], message: null, asOf, error };
    case "n": return { kind: "n", symbol: request.symbol ?? null, items: [], asOf, error };
    case "most": return { kind: "most", gainers: [], losers: [], active: [], listAt: null, asOf, error };
    case "gp": return { kind: "gp", symbol: request.symbol, timeframe: request.timeframe, range: request.range, bars: [], crosses: [], truncated: false, partial: false, feed: isCryptoPair(request.symbol) ? "crypto" : "iex", asOf, error };
    case "bt": return { kind: "bt", symbol: request.symbol, rule: request.rule, years: request.years, feePct: request.feePct, slippagePct: request.slippagePct, result: null, truncated: false, feed: isCryptoPair(request.symbol) ? "crypto" : "iex", asOf, error };
    default: return { kind: request.kind, rows: [], asOf, error };
  }
}

const positive = (value: unknown) => { const n = Number(value); return value != null && Number.isFinite(n) && n > 0 ? n : null; };
const nonNegative = (value: unknown) => { const n = Number(value); return value != null && Number.isFinite(n) && n >= 0 ? n : null; };
const text = (value: unknown) => typeof value === "string" ? value : "";

/** Last price and change against the prior daily close. Missing values stay null; nothing is estimated. */
export function snapshotRow(symbolName: string, snapshot: Raw, label: string | null = null, group: string | null = null): TerminalRow {
  const price = positive(snapshot?.latestTrade?.p) ?? positive(snapshot?.dailyBar?.c);
  const previous = positive(snapshot?.prevDailyBar?.c);
  const known = price !== null && previous !== null;
  return { symbol: symbolName, label, group, price, change: known ? price - previous : null, percent: known ? (price / previous - 1) * 100 : null, at: text(snapshot?.latestTrade?.t) || text(snapshot?.dailyBar?.t) || null };
}

export function snapshotQuote(symbolName: string, snapshot: Raw): TerminalQuote | null {
  const row = snapshotRow(symbolName, snapshot);
  if (row.price === null) return null;
  const bid = positive(snapshot?.latestQuote?.bp), ask = positive(snapshot?.latestQuote?.ap);
  return { ...row, bid, ask, bidSize: nonNegative(snapshot?.latestQuote?.bs), askSize: nonNegative(snapshot?.latestQuote?.as),
    spread: bid !== null && ask !== null && ask >= bid ? ask - bid : null,
    open: positive(snapshot?.dailyBar?.o), high: positive(snapshot?.dailyBar?.h), low: positive(snapshot?.dailyBar?.l), previous: positive(snapshot?.prevDailyBar?.c), volume: nonNegative(snapshot?.dailyBar?.v) };
}

export function assetDetails(asset: Raw): TerminalAsset | null {
  if (!asset || !text(asset.symbol)) return null;
  return { symbol: text(asset.symbol), name: text(asset.name) || text(asset.symbol), exchange: text(asset.exchange), assetClass: text(asset.class), status: text(asset.status),
    tradable: !!asset.tradable, marginable: !!asset.marginable, shortable: !!asset.shortable, easyToBorrow: !!asset.easy_to_borrow, fractionable: !!asset.fractionable,
    optionable: Array.isArray(asset.attributes) && asset.attributes.includes("has_options") };
}

/** Keeps only headlines with a safe https link; summaries are trimmed plain text. */
export function newsItems(raw: Raw): TerminalNewsItem[] {
  const list: Raw[] = Array.isArray(raw?.news) ? raw.news : [];
  return list.flatMap(item => {
    let url: string | null = null;
    try { const parsed = new URL(text(item?.url)); if (parsed.protocol === "https:") url = parsed.href; } catch { /* dropped below */ }
    const title = text(item?.headline).trim();
    if (!url || !title) return [];
    return [{ id: String(item?.id ?? url), title, summary: text(item?.summary).replace(/<[^>]*>/g, "").trim().slice(0, 240), source: text(item?.source), at: text(item?.created_at), url,
      symbols: (Array.isArray(item?.symbols) ? item.symbols : []).filter((s: unknown): s is string => typeof s === "string").slice(0, 6) }];
  });
}

export function moverRow(raw: Raw): TerminalRow {
  return { symbol: text(raw?.symbol), label: null, group: null, price: positive(raw?.price), change: Number.isFinite(Number(raw?.change)) && raw?.change != null ? Number(raw.change) : null,
    percent: Number.isFinite(Number(raw?.percent_change)) && raw?.percent_change != null ? Number(raw.percent_change) : null, at: null };
}
export function activeRow(raw: Raw): TerminalActive {
  return { symbol: text(raw?.symbol), volume: nonNegative(raw?.volume), trades: nonNegative(raw?.trade_count) };
}

/** Ranges the command grammar accepts for a timeframe; the parser stays the single source of truth. */
export function chartRanges(timeframe: TerminalTimeframe): TerminalRange[] {
  return TERMINAL_RANGES.filter(range => parseTerminalCommand(`SPY GP ${timeframe} ${range}`).kind === "gp");
}

const ALPACA_TIMEFRAME: Record<TerminalTimeframe, string> = { "1D": "1Day", "1W": "1Week", "1H": "1Hour", "15M": "15Min", "5M": "5Min" };
const RANGE_MONTHS: Record<TerminalRange, number> = { "1M": 1, "6M": 6, "1Y": 12, "2Y": 24, "5Y": 60, "10Y": 120 };
/** Extra calendar days requested before the range so the 200-bar average exists at its first visible bar. */
const WARMUP_DAYS: Record<TerminalTimeframe, number> = { "1D": 320, "1W": 1500, "1H": 60, "15M": 21, "5M": 10 };

/** `from` is the first visible moment; `start` reaches further back only to warm up the averages. */
export function chartWindow(timeframe: TerminalTimeframe, range: TerminalRange, now: Date) {
  const from = new Date(now);
  from.setUTCMonth(from.getUTCMonth() - RANGE_MONTHS[range]);
  return { alpacaTimeframe: ALPACA_TIMEFRAME[timeframe], daily: timeframe === "1D" || timeframe === "1W", from, start: new Date(from.getTime() - WARMUP_DAYS[timeframe] * 86_400_000) };
}

/** Simple moving average; NaN until `length` values exist, so nothing is drawn early. */
export function sma(values: number[], length: number): number[] {
  let sum = 0;
  return values.map((value, i) => {
    sum += value;
    if (i >= length) sum -= values[i - length];
    return i >= length - 1 ? sum / length : NaN;
  });
}

const etDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
const finite = (value: number) => Number.isFinite(value) ? value : null;

/** Maps provider bars to chart bars with SMA 50/200 and their crosses, then trims the warm-up bars before `from`. `partial` flags history shorter than the range. */
export function chartSeries(raw: Raw[], timeframe: TerminalTimeframe, crypto: boolean, from: Date): { bars: TerminalBar[]; crosses: TerminalCross[]; partial: boolean } {
  const daily = timeframe === "1D" || timeframe === "1W";
  const rows: { ms: number; bar: Omit<TerminalBar, "sma50" | "sma200"> }[] = [];
  for (const item of raw) {
    const ms = Date.parse(text(item?.t));
    const open = positive(item?.o), high = positive(item?.h), low = positive(item?.l), close = positive(item?.c);
    if (!Number.isFinite(ms) || open === null || high === null || low === null || close === null) continue;
    if (rows.length && ms <= rows[rows.length - 1].ms) continue; // the chart needs strictly ascending bars
    // Stock sessions are dated in New York; crypto days run on UTC.
    const time = daily ? (crypto ? new Date(ms).toISOString().slice(0, 10) : etDay.format(ms)) : Math.floor(ms / 1000);
    rows.push({ ms, bar: { time, open, high, low, close, volume: nonNegative(item?.v) ?? 0 } });
  }
  const closes = rows.map(row => row.bar.close);
  const fast = sma(closes, 50), slow = sma(closes, 200);
  const bars: TerminalBar[] = [], crosses: TerminalCross[] = [];
  rows.forEach((row, i) => {
    if (row.ms < from.getTime()) return;
    bars.push({ ...row.bar, sma50: finite(fast[i]), sma200: finite(slow[i]) });
    if (crossOver(fast, slow, i)) crosses.push({ time: row.bar.time, kind: "golden" });
    else if (crossUnder(fast, slow, i)) crosses.push({ time: row.bar.time, kind: "death" });
  });
  // No bar before the range means the source's history begins inside it.
  return { bars, crosses, partial: rows.length > 0 && rows[0].ms >= from.getTime() };
}

/** The calendar day a daily bar belongs to: New York for stocks, UTC for crypto. */
export const barDay = (ms: number, crypto: boolean) => crypto ? new Date(ms).toISOString().slice(0, 10) : etDay.format(ms);

/** Valid daily bars for the backtester, strictly ascending and stamped with their calendar day. */
export function backtestBars(raw: Raw[], crypto: boolean): BacktestBar[] {
  const bars: BacktestBar[] = [];
  for (const item of raw) {
    const ms = Date.parse(text(item?.t));
    const o = positive(item?.o), h = positive(item?.h), l = positive(item?.l), c = positive(item?.c);
    if (!Number.isFinite(ms) || o === null || h === null || l === null || c === null) continue;
    const t = barDay(ms, crypto);
    if (bars.length && t <= bars[bars.length - 1].t) continue;
    bars.push({ t, o, h, l, c });
  }
  return bars;
}
