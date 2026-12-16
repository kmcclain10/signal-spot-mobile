/** Client-safe Terminal data contracts and pure mappers from Alpaca payloads. No I/O. */
import { z } from "zod";
import type { TerminalExecutableCommand } from "./terminal-commands";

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
export const terminalDataRequestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("q"), symbol }),
  z.object({ kind: z.literal("des"), symbol }),
  z.object({ kind: z.literal("n"), symbol: symbol.optional() }),
  z.object({ kind: z.literal("wei") }),
  z.object({ kind: z.literal("most") }),
  z.object({ kind: z.literal("crypto") }),
]);
export type TerminalDataRequest = z.infer<typeof terminalDataRequestSchema>;

export type TerminalRow = { symbol: string; label: string | null; group: string | null; price: number | null; change: number | null; percent: number | null; at: string | null };
export type TerminalQuote = TerminalRow & { bid: number | null; ask: number | null; bidSize: number | null; askSize: number | null; spread: number | null; open: number | null; high: number | null; low: number | null; previous: number | null; volume: number | null };
export type TerminalAsset = { symbol: string; name: string; exchange: string; assetClass: string; status: string; tradable: boolean; marginable: boolean; shortable: boolean; easyToBorrow: boolean; fractionable: boolean; optionable: boolean };
export type TerminalNewsItem = { id: string; title: string; summary: string; source: string; at: string; url: string; symbols: string[] };
export type TerminalActive = { symbol: string; volume: number | null; trades: number | null };
type Meta = { asOf: string; error: string | null };
export type TerminalData = Meta & (
  | { kind: "q"; symbol: string; quote: TerminalQuote | null }
  | { kind: "des"; symbol: string; asset: TerminalAsset | null }
  | { kind: "n"; symbol: string | null; items: TerminalNewsItem[] }
  | { kind: "wei" | "crypto"; rows: TerminalRow[] }
  | { kind: "most"; gainers: TerminalRow[]; losers: TerminalRow[]; active: TerminalActive[]; listAt: string | null }
);

type Raw = Record<string, any> | null | undefined;
export const isCryptoPair = (value: string) => value.includes("/");

/** Maps a parsed command to a Stage 3 data request, or null when a later stage supplies its data. */
export function terminalDataRequest(command: TerminalExecutableCommand): TerminalDataRequest | null {
  switch (command.kind) {
    case "q": case "des": return { kind: command.kind, symbol: command.symbol };
    case "n": return command.symbol ? { kind: "n", symbol: command.symbol } : { kind: "n" };
    case "wei": case "most": case "crypto": return { kind: command.kind };
    default: return null;
  }
}

/** An empty, typed result carrying a customer-safe error for any request. */
export function emptyTerminalData(request: TerminalDataRequest, asOf: string, error: string): TerminalData {
  switch (request.kind) {
    case "q": return { kind: "q", symbol: request.symbol, quote: null, asOf, error };
    case "des": return { kind: "des", symbol: request.symbol, asset: null, asOf, error };
    case "n": return { kind: "n", symbol: request.symbol ?? null, items: [], asOf, error };
    case "most": return { kind: "most", gainers: [], losers: [], active: [], listAt: null, asOf, error };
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
