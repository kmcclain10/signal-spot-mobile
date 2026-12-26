import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { etTime, featuredSignalChoice, mapPublicSignals, publicStrategyName, recordedAt, sessionLabel, sessionState } from '@/lib/public-signals';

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


describe('automatic first daily signal', () => {
  const sql = readFileSync('drizzle/migrations/0023_public_first_daily_signal_all_universe.sql', 'utf8');
  it('selects the earliest printed signal across the full public scan universe within the latest day', () => {
    expect(sql).toContain('a.symbol IN (SELECT symbol FROM uni)');
    expect(sql).not.toContain("WHERE r.symbol IN ('SPY','QQQ','IWM')");
    expect(sql).toContain('ORDER BY r.session_date DESC, r.created_at ASC, r.bar_time ASC, r.symbol ASC, r.strategy_id ASC, r.side ASC LIMIT 1');
    expect(sql).not.toContain('JOIN cfg');
  });
  it('counts only the current Eastern date and never exposes owner fields', () => {
    expect(sql).toContain("(now() AT TIME ZONE 'America/New_York')::date");
    expect(sql).toContain('count(*) FROM recent r, today WHERE r.session_date = today.d');
    expect(sql).not.toContain('to_jsonb(feat)');
    expect(sql).not.toContain('user_id');
  });
  it.each(['SPY', 'QQQ', 'IWM', 'TSLA', 'NVDA'])('uses the actual winning %s ticker and strategy rather than fixed ORB labels', symbol => {
    const s = mapPublicSignals({ ...raw, symbol, strategy_id: 'iwm' }, now)!;
    expect(s.symbol).toBe(symbol);
    expect(s.strategyId).toBe('iwm');
    expect(s.strategyName).not.toBe('Opening Bell');
  });
  it('resets the daily counter before the first new signal without pretending the previous one is today', () => {
    const s = mapPublicSignals({ ...raw, session_date: '2026-12-22', alert_count: 0, teaser_symbols: [] }, new Date('2026-12-22T13:00:00Z'))!;
    expect(s.alertCount).toBe(0);
    expect(s.otherCount).toBe(0);
    expect(s.featured!.sessionDate).not.toBe(s.today);
    expect(sessionLabel(s.featured!.sessionDate, s.today)).toBe('Mon, Dec 21');
  });
});

describe('free signal trust rules', () => {
  it.each(['META', 'SPY', 'QQQ', 'NVDA'])('never pairs %s with an IWM-named strategy', symbol => {
    expect(mapPublicSignals({ ...raw, symbol, strategy_id: 'iwm' }, now)!.strategyName).toBe('9/20 EMA Momentum');
  });
  it('keeps the IWM name only for IWM alerts and leaves other strategies unchanged', () => {
    expect(publicStrategyName('iwm', 'IWM')).toBe('IWM 9/20 Momentum');
    expect(publicStrategyName('orb', 'META')).toBe('Opening Bell');
  });
  it('reads as market closed on a weekend with no alerts, dated to the recorded session in ET', () => {
    const s = mapPublicSignals({ ...raw, session_date: '2026-12-26', alert_count: 0, teaser_symbols: [] }, new Date('2026-12-26T17:00:00Z'))!;
    expect(s.marketOpen).toBe(false);
    expect(sessionState(s)).toBe('closed');
    expect(recordedAt(s.featured!, s.today)).toBe('Mon, Dec 21 · 10:00 AM ET');
  });
  it('reads as closed before the open and on a market holiday', () => {
    expect(sessionState(mapPublicSignals({ ...raw, alert_count: 0 }, new Date('2026-12-21T13:00:00Z'))!)).toBe('closed');
    expect(sessionState(mapPublicSignals({ ...raw, session_date: '2026-12-25', alert_count: 0 }, new Date('2026-12-25T17:00:00Z'))!)).toBe('closed');
  });
  it('reads as waiting during regular hours with none yet, and live once alerts are recorded', () => {
    expect(sessionState(mapPublicSignals({ ...raw, alert_count: 0 }, now)!)).toBe('waiting');
    expect(sessionState(mapPublicSignals(raw, now)!)).toBe('live');
  });
});
