import { TERMINAL_WEI, emptyTerminalData, isCryptoPair, type TerminalData, type TerminalFiling } from "@/lib/terminal-data";

type Raw = Record<string, any> | null | undefined;
export type TerminalSecFetch = (url: string) => Promise<any>;
export type TerminalCacheEntry = { payload: unknown; expiresAt: string };
export type TerminalCache = {
  get: (key: string) => Promise<TerminalCacheEntry | null>;
  set: (key: string, payload: unknown, expiresAt: string) => Promise<void>;
};

const TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";
const SUBMISSIONS_URL = "https://data.sec.gov/submissions";
const TICKER_TTL_MS = 24 * 60 * 60_000;
const SUBMISSION_TTL_MS = 60 * 60_000;
const NO_FILINGS = "NO SEC FILINGS FOR THIS SYMBOL";
// Alpaca does not identify every ETF consistently. These Terminal-supported funds are excluded explicitly.
const ETF_SYMBOLS = new Set([
  ...TERMINAL_WEI.map(item => item.symbol),
  "VOO", "VTI", "VEA", "VWO", "BND", "AGG", "LQD", "HYG", "SLV", "VNQ",
  "XLK", "XLF", "XLE", "XLV", "XLI", "XLP", "XLY", "XLU", "XLB", "XLRE",
]);

/** SEC requires a ten-digit, zero-padded CIK in submission URLs. */
export function padCik(value: string | number): string {
  const digits = String(value);
  if (!/^\d{1,10}$/.test(digits)) throw new Error("Invalid SEC CIK");
  return digits.padStart(10, "0");
}

/** Uses durable public-data caching; an unavailable cache never blocks a fresh provider read. */
export async function cachedJson<T>(cache: TerminalCache, key: string, ttlMs: number, now: Date, load: () => Promise<T>): Promise<T> {
  try {
    const hit = await cache.get(key);
    if (hit && Date.parse(hit.expiresAt) > now.getTime()) return hit.payload as T;
  } catch { /* A cache failure falls through to the official source. */ }
  const payload = await load();
  try { await cache.set(key, payload, new Date(now.getTime() + ttlMs).toISOString()); } catch { /* Fresh data is still usable. */ }
  return payload;
}

/** Service-only database cache shared by isolates without retaining provider data in server memory. */
export function databaseTerminalCache(db: any): TerminalCache {
  return {
    async get(key) {
      const { data, error } = await db.from("terminal_public_cache").select("payload,expires_at").eq("key", key).maybeSingle();
      if (error) throw error;
      return data ? { payload: data.payload, expiresAt: data.expires_at } : null;
    },
    async set(key, payload, expiresAt) {
      const { error } = await db.from("terminal_public_cache").upsert({ key, payload, expires_at: expiresAt });
      if (error) throw error;
    },
  };
}

export function filingItems(raw: Raw, cik: string): TerminalFiling[] {
  const recent = raw?.filings?.recent;
  if (!recent || !Array.isArray(recent.accessionNumber)) return [];
  return recent.accessionNumber.slice(0, 20).flatMap((value: unknown, index: number) => {
    const accession = typeof value === "string" ? value : "";
    const form = typeof recent.form?.[index] === "string" ? recent.form[index].trim().slice(0, 30) : "";
    const date = typeof recent.filingDate?.[index] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(recent.filingDate[index]) ? recent.filingDate[index] : "";
    if (!/^\d{10}-\d{2}-\d{6}$/.test(accession) || !form || !date) return [];
    const description = typeof recent.primaryDocDescription?.[index] === "string" && recent.primaryDocDescription[index].trim()
      ? recent.primaryDocDescription[index].trim().slice(0, 240)
      : typeof recent.primaryDocument?.[index] === "string" ? recent.primaryDocument[index].slice(0, 240) : form;
    const path = accession.replaceAll("-", "");
    return [{ accession, date, form, description, url: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${path}/${accession}-index.htm` }];
  });
}

/** Maps a ticker to SEC submissions and returns only the latest 20 official filing-index links. */
export async function loadTerminalFilings(cache: TerminalCache, fetchSec: TerminalSecFetch, symbol: string, now: Date): Promise<TerminalData> {
  const asOf = now.toISOString();
  const fail = () => emptyTerminalData({ kind: "fil", symbol }, asOf, "SEC filings are unavailable right now. Try again later.");
  if (isCryptoPair(symbol) || ETF_SYMBOLS.has(symbol)) {
    return { kind: "fil", symbol, cik: null, items: [], message: NO_FILINGS, asOf, error: null };
  }
  try {
    const tickers = await cachedJson<Raw[]>(cache, "sec:company-tickers", TICKER_TTL_MS, now, async () => {
      const raw = await fetchSec(TICKERS_URL);
      return Array.isArray(raw) ? raw : Object.values(raw ?? {});
    });
    const match = tickers.find(item => typeof item?.ticker === "string" && item.ticker.toUpperCase() === symbol);
    if (!match || match.cik_str == null) return { kind: "fil", symbol, cik: null, items: [], message: NO_FILINGS, asOf, error: null };
    const cik = padCik(match.cik_str);
    const submissions = await cachedJson<Raw>(cache, `sec:submissions:${cik}`, SUBMISSION_TTL_MS, now, () => fetchSec(`${SUBMISSIONS_URL}/CIK${cik}.json`));
    return { kind: "fil", symbol, cik, items: filingItems(submissions, cik), message: null, asOf, error: null };
  } catch (error) {
    console.error("Terminal SEC filings failed", symbol, error instanceof Error ? error.message : "");
    return fail();
  }
}

let secQueue: Promise<void> = Promise.resolve();
let secLastRequest = 0;
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** SEC requests carry the confirmed contact identity and share a per-isolate queue below 10 requests/second. */
export function createSecFetcher(fetchImpl: typeof fetch = fetch): TerminalSecFetch {
  return url => {
    const run = secQueue.then(async () => {
      const remaining = 110 - (Date.now() - secLastRequest);
      if (remaining > 0) await wait(remaining);
      secLastRequest = Date.now();
      const response = await fetchImpl(url, {
        headers: { "User-Agent": "TheSignalSpot support@thesignalspot.com", Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`SEC GET failed (${response.status})`);
      }
      return response.json();
    });
    secQueue = run.then(() => undefined, () => undefined);
    return run;
  };
}
