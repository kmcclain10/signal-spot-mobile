import { describe, expect, it } from 'vitest';
import { etTime, featuredSignalChoice, mapPublicSignals, sessionLabel } from '@/lib/public-signals';

const now = new Date('2026-12-21T17:00:00Z');
const raw = {
  session_date: '2026-12-21', alert_count: 144, strategy_id: 'orb', symbol: 'SPY',
  featured: { side: 'short', bar_time: '2026-12-21T14:55:00+00:00', created_at: '2026-12-21T15:01:06+00:00', price: 729.675, reason: 'Closed below opening range low 729.88', timeframe_min: 5, session_date: '2026-12-21' },
  teaser_symbols: ['QQQ', 'NVDA', 'AAPL', 'IWM'],
};

describe('public homepage signals', () => {
  it('shows the real free signal with its candle-close trigger time in Eastern time', () => {
    const s = mapPublicSignals(raw, now)!;
    expect(s.strategyName).toBe('Opening Bell');
    expect(s.featured).toMatchObject({ direction: 'PUT', price: 729.675, reason: 'Closed below opening range low 729.88' });
    expect(etTime(s.featured!.triggeredAt)).toBe('10:00 AM ET');
    expect(sessionLabel(s.sessionDate, s.today)).toBe('today');
  });
  it('counts the other alerts without the free one', () => {
    expect(mapPublicSignals(raw, now)!.otherCount).toBe(143);
  });
  it('keeps the full count as member-only when the free signal is from an earlier session', () => {
    const s = mapPublicSignals({ ...raw, featured: { ...raw.featured, session_date: '2026-12-18' } }, now)!;
    expect(s.otherCount).toBe(144);
    expect(sessionLabel(s.featured!.sessionDate, s.today)).toBe('Fri, Dec 18');
  });
  it('reports no free signal rather than inventing one', () => {
    expect(mapPublicSignals({ ...raw, featured: null }, now)!.featured).toBeNull();
  });
  it('shows nothing live when there is no recorded session or the data is malformed', () => {
    expect(mapPublicSignals({ ...raw, session_date: null }, now)).toBeNull();
    expect(mapPublicSignals({ ...raw, alert_count: '144' }, now)).toBeNull();
    expect(mapPublicSignals(null, now)).toBeNull();
  });
  it('lets staff feature only published strategies on SPY, IWM or QQQ', () => {
    expect(featuredSignalChoice.safeParse({ strategyId: 'iwm', symbol: 'QQQ' }).success).toBe(true);
    expect(featuredSignalChoice.safeParse({ strategyId: 'made_up', symbol: 'SPY' }).success).toBe(false);
    expect(featuredSignalChoice.safeParse({ strategyId: 'orb', symbol: 'NVDA' }).success).toBe(false);
  });
});
