// Pure rules for the Grok-gated bot engine: no network, no database. The deterministic caps live in risk-guard.ts.
// A model answer can only skip or shrink a trade; anything malformed is rejected, never repaired into an approval.
import { z } from 'zod';
import { crossOver, crossUnder, ema, etParts, ok, type Bar } from '@/lib/pulse-bots/indicators';
import type { Direction } from '@/lib/risk-guard';

export const GROK_REGIME_MODEL = 'grok-4.7';
export const GROK_GATE_MODEL = 'grok-4.3';
export const GATE_TIMEOUT_MS = 15000;

/** Intraday strategies the engine scans, with their chart interval in minutes. Daily rsi2 and donchian are not scanned intraday. */
export const ENGINE_STRATEGIES = {
  orb: 5, vwap_reclaim: 5, ema_9_20: 5, scalpers: 5,
  ema_pullback: 15, ttm_squeeze: 15, macd_cross: 15, band_bounce: 15, supertrend: 15,
} as const;
export type EngineStrategy = keyof typeof ENGINE_STRATEGIES;
export const ENGINE_STRATEGY_IDS = Object.keys(ENGINE_STRATEGIES) as EngineStrategy[];

/** Strategies switched on in bot_settings.enabled_strategies; only an explicit true counts. */
export function enabledEngineStrategies(enabled: unknown): EngineStrategy[] {
  const map = enabled && typeof enabled === 'object' ? enabled as Record<string, unknown> : {};
  return ENGINE_STRATEGY_IDS.filter(id => map[id] === true);
}
const SYMBOL = /^[A-Z]{1,6}$/;
/** Scan list: the saved universe, with IWM only when its toggle is on. Capped at 15 symbols. */
export function engineUniverse(universe: unknown, iwmEnabled: unknown): string[] {
  const list = (Array.isArray(universe) ? universe : []).map(s => String(s).toUpperCase()).filter(s => SYMBOL.test(s) && s !== 'IWM');
  if (iwmEnabled === true) list.push('IWM');
  return [...new Set(list)].slice(0, 15);
}

// ---------- 9/20 EMA cross (5-minute) ----------
export const EMA_MIN_SEPARATION = 0.0005; // 5 basis points of price
/** Newest closed bar only: 9 EMA crosses the 20 EMA with at least 5 bps separation, during regular hours. */
export function ema920Signal(bars: Bar[]): { direction: Direction; reason: string } | null {
  if (bars.length < 40) return null;
  const closes = bars.map(b => Number(b.c));
  if (!closes.every(c => Number.isFinite(c) && c > 0)) return null;
  const i = bars.length - 1, fast = ema(closes, 9), slow = ema(closes, 20), minutes = etParts(bars[i].t).minutes;
  if (!ok(fast[i], slow[i], fast[i - 1], slow[i - 1]) || minutes < 570 || minutes >= 960) return null;
  const separation = Math.abs(fast[i] - slow[i]) / closes[i];
  if (separation < EMA_MIN_SEPARATION) return null;
  const bps = (separation * 10000).toFixed(1);
  if (crossOver(fast, slow, i)) return { direction: 'CALL', reason: `9 EMA crossed above the 20 EMA (${bps} bps apart)` };
  if (crossUnder(fast, slow, i)) return { direction: 'PUT', reason: `9 EMA crossed below the 20 EMA (${bps} bps apart)` };
  return null;
}

// ---------- Model answers ----------
/** Reads one JSON object from a model reply; tolerates a ```json fence, nothing else. */
export function parseJsonObject(text: unknown): Record<string, unknown> | null {
  if (typeof text !== 'string') return null;
  const body = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { const value = JSON.parse(body); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; } catch { return null; }
}
const unit = (value: number) => Math.min(1, Math.max(0, value));
const regimeSchema = z.object({
  regime: z.enum(['trend', 'chop', 'event_heavy']), bias: z.enum(['bullish', 'bearish', 'neutral']),
  volatility_regime: z.enum(['low', 'normal', 'elevated']), catalysts: z.array(z.string().max(300)).max(12),
  risk_notes: z.string().max(2000), allowed_strategies: z.array(z.string()).max(30), size_bias: z.number().finite(),
});
export type Regime = z.infer<typeof regimeSchema>;
/** Strict regime read. Unknown strategy ids are dropped and size_bias is clamped to 0..1, so it can never enlarge a trade. */
export function parseRegime(text: unknown): Regime | null {
  const parsed = regimeSchema.safeParse(parseJsonObject(text));
  if (!parsed.success) return null;
  const known = new Set<string>(ENGINE_STRATEGY_IDS);
  return { ...parsed.data, allowed_strategies: [...new Set(parsed.data.allowed_strategies.filter(id => known.has(id)))], size_bias: unit(parsed.data.size_bias) };
}
const decisionSchema = z.object({
  decision: z.enum(['APPROVE', 'SKIP', 'REDUCE']), confidence: z.number().finite(), size_mult: z.number().finite(),
  rationale: z.string().max(600), risk_flags: z.array(z.string().max(80)).max(12),
});
export type GateDecision = z.infer<typeof decisionSchema>;
export function parseDecision(text: unknown): GateDecision | null {
  const parsed = decisionSchema.safeParse(parseJsonObject(text));
  if (!parsed.success) return null;
  return { ...parsed.data, confidence: unit(parsed.data.confidence), size_mult: unit(parsed.data.size_mult) };
}
/** Used on a timeout, HTTP error or invalid answer. 'skip' (the default) never trades; 'proceed' is the owner's explicit choice. */
export function fallbackDecision(onLlmError: unknown, detail: string): GateDecision {
  const proceed = onLlmError === 'proceed';
  return { decision: proceed ? 'APPROVE' : 'SKIP', confidence: 0, size_mult: proceed ? 1 : 0, rationale: `Grok was unavailable (${detail}); ${proceed ? 'proceeding' : 'skipped'} per your setting.`, risk_flags: ['llm_error'] };
}
/** Size multiplier handed to the risk guard: never above 1, and 0 for a skip. */
export function gateSizeMult(decision: GateDecision, regimeSizeBias?: number | null): number {
  if (decision.decision === 'SKIP') return 0;
  const own = decision.decision === 'REDUCE' ? decision.size_mult : 1;
  const bias = regimeSizeBias == null || !Number.isFinite(Number(regimeSizeBias)) ? 1 : unit(Number(regimeSizeBias));
  return unit(own * bias);
}
/** xAI reports the billed cost in ticks (1 USD = 10^10 ticks). Null when the provider did not report it; never estimated. */
export function grokCostUsd(usage: unknown): number | null {
  const ticks = Number((usage as Record<string, unknown> | null | undefined)?.cost_in_usd_ticks);
  return Number.isFinite(ticks) && ticks >= 0 ? Math.round(ticks / 1e4) / 1e6 : null;
}

// ---------- Exits ----------
export const TAKE_PROFIT_PCT = 40, STOP_LOSS_PCT = -30, TRAIL_START_PCT = 25, TRAIL_GIVEBACK_PCT = 10;
/** Option premium exits: +40% target, -30% stop, and once the gain has reached +25% a 10-point giveback from the best gain. */
export function exitRule(pnlPct: number, previousPeakPct: number | null | undefined): { reason: 'take_profit' | 'stop_loss' | 'trailing_stop' | null; peakPct: number } {
  const prior = Number(previousPeakPct), peakPct = Math.max(Number.isFinite(prior) ? prior : -Infinity, pnlPct);
  if (pnlPct >= TAKE_PROFIT_PCT) return { reason: 'take_profit', peakPct };
  if (pnlPct <= STOP_LOSS_PCT) return { reason: 'stop_loss', peakPct };
  if (peakPct >= TRAIL_START_PCT && pnlPct <= peakPct - TRAIL_GIVEBACK_PCT) return { reason: 'trailing_stop', peakPct };
  return { reason: null, peakPct };
}
const hhmm = (text: unknown, fallback: number) => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(text ?? '')); return m ? Number(m[1]) * 60 + Number(m[2]) : fallback; };
/** Minutes (ET) for the entry cutoff and flatten, never later than 60 and 15 minutes before the broker's close. */
export function sessionCutoffs(settings: { entry_cutoff_et?: unknown; flatten_time_et?: unknown }, closeMinutes: number) {
  return { entryCutoff: Math.min(hhmm(settings.entry_cutoff_et, 900), closeMinutes - 60), flattenAt: Math.min(hhmm(settings.flatten_time_et, 945), closeMinutes - 15) };
}

// ---------- Post-close ----------
export type LedgerRow = { track: string; pnl_usd: number | null; closed_at: string | null };
export function trackStats(rows: LedgerRow[], track: 'raw' | 'grok_filtered') {
  const closed = rows.filter(r => r.track === track && r.closed_at && r.pnl_usd != null);
  const wins = closed.filter(r => Number(r.pnl_usd) > 0).length;
  return { signals: rows.filter(r => r.track === track).length, closed: closed.length, wins, winRatePct: closed.length ? Math.round(wins / closed.length * 1000) / 10 : null, netPnlUsd: Math.round(closed.reduce((s, r) => s + Number(r.pnl_usd), 0) * 100) / 100 };
}
