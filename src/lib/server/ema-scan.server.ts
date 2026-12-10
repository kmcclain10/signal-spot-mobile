import { IwmAlpacaError } from "@/lib/server/iwm-alpaca.server";
import { SCAN_TIMEFRAMES, classifyCross, completedBars, etClock, isRegularHours, lookbackStart, needsOpenResample, nextBarClose, resampleFromOpen, isIntraday, type EmaScanSettings, type ScanBar } from "@/lib/ema-cross-scan";
import { TOP_100, TOP_100_NAMES } from "@/lib/scanner-universe";

type Api = { call: (path: string, method?: string, body?: undefined, marketData?: boolean) => Promise<any> };
const BATCH = 50, MAX_PAGES = 40;
// Market bars are public data, so one small per-isolate cache serves every member until the next bar closes.
const cache = new Map<string, { expires: number; bars: Record<string, ScanBar[]> }>();
let sipRealtimeBlocked = false;
// Token bucket for Alpaca's 200 requests/minute free-plan limit.
const bucket = { tokens: 190, at: Date.now() };
async function takeToken(sleep: (ms: number) => Promise<void>) {
  for (;;) {
    const now = Date.now(); bucket.tokens = Math.min(190, bucket.tokens + ((now - bucket.at) / 60000) * 190); bucket.at = now;
    if (bucket.tokens >= 1) { bucket.tokens -= 1; return; }
    await sleep(Math.ceil(((1 - bucket.tokens) / 190) * 60000));
  }
}
const realSleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** Calls Alpaca with backoff on 429 and the delayed-SIP retry when the plan blocks recent SIP data. */
export async function fetchBarsPage(api: Api, params: Record<string, string>, sleep = realSleep): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    await takeToken(sleep);
    const p = { ...params };
    if (sipRealtimeBlocked) p["end"] = new Date(Math.min(Date.parse(p["end"]!), Date.now() - 16 * 60000)).toISOString();
    try { return await api.call(`/v2/stocks/bars?${new URLSearchParams(p)}`, "GET", undefined, true); }
    catch (e) {
      if (e instanceof IwmAlpacaError && e.status === 429 && attempt < 4) { await sleep(500 * 2 ** attempt); continue; }
      if (e instanceof IwmAlpacaError && (e.status === 403 || e.status === 422) && !sipRealtimeBlocked) { sipRealtimeBlocked = true; continue; }
      throw e;
    }
  }
}
export const resetScanState = () => { cache.clear(); sipRealtimeBlocked = false; bucket.tokens = 190; bucket.at = Date.now(); };

/** getCandles: multi-symbol batches, following next_page_token until every bar is returned. */
export async function getCandles(api: Api, symbols: string[], alpacaTf: string, start: Date, end: Date, sleep = realSleep) {
  const key = `${alpacaTf}|${start.toISOString().slice(0, 10)}|${symbols.join(",")}`;
  const hit = cache.get(key);
  if (hit && hit.expires > end.getTime()) return hit.bars;
  const out: Record<string, ScanBar[]> = {};
  for (let i = 0; i < symbols.length; i += BATCH) {
    let token: string | undefined;
    for (let n = 0; n < MAX_PAGES; n++) {
      const r = await fetchBarsPage(api, { symbols: symbols.slice(i, i + BATCH).join(","), timeframe: alpacaTf, start: start.toISOString(), end: end.toISOString(), limit: "10000", adjustment: "all", feed: "sip", sort: "asc", ...(token ? { page_token: token } : {}) }, sleep);
      for (const [sym, bars] of Object.entries(r?.bars ?? {})) (out[sym] ??= []).push(...(bars as ScanBar[]));
      token = r?.next_page_token ?? undefined;
      if (!token) break;
    }
  }
  if (cache.size >= 24) cache.delete(cache.keys().next().value!);
  return cache.set(key, { expires: cacheUntil(alpacaTf, end), bars: out }).get(key)!.bars;
}

/** Cache lasts until the fetched timeframe's next bar closes (capped at 30 minutes; daily/weekly 5 minutes). */
function cacheUntil(alpacaTf: string, end: Date) {
  const tf = (Object.keys(SCAN_TIMEFRAMES) as (keyof typeof SCAN_TIMEFRAMES)[]).find(k => SCAN_TIMEFRAMES[k].alpaca === alpacaTf) ?? "1D";
  return nextBarClose(tf, end);
}
export async function runEmaScan(api: Api, s: EmaScanSettings, now: Date, sleep = realSleep) {
  const symbols = s.universe === "custom" ? [...new Set(s.customSymbols)] : TOP_100.map(([sym]) => sym);
  if (!symbols.length) return { rows: [], scanned: 0, latestBar: null };
  const resample = needsOpenResample(s);
  const alpacaTf = resample ? "30Min" : SCAN_TIMEFRAMES[s.timeframe].alpaca;
  // Historical bars remain available when the market is closed; `now` is only the upper request bound.
  const bars = await getCandles(api, symbols, alpacaTf, lookbackStart(s, now), now, sleep);
  const rows = [];
  let latestBar: string | null = null;
  let latestBarMs = -Infinity;
  for (const sym of symbols) {
    let series: (ScanBar & { end?: string })[] = bars[sym] ?? [];
    if (isIntraday(s.timeframe) && s.session === "rth") series = series.filter(b => isRegularHours(b.t));
    if (resample) series = resampleFromOpen(series, SCAN_TIMEFRAMES[s.timeframe].minutes);
    series = completedBars(series, s.timeframe, now, s.includeLiveBar);
    const last = series[series.length - 1];
    if (last && Date.parse(last.t) > latestBarMs) {
      latestBarMs = Date.parse(last.t);
      latestBar = formatBarTime(last.t);
    }
    const signal = classifyCross(series.map(b => b.c), s);
    if (!signal || !last) continue;
    rows.push({ symbol: sym, name: TOP_100_NAMES.get(sym) ?? sym, ...signal,
      lastBar: formatBarTime(last.t),
      chart: series.slice(-80).map(b => ({ t: b.t, c: b.c })) });
  }
  rows.sort((a, b) => Math.abs(a.gapPct) - Math.abs(b.gapPct));
  return { rows, scanned: symbols.length, latestBar };
}

function formatBarTime(timestamp: string) {
  const et = etClock(timestamp);
  return `${et.date} ${String(Math.floor(et.minutes / 60)).padStart(2, "0")}:${String(et.minutes % 60).padStart(2, "0")}`;
}
