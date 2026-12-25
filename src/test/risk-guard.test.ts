import { describe, expect, it } from 'vitest';
import {
  ALPACA_LIVE_URL, ALPACA_PAPER_URL, DEFAULT_RISK_CAPS, DEFAULT_UNIVERSE, buildEntryOrder, capsFromSettings, evaluateRiskGuard,
  nyseEarlyCloses, nyseHolidays, resolveAlpacaBaseUrl, selectBestOptionContract, type OptionCandidate, type RiskInput,
} from '@/lib/risk-guard';

// Tuesday Dec 15 2026, 10:30 AM ET (EST = UTC-5).
const at = (hhmm: string, day = '2026-12-15') => new Date(`${day}T${hhmm}:00-05:00`);
const base = (over: Partial<RiskInput> = {}): RiskInput => ({
  now: at('10:30'), isEnabled: true, killSwitchActive: false, accountType: 'cash', universe: DEFAULT_UNIVERSE, iwmEnabled: false,
  caps: DEFAULT_RISK_CAPS, symbol: 'SPY', direction: 'CALL', limitPrice: 1.2, openPositions: [], tradesToday: 0,
  realizedPnlUsd: 0, unrealizedPnlUsd: 0, capitalSpentUsd: 0, ...over,
});
const option = (over: Partial<OptionCandidate> = {}): OptionCandidate => ({
  symbol: 'SPY261216C00600000', type: 'call', expiration: '2026-12-16', strike: 600, bid: 1.0, ask: 1.04, delta: 0.35, openInterest: 500, volume: 100, ...over,
});

describe('resolveAlpacaBaseUrl', () => {
  it('uses live only when mode is live AND live is confirmed', () => {
    expect(resolveAlpacaBaseUrl('live', true)).toBe(ALPACA_LIVE_URL);
    expect(resolveAlpacaBaseUrl('live', false)).toBe(ALPACA_PAPER_URL);
    expect(resolveAlpacaBaseUrl('paper', true)).toBe(ALPACA_PAPER_URL);
    expect(resolveAlpacaBaseUrl('live', 'true')).toBe(ALPACA_PAPER_URL);
    expect(resolveAlpacaBaseUrl(undefined, undefined)).toBe(ALPACA_PAPER_URL);
  });
});

describe('selectBestOptionContract', () => {
  const pick = (candidates: OptionCandidate[]) => selectBestOptionContract({ candidates, direction: 'CALL', today: '2026-12-15' });
  it('prices the limit at the rounded mid', () => {
    const s = pick([option()])!;
    expect(s.limitPrice).toBe(1.02); expect(s.dte).toBe(1); expect(s.costUsd).toBe(102);
  });
  it('rejects an ask above $150 per contract', () => expect(pick([option({ bid: 1.48, ask: 1.51 })])).toBeNull());
  it('rejects a spread wider than 8% of mid', () => expect(pick([option({ bid: 1.0, ask: 1.1 })])).toBeNull());
  it('rejects open interest under 100 and volume under 25', () => {
    expect(pick([option({ openInterest: 99 })])).toBeNull();
    expect(pick([option({ volume: 24 })])).toBeNull();
    expect(pick([option({ openInterest: 100, volume: 25 })])).not.toBeNull();
  });
  it('rejects delta outside 0.20–0.55 and missing data', () => {
    expect(pick([option({ delta: 0.19 })])).toBeNull();
    expect(pick([option({ delta: 0.56 })])).toBeNull();
    expect(pick([option({ delta: null })])).toBeNull();
    expect(pick([option({ bid: null })])).toBeNull();
  });
  it('prefers 1 DTE, then 0, then 2–5, and never beyond 5', () => {
    const d = (expiration: string, symbol: string) => option({ expiration, symbol });
    expect(pick([d('2026-12-15', 'D0'), d('2026-12-17', 'D2'), d('2026-12-16', 'D1')])!.contract.symbol).toBe('D1');
    expect(pick([d('2026-12-17', 'D2'), d('2026-12-15', 'D0')])!.contract.symbol).toBe('D0');
    expect(pick([d('2026-12-21', 'D6')])).toBeNull();
  });
  it('prefers the delta closest to 0.35 and the right option type', () => {
    expect(pick([option({ delta: 0.5, symbol: 'A' }), option({ delta: 0.33, symbol: 'B' })])!.contract.symbol).toBe('B');
    expect(pick([option({ type: 'put', delta: -0.35 })])).toBeNull();
    expect(selectBestOptionContract({ candidates: [option({ type: 'put', delta: -0.35 })], direction: 'PUT', today: '2026-12-15' })).not.toBeNull();
  });
});

describe('evaluateRiskGuard', () => {
  it('sizes whole contracts inside the $150 position cap', () => {
    const r = evaluateRiskGuard(base({ limitPrice: 0.7 }));
    expect(r).toMatchObject({ allowed: true, qty: 2, notionalUsd: 140 });
    expect(evaluateRiskGuard(base({ limitPrice: 1.2 }))).toMatchObject({ allowed: true, qty: 1, notionalUsd: 120 });
    expect(evaluateRiskGuard(base({ limitPrice: 1.6 }))).toMatchObject({ allowed: false, code: 'POSITION_CAP' });
  });
  it('blocks on the kill switch and when the bot is off', () => {
    expect(evaluateRiskGuard(base({ killSwitchActive: true }))).toMatchObject({ allowed: false, code: 'KILL_SWITCH', flatten: true });
    expect(evaluateRiskGuard(base({ isEnabled: false }))).toMatchObject({ allowed: false, code: 'DISABLED' });
  });
  it('trips the kill switch at a $100 daily loss, counting open losses', () => {
    expect(evaluateRiskGuard(base({ realizedPnlUsd: -60, unrealizedPnlUsd: -40 }))).toMatchObject({ allowed: false, code: 'DAILY_LOSS', tripKillSwitch: true, flatten: true });
    expect(evaluateRiskGuard(base({ realizedPnlUsd: -99.99 })).allowed).toBe(true);
  });
  it('trades only in NYSE regular hours before the 3:00 PM cutoff', () => {
    expect(evaluateRiskGuard(base({ now: at('09:29') })).code).toBe('MARKET_CLOSED');
    expect(evaluateRiskGuard(base({ now: at('09:30') })).allowed).toBe(true);
    expect(evaluateRiskGuard(base({ now: at('14:59') })).allowed).toBe(true);
    expect(evaluateRiskGuard(base({ now: at('15:00') }))).toMatchObject({ code: 'ENTRY_CUTOFF', flatten: false });
    expect(evaluateRiskGuard(base({ now: at('15:45') }))).toMatchObject({ code: 'FLATTEN_WINDOW', flatten: true });
    expect(evaluateRiskGuard(base({ now: at('10:30', '2026-12-19') })).code).toBe('MARKET_CLOSED'); // Saturday
    expect(evaluateRiskGuard(base({ now: at('10:30', '2026-12-25') })).code).toBe('MARKET_CLOSED'); // Christmas
  });
  it('pulls cutoffs forward on a 1:00 PM early close', () => {
    expect(evaluateRiskGuard(base({ now: at('11:59', '2026-12-24') })).allowed).toBe(true);
    expect(evaluateRiskGuard(base({ now: at('12:00', '2026-12-24') })).code).toBe('ENTRY_CUTOFF');
    expect(evaluateRiskGuard(base({ now: at('12:45', '2026-12-24') }))).toMatchObject({ code: 'FLATTEN_WINDOW', flatten: true });
  });
  it('limits to 2 open positions and 6 trades a day', () => {
    const two = [{ symbol: 'QQQ', direction: 'CALL' as const, notionalUsd: 50 }, { symbol: 'NVDA', direction: 'PUT' as const, notionalUsd: 50 }];
    expect(evaluateRiskGuard(base({ openPositions: two })).code).toBe('MAX_POSITIONS');
    expect(evaluateRiskGuard(base({ tradesToday: 6 })).code).toBe('MAX_TRADES');
    expect(evaluateRiskGuard(base({ tradesToday: 5 })).allowed).toBe(true);
  });
  it('blocks a duplicate or opposite position on the same symbol', () => {
    expect(evaluateRiskGuard(base({ openPositions: [{ symbol: 'SPY', direction: 'CALL', notionalUsd: 100 }] })).code).toBe('DUPLICATE_SYMBOL');
    expect(evaluateRiskGuard(base({ openPositions: [{ symbol: 'spy', direction: 'PUT', notionalUsd: 100 }] })).code).toBe('OPPOSITE_SYMBOL');
  });
  it('keeps IWM out unless its toggle is on', () => {
    expect(evaluateRiskGuard(base({ symbol: 'IWM' })).code).toBe('NOT_IN_UNIVERSE');
    expect(evaluateRiskGuard(base({ symbol: 'IWM', universe: [...DEFAULT_UNIVERSE, 'IWM'] })).code).toBe('NOT_IN_UNIVERSE');
    expect(evaluateRiskGuard(base({ symbol: 'IWM', iwmEnabled: true })).allowed).toBe(true);
    expect(evaluateRiskGuard(base({ symbol: 'GME' })).code).toBe('NOT_IN_UNIVERSE');
  });
  it('holds open exposure inside the $300 allocation', () => {
    const r = evaluateRiskGuard(base({ limitPrice: 0.7, openPositions: [{ symbol: 'QQQ', direction: 'CALL', notionalUsd: 200 }], capitalSpentUsd: 200 }));
    expect(r).toMatchObject({ allowed: true, qty: 1, notionalUsd: 70 });
    expect(evaluateRiskGuard(base({ openPositions: [{ symbol: 'QQQ', direction: 'CALL', notionalUsd: 200 }], capitalSpentUsd: 200 })).code).toBe('ALLOCATION_CAP');
  });
  it('applies the cash-account settled-funds guard but not on margin', () => {
    expect(evaluateRiskGuard(base({ capitalSpentUsd: 200 })).code).toBe('SETTLED_FUNDS'); // 200 + 120 > 300, nothing open
    expect(evaluateRiskGuard(base({ capitalSpentUsd: 180 }))).toMatchObject({ allowed: true, qty: 1 }); // 180 + 120 = 300
    expect(evaluateRiskGuard(base({ capitalSpentUsd: 200, accountType: 'margin' })).allowed).toBe(true);
  });
  it('lets a model shrink a trade but never grow it', () => {
    expect(evaluateRiskGuard(base({ limitPrice: 0.5, sizeMult: 5 }))).toMatchObject({ qty: 3, notionalUsd: 150 });
    expect(evaluateRiskGuard(base({ limitPrice: 0.5, sizeMult: 0.5 }))).toMatchObject({ qty: 1, notionalUsd: 50 });
    expect(evaluateRiskGuard(base({ limitPrice: 1.2, sizeMult: 0.5 })).code).toBe('POSITION_CAP');
    expect(evaluateRiskGuard(base({ limitPrice: 0.5, sizeMult: Number.NaN }))).toMatchObject({ qty: 3 });
  });
  it('rejects a missing price', () => expect(evaluateRiskGuard(base({ limitPrice: Number.NaN })).code).toBe('INVALID_PRICE'));
});

describe('calendar, caps and orders', () => {
  it('knows the 2026 NYSE closures and early closes', () => {
    expect(nyseHolidays(2026)).toEqual(['2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25']);
    expect(nyseEarlyCloses(2026).sort()).toEqual(['2026-11-27', '2026-12-24']);
    expect(nyseHolidays(2022)).not.toContain('2021-12-31'); // Jan 1 2022 was a Saturday: not observed
  });
  it('falls back to the default cap when a setting is missing or invalid', () => {
    expect(capsFromSettings(null)).toEqual(DEFAULT_RISK_CAPS);
    expect(capsFromSettings({ max_position_usd: 'abc', max_daily_loss_usd: -5, max_trades_per_day: 4 })).toMatchObject({ maxPositionUsd: 150, maxDailyLossUsd: 100, maxTradesPerDay: 4 });
  });
  it('builds limit day entries only', () => {
    expect(buildEntryOrder({ optionSymbol: 'SPY261216C00600000', qty: 1, limitPrice: 1.02, clientOrderId: 'sb-1' }))
      .toEqual({ symbol: 'SPY261216C00600000', qty: '1', side: 'buy', type: 'limit', time_in_force: 'day', limit_price: '1.02', client_order_id: 'sb-1' });
    expect(() => buildEntryOrder({ optionSymbol: 'X', qty: 0, limitPrice: 1, clientOrderId: 'a' })).toThrow();
    expect(() => buildEntryOrder({ optionSymbol: 'X', qty: 1.5, limitPrice: 1, clientOrderId: 'a' })).toThrow();
    expect(() => buildEntryOrder({ optionSymbol: 'X', qty: 1, limitPrice: 0, clientOrderId: 'a' })).toThrow();
  });
});
