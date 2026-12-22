import { z } from 'zod';
import { PLAYBOOK, strategyLabel } from './strategy-platform';
import { CORE_SCAN_SYMBOLS } from './alert-preferences';

/** Public homepage summary of real scanner alerts. Pure: no network or database access. */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const snapshotSchema = z.object({
  session_date: day,
  alert_count: z.number().int().nonnegative(),
  strategy_id: z.string().min(1),
  symbol: z.string().min(1),
  featured: z.object({
    side: z.enum(['long', 'short']),
    bar_time: z.string(),
    created_at: z.string(),
    price: z.number().positive(),
    reason: z.string(),
    timeframe_min: z.number().int().positive(),
    session_date: day,
  }).nullable().optional(),
  teaser_symbols: z.array(z.string()).max(4),
});

export type PublicSignals = {
  today: string; sessionDate: string; alertCount: number; otherCount: number;
  strategyId: string; strategyName: string; symbol: string; teaserSymbols: string[];
  featured: null | { direction: 'CALL' | 'PUT'; price: number; reason: string; triggeredAt: string; sessionDate: string; timeframeMin: number };
};

const etDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
const etClock = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
const dayName = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });

export const etDate = (now: Date) => etDay.format(now);
export const etTime = (iso: string) => `${etClock.format(new Date(iso))} ET`;
/** "today" for the current Eastern date, otherwise a dated label such as "Fri, Dec 18". */
export const sessionLabel = (date: string, today: string) => date === today ? 'today' : dayName.format(new Date(`${date}T12:00:00Z`));

/** Nothing is estimated: an invalid or empty snapshot yields null and the page shows no live figures. */
export function mapPublicSignals(raw: unknown, now: Date): PublicSignals | null {
  const parsed = snapshotSchema.safeParse(raw);
  if (!parsed.success) return null;
  const s = parsed.data, f = s.featured ?? null;
  const barEnd = f ? Date.parse(f.bar_time) + f.timeframe_min * 60000 : NaN;
  if (f && Number.isNaN(barEnd)) return null;
  const featured = f ? {
    direction: f.side === 'long' ? 'CALL' as const : 'PUT' as const,
    price: f.price, reason: f.reason, sessionDate: f.session_date, timeframeMin: f.timeframe_min,
    // Intraday alerts trigger when their candle closes; daily ones when the scan recorded them.
    triggeredAt: f.timeframe_min >= 1440 ? f.created_at : new Date(barEnd).toISOString(),
  } : null;
  const shown = featured && featured.sessionDate === s.session_date ? 1 : 0;
  return {
    today: etDate(now), sessionDate: s.session_date, alertCount: s.alert_count,
    otherCount: Math.max(0, s.alert_count - shown),
    strategyId: s.strategy_id, strategyName: strategyLabel(s.strategy_id), symbol: s.symbol,
    teaserSymbols: s.teaser_symbols, featured,
  };
}

/** Staff may feature any published strategy on one of the three core index ETFs. */
export const featuredSignalChoice = z.object({
  strategyId: z.string().refine(id => PLAYBOOK.some(s => s.id === id), 'Choose an available strategy'),
  symbol: z.string().refine(symbol => CORE_SCAN_SYMBOLS.includes(symbol), 'Choose SPY, IWM or QQQ'),
});
export type FeaturedSignalChoice = z.infer<typeof featuredSignalChoice>;
