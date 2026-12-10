import { z } from "zod";
import { quoteSymbol } from "@/lib/explore-rules";

/** Pure EMA Crossover Scan math: no I/O, shared by the server scan and tests. */
export type ScanBar = { t: string; o: number; h: number; l: number; c: number; v: number };
export const SCAN_TIMEFRAMES = {
  "1m": { alpaca: "1Min", minutes: 1 }, "5m": { alpaca: "5Min", minutes: 5 }, "15m": { alpaca: "15Min", minutes: 15 },
  "30m": { alpaca: "30Min", minutes: 30 }, "1h": { alpaca: "1Hour", minutes: 60 }, "2h": { alpaca: "2Hour", minutes: 120 },
  "4h": { alpaca: "4Hour", minutes: 240 }, "1D": { alpaca: "1Day", minutes: 1440 }, "1W": { alpaca: "1Week", minutes: 10080 },
} as const;
export type ScanTimeframe = keyof typeof SCAN_TIMEFRAMES;
export const QUICK_FILTERS = ["all", "bull-cross", "bear-cross", "coiling"] as const;
export type QuickFilter = (typeof QUICK_FILTERS)[number];

export const emaScanSettingsSchema = z.object({
  timeframe: z.enum(Object.keys(SCAN_TIMEFRAMES) as [ScanTimeframe, ...ScanTimeframe[]]).default("1h"),
  fast: z.number().int().min(2).max(200).default(9),
  slow: z.number().int().min(3).max(400).default(20),
  gapPct: z.number().min(0.01).max(10).default(0.3),
  converging: z.number().int().min(1).max(20).default(3),
  recent: z.number().int().min(1).max(20).default(2),
  direction: z.enum(["all", "bullish", "bearish"]).default("all"),
  session: z.enum(["rth", "extended"]).default("rth"),
  alignment: z.enum(["open", "clock"]).default("open"),
  universe: z.enum(["top100", "custom"]).default("top100"),
  customSymbols: z.array(quoteSymbol).max(100).default([]),
  includeLiveBar: z.boolean().default(false),
  autoRefresh: z.boolean().default(false),
}).refine(s => s.fast < s.slow, { message: "Fast EMA must be shorter than slow EMA", path: ["fast"] });
export type EmaScanSettings = z.infer<typeof emaScanSettingsSchema>;
export const defaultEmaScanSettings = (): EmaScanSettings => emaScanSettingsSchema.parse({});
/** Saved settings that no longer validate fall back to defaults instead of breaking the page. */
export function parseSavedSettings(raw: unknown): EmaScanSettings {
  const r = emaScanSettingsSchema.safeParse(raw ?? {});
  return r.success ? r.data : defaultEmaScanSettings();
}

/** TradingView-style EMA: alpha = 2/(len+1), seeded from the first value (pandas ewm adjust=False). */
export function ema(values: number[], len: number): number[] {
  const alpha = 2 / (len + 1); const out: number[] = [];
  values.forEach((v, i) => out.push(i === 0 ? v : alpha * v + (1 - alpha) * (out[i - 1] ?? v)));
  return out;
}

const etFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export function etClock(ts: string | Date) {
  const p: Record<string, string> = {};
  for (const part of etFmt.formatToParts(new Date(ts))) p[part.type] = part.value;
  return { date: `${p["year"]}-${p["month"]}-${p["day"]}`, minutes: Number(p["hour"]) * 60 + Number(p["minute"]) };
}
const OPEN = 570, CLOSE = 960; // 09:30 and 16:00 ET
export const isRegularHours = (ts: string) => { const m = etClock(ts).minutes; return m >= OPEN && m < CLOSE; };
export const isIntraday = (tf: ScanTimeframe) => SCAN_TIMEFRAMES[tf].minutes < 1440;
/** 1h/2h/4h need resampling from 30-minute bars to anchor at 09:30 ET like TradingView. */
export const needsOpenResample = (s: Pick<EmaScanSettings, "timeframe" | "alignment" | "session">) =>
  s.alignment === "open" && s.session === "rth" && SCAN_TIMEFRAMES[s.timeframe].minutes >= 60 && isIntraday(s.timeframe);

/** Groups regular-hours bars into buckets anchored at 09:30 ET; the last bucket of a day ends at 16:00. */
export function resampleFromOpen(bars: ScanBar[], minutes: number): (ScanBar & { end: string })[] {
  const out: (ScanBar & { end: string })[] = []; let key = "";
  for (const b of bars) {
    const { date, minutes: m } = etClock(b.t);
    if (m < OPEN || m >= CLOSE) continue;
    const idx = Math.floor((m - OPEN) / minutes), k = `${date}#${idx}`;
    const last = out[out.length - 1];
    if (k === key && last) { last.h = Math.max(last.h, b.h); last.l = Math.min(last.l, b.l); last.c = b.c; last.v += b.v; continue; }
    key = k;
    const startMs = Date.parse(b.t) - (m - OPEN - idx * minutes) * 60000;
    const endMs = Math.min(startMs + minutes * 60000, startMs + (CLOSE - OPEN - idx * minutes) * 60000);
    out.push({ t: new Date(startMs).toISOString(), o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, end: new Date(endMs).toISOString() });
  }
  return out;
}

/** Drops the still-forming bar unless the member asked to include it. */
export function completedBars<T extends ScanBar & { end?: string }>(bars: T[], tf: ScanTimeframe, now: Date, includeLive: boolean): T[] {
  if (includeLive || !bars.length) return bars;
  const last = bars[bars.length - 1]!;
  let end: number;
  if (last.end) end = Date.parse(last.end);
  else if (isIntraday(tf)) end = Date.parse(last.t) + SCAN_TIMEFRAMES[tf].minutes * 60000;
  else {
    const today = etClock(now), barDay = etClock(last.t).date;
    const forming = tf === "1D" ? barDay === today.date && today.minutes < CLOSE : Date.parse(last.t) + 7 * 86400000 > now.getTime();
    return forming ? bars.slice(0, -1) : bars;
  }
  return end > now.getTime() ? bars.slice(0, -1) : bars;
}

export type ScanStatus = "crossed-up" | "crossed-down" | "near-bullish" | "near-bearish";
export type ScanSignal = { status: ScanStatus; fast: number; slow: number; diff: number; gapPct: number; price: number; barsSinceCross: number | null };
/** Classifies one ticker's closes, or null when it is neither near nor freshly crossed. */
export function classifyCross(closes: number[], s: Pick<EmaScanSettings, "fast" | "slow" | "gapPct" | "converging" | "recent">): ScanSignal | null {
  if (closes.length < s.slow + 2) return null;
  const f = ema(closes, s.fast), sl = ema(closes, s.slow);
  const diff = f.map((v, i) => v - (sl[i] ?? v));
  const n = diff.length, d = diff[n - 1]!, price = closes[n - 1]!;
  if (!(price > 0)) return null;
  const base = { fast: f[n - 1]!, slow: sl[n - 1]!, diff: d, gapPct: (d / price) * 100, price };
  for (let k = 0; k < s.recent && n - 2 - k >= 0; k++) {
    const after = diff[n - 1 - k]!, before = diff[n - 2 - k]!;
    if (Math.sign(after) !== Math.sign(before) && after !== 0 && Math.sign(d) === Math.sign(after))
      return { ...base, status: d > 0 ? "crossed-up" : "crossed-down", barsSinceCross: k };
  }
  if (Math.abs(base.gapPct) > s.gapPct || d === 0 || n - 1 - s.converging < 0) return null;
  for (let k = 0; k < s.converging; k++) if (!(Math.abs(diff[n - 1 - k]!) < Math.abs(diff[n - 2 - k]!))) return null;
  return { ...base, status: d < 0 ? "near-bullish" : "near-bearish", barsSinceCross: null };
}
export const isBullish = (s: ScanStatus) => s === "crossed-up" || s === "near-bullish";
export function matchesFilters(status: ScanStatus, direction: EmaScanSettings["direction"], quick: QuickFilter) {
  if (direction === "bullish" && !isBullish(status)) return false;
  if (direction === "bearish" && isBullish(status)) return false;
  if (quick === "bull-cross") return status === "crossed-up";
  if (quick === "bear-cross") return status === "crossed-down";
  if (quick === "coiling") return status === "near-bullish" || status === "near-bearish";
  return true;
}
export const STATUS_LABEL: Record<ScanStatus, string> = { "crossed-up": "Crossed Up (bullish)", "crossed-down": "Crossed Down (bearish)", "near-bullish": "Near Bullish Cross", "near-bearish": "Near Bearish Cross" };

/** Calendar start date that yields at least max(150, slow×5) completed bars, with weekend/holiday buffer. */
export function lookbackStart(s: Pick<EmaScanSettings, "timeframe" | "slow" | "session">, now: Date): Date {
  const need = Math.max(150, s.slow * 5), tf = SCAN_TIMEFRAMES[s.timeframe];
  let days: number;
  if (s.timeframe === "1W") days = need * 7 + 21;
  else if (s.timeframe === "1D") days = Math.ceil(need * 1.5) + 10;
  else { const perDay = Math.max(1, Math.floor((s.session === "rth" ? 390 : 960) / tf.minutes)); days = Math.ceil((need / perDay) * 1.5) + 4; }
  return new Date(now.getTime() - days * 86400000);
}
/** When the cached bars for a timeframe stop being current: the next bar boundary on the clock. */
export function nextBarClose(tf: ScanTimeframe, now: Date): number {
  const m = isIntraday(tf) ? Math.min(SCAN_TIMEFRAMES[tf].minutes, 30) : 5;
  const step = m * 60000; return Math.floor(now.getTime() / step) * step + step;
}
export function toCsv(rows: { symbol: string; name: string; price: number; fast: number; slow: number; gapPct: number; status: ScanStatus; barsSinceCross: number | null; lastBar: string }[], tf: string) {
  const esc = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const head = "Ticker,Company,Price,Fast EMA,Slow EMA,Gap %,Status,Bars since cross,Timeframe,Last bar (ET)";
  return [head, ...rows.map(r => [r.symbol, esc(r.name), r.price.toFixed(2), r.fast.toFixed(2), r.slow.toFixed(2), r.gapPct.toFixed(3), STATUS_LABEL[r.status], r.barsSinceCross ?? "", tf, r.lastBar].join(","))].join("\n");
}
