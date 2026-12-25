import { describe, expect, it } from 'vitest';
import { runGrokUserCycle, flattenGrokEngine } from '@/lib/server/grok-engine.server';

type Row = Record<string, any>;
/** Minimal in-memory stand-in for the database client: enough of the query builder for the engine. */
function fakeDb(tables: Record<string, Row[]>) {
  let seq = 0;
  const from = (name: string) => {
    const rows = (tables[name] ??= []); const filters: ((r: Row) => boolean)[] = [];
    let op: 'select' | 'update' | 'insert' | 'upsert' = 'select', payload: any, conflict: string[] = [], one: 'maybe' | 'single' | null = null;
    const run = () => {
      if (op === 'insert' || op === 'upsert') {
        const out: Row[] = [];
        for (const item of Array.isArray(payload) ? payload : [payload]) {
          const dupe = op === 'upsert' ? rows.find(r => conflict.every(k => String(r[k]) === String(item[k]))) : name === 'bot_orders' && item.signal_id ? rows.find(r => r.signal_id === item.signal_id) : undefined;
          if (dupe && op === 'insert') return { data: null, error: { message: 'duplicate' } };
          if (dupe && name === 'bot_daily_pnl') { Object.assign(dupe, item); out.push(dupe); continue; }
          if (dupe) continue;
          const row = { id: `${name}-${++seq}`, ...item }; rows.push(row); out.push(row);
        }
        return { data: one ? out[0] ?? null : out, error: null };
      }
      const hit = rows.filter(r => filters.every(f => f(r)));
      if (op === 'update') { hit.forEach(r => Object.assign(r, payload)); return { data: hit, error: null }; }
      return { data: one ? hit[0] ?? null : hit, error: null };
    };
    const q: any = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k: string, v: any) => (filters.push(r => r[k] === v), q), in: (k: string, v: any[]) => (filters.push(r => v.includes(r[k])), q),
      is: (k: string, v: any) => (filters.push(r => (r[k] ?? null) === v), q), not: (k: string) => (filters.push(r => r[k] != null), q),
      insert: (p: any) => (op = 'insert', payload = p, q), update: (p: any) => (op = 'update', payload = p, q),
      upsert: (p: any, o: any) => (op = 'upsert', payload = p, conflict = String(o?.onConflict ?? '').split(','), q),
      maybeSingle: () => (one = 'maybe', q), single: () => (one = 'single', q),
      then: (ok: any, bad: any) => Promise.resolve(run()).then(ok, bad),
    };
    return q;
  };
  return { from, rpc: async () => ({ data: 'bots', error: null }), tables };
}

const NOW = '2026-12-23T15:07:00Z'; // 10:07 AM ET, a regular Wednesday session
function spyBars() {
  const out: Row[] = [];
  for (const [day, count] of [['2026-12-22', 78], ['2026-12-23', 7]] as const) for (let i = 0; i < count; i++) out.push({ t: new Date(Date.parse(`${day}T14:30:00Z`) + i * 300000).toISOString(), o: 100, h: 100, l: 100, c: 100, v: 1000 });
  out[out.length - 1].c = 101; // the 10:00 bar closes above: 9 EMA crosses over the 20 EMA
  return out;
}
const OPTION = 'SPY261224C00101000';
function fakeApi(over: Partial<Record<string, any>> = {}) {
  const calls: { path: string; method: string }[] = [], submitted: Row[] = [];
  const api: any = {
    calls, submitted, env: 'paper',
    clock: async () => ({ is_open: true, timestamp: NOW, next_close: '2026-12-23T21:00:00Z' }),
    account: async () => ({ status: 'ACTIVE', options_trading_level: 2, options_buying_power: '5000', ...over.account }),
    positions: async () => over.positions ?? [],
    call: async (path: string, method = 'GET') => {
      calls.push({ path, method });
      if (path.startsWith('/v2/stocks/bars')) return { bars: { SPY: spyBars() } };
      if (path.startsWith('/v2/options/contracts')) return { option_contracts: [{ symbol: OPTION, type: 'call', tradable: true, expiration_date: '2026-12-24', strike_price: '101', open_interest: '500' }] };
      if (path.startsWith('/v1beta1/options/snapshots/')) return { snapshots: { [OPTION]: { latestQuote: { bp: 1.0, ap: 1.04, t: NOW }, greeks: { delta: 0.35 }, dailyBar: { t: '2026-12-23T05:00:00Z', v: 100 } } } };
      if (path.startsWith('/v1beta1/options/quotes/latest')) return { quotes: {} };
      if (method === 'DELETE' && path.startsWith('/v2/positions/')) return { id: 'exit-1' };
      throw new Error(`unexpected call ${method} ${path}`);
    },
    submit: async (body: Row) => { submitted.push(body); return { id: 'entry-1' }; },
    order: async (id: string) => id === 'exit-1' ? { id, status: 'filled', filled_avg_price: '1.50', filled_at: NOW } : { id, status: 'filled', filled_qty: '1', filled_avg_price: '1.02', filled_at: NOW },
    findOrder: async () => null, cancel: async (id: string) => api.order(id), lastSellFill: async () => null,
  };
  return api;
}
const settings = (over: Row = {}) => ({ user_id: 'u1', mode: 'paper', live_confirm: false, is_enabled: true, kill_switch_active: false, account_type: 'cash', universe: ['SPY'], iwm_enabled: false, enabled_strategies: { ema_9_20: true }, on_llm_error: 'skip', ...over });
const approve = async () => ({ content: '{"decision":"APPROVE","confidence":0.8,"size_mult":1,"rationale":"Clean cross.","risk_flags":[]}', usage: { prompt_tokens: 10, completion_tokens: 5, cost_in_usd_ticks: 1431000 }, latencyMs: 12 });
const deps = (db: any, api: any, grok: any = approve) => ({ db, apiFor: (async () => api) as any, grok, sleep: async () => {} });

describe('Grok engine cycle', () => {
  it('logs the signal, asks Grok, and sends one limit day order — never twice', async () => {
    const db = fakeDb({ bot_settings: [settings()] }), api = fakeApi();
    const first = await runGrokUserCycle('u1', deps(db, api));
    expect(first).toMatchObject({ signals: 1, passed: 1, approved: 1, filled: 1, mode: 'paper' });
    expect(api.submitted).toEqual([{ symbol: OPTION, qty: '1', side: 'buy', type: 'limit', time_in_force: 'day', limit_price: '1.02', client_order_id: `gb-${db.tables.bot_signals[0].id}` }]);
    expect(db.tables.bot_signals[0]).toMatchObject({ strategy: 'ema_9_20', symbol: 'SPY', direction: 'CALL', risk_passed: true, option_symbol: OPTION, mode: 'paper' });
    expect(db.tables.grok_decisions[0]).toMatchObject({ decision: 'APPROVE', model: 'grok-4.3', est_cost_usd: 0.000143 });
    expect(db.tables.bot_orders[0]).toMatchObject({ status: 'open', qty: 1, fill_price: 1.02, notional_usd: 102, broker_order_id: 'entry-1' });
    expect(db.tables.bot_shadow_ab_ledger.map((r: Row) => r.track).sort()).toEqual(['grok_filtered', 'raw']);
    expect(db.tables.bot_daily_pnl[0]).toMatchObject({ trades_count: 1, capital_spent_usd: 102 });
    api.positions = async () => [{ symbol: OPTION, qty: '1', current_price: '1.05' }];
    const second = await runGrokUserCycle('u1', deps(db, api));
    expect(second).toMatchObject({ signals: 0 });
    expect(api.submitted).toHaveLength(1);
  });
  it('a Grok failure skips the trade but still records the raw track', async () => {
    const db = fakeDb({ bot_settings: [settings()] }), api = fakeApi();
    const result = await runGrokUserCycle('u1', deps(db, api, async () => { throw new Error('Grok timed out or could not be reached'); }));
    expect(result).toMatchObject({ passed: 1, approved: 0 });
    expect(api.submitted).toHaveLength(0);
    expect(db.tables.grok_decisions[0]).toMatchObject({ decision: 'SKIP', risk_flags: ['llm_error'] });
    expect(db.tables.bot_shadow_ab_ledger.map((r: Row) => r.track)).toEqual(['raw']);
  });
  it('places nothing when the options trading level is below 2', async () => {
    const db = fakeDb({ bot_settings: [settings()] }), api = fakeApi({ account: { options_trading_level: 1 } });
    await runGrokUserCycle('u1', deps(db, api));
    expect(api.submitted).toHaveLength(0);
    expect(db.tables.bot_orders[0]).toMatchObject({ status: 'rejected' });
    expect(db.tables.bot_orders[0].exit_reason).toContain('below the required level 2');
  });
  it('exits when the market is closed and logs a failed risk check with its reason', async () => {
    const db = fakeDb({ bot_settings: [settings({ max_position_usd: 50 })] }), api = fakeApi();
    api.clock = async () => ({ is_open: false, timestamp: NOW, next_close: NOW });
    expect(await runGrokUserCycle('u1', deps(db, api))).toEqual({ status: 'market closed' });
    expect(api.calls).toHaveLength(0);
    api.clock = async () => ({ is_open: true, timestamp: NOW, next_close: '2026-12-23T21:00:00Z' });
    await runGrokUserCycle('u1', deps(db, api));
    expect(db.tables.bot_signals[0]).toMatchObject({ risk_passed: false, risk_reason: 'No option contract met the price, spread, liquidity and delta limits' });
    expect(db.tables.grok_decisions ?? []).toHaveLength(0);
  });
  const openOrder = () => ({ id: 'o1', user_id: 'u1', mode: 'paper', trade_date: '2026-12-23', status: 'open', symbol: 'SPY', option_symbol: OPTION, direction: 'CALL', side: 'buy', qty: 1, fill_price: 1, notional_usd: 100, signal_id: 's1' });
  it('takes profit at +40% by closing only its own contracts', async () => {
    const db = fakeDb({ bot_settings: [settings({ is_enabled: false })], bot_orders: [openOrder()] }), api = fakeApi({ positions: [{ symbol: OPTION, qty: '3', current_price: '1.45' }] });
    await runGrokUserCycle('u1', deps(db, api));
    const deletes = api.calls.filter((c: Row) => c.method === 'DELETE');
    expect(deletes).toEqual([{ path: `/v2/positions/${OPTION}?qty=1`, method: 'DELETE' }]);
    expect(db.tables.bot_orders[0]).toMatchObject({ status: 'closed', exit_reason: 'take_profit', exit_price: 1.5, pnl_usd: 50, pnl_pct: 50 });
  });
  it('the daily loss limit turns on the kill switch and flattens', async () => {
    const db = fakeDb({ bot_settings: [settings()], bot_orders: [{ ...openOrder(), fill_price: 1.5, notional_usd: 150 }] }), api = fakeApi({ positions: [{ symbol: OPTION, qty: '1', current_price: '0.40' }] });
    const result = await runGrokUserCycle('u1', deps(db, api));
    expect(db.tables.bot_settings[0].kill_switch_active).toBe(true);
    expect(result).toMatchObject({ status: 'daily_loss' });
    expect(api.calls.some((c: Row) => c.method === 'DELETE' && c.path.startsWith(`/v2/positions/${OPTION}`))).toBe(true);
    expect(api.submitted).toHaveLength(0);
  });
  it('keeps managing a live position after the engine is switched back to paper', async () => {
    const db = fakeDb({ bot_settings: [settings({ is_enabled: false })], bot_orders: [{ ...openOrder(), mode: 'live' }] });
    const paper = fakeApi(), live = fakeApi({ positions: [{ symbol: OPTION, qty: '1', current_price: '1.45' }] });
    const byMode = { ...deps(db, paper), apiFor: (async (_d: any, _u: any, _x: any, mode: string) => mode === 'live' ? live : paper) as any };
    await runGrokUserCycle('u1', byMode);
    expect(live.calls.filter((c: Row) => c.method === 'DELETE').map((c: Row) => c.path)).toEqual([`/v2/positions/${OPTION}?qty=1`]);
    expect(paper.calls.filter((c: Row) => c.method === 'DELETE')).toHaveLength(0);
    expect(db.tables.bot_orders[0]).toMatchObject({ mode: 'live', status: 'closed', exit_reason: 'take_profit' });
  });
  it('emergency flatten also closes engine positions left on the other account', async () => {
    const db = fakeDb({ bot_settings: [settings()], bot_orders: [{ ...openOrder(), mode: 'live' }] });
    const paper = fakeApi(), live = fakeApi({ positions: [{ symbol: OPTION, qty: '1', current_price: '1.10' }] });
    const outcome = await flattenGrokEngine('u1', { ...deps(db, paper), apiFor: (async (_d: any, _u: any, _x: any, mode: string) => mode === 'live' ? live : paper) as any });
    expect(outcome).toMatchObject({ killSwitch: true, closed: 1, stillOpen: 0 });
    expect(db.tables.bot_orders[0].status).toBe('closed');
  });
  it('a missing connection for the other account does not stop the current one', async () => {
    const db = fakeDb({ bot_settings: [settings({ is_enabled: false })], bot_orders: [openOrder(), { ...openOrder(), id: 'o2', signal_id: 's2', mode: 'live' }] });
    const paper = fakeApi({ positions: [{ symbol: OPTION, qty: '1', current_price: '1.45' }] });
    await runGrokUserCycle('u1', { ...deps(db, paper), apiFor: (async (_d: any, _u: any, _x: any, mode: string) => { if (mode === 'live') throw new Error('No live connection'); return paper; }) as any });
    expect(db.tables.bot_orders[0].status).toBe('closed');
    expect(db.tables.bot_orders[1].status).toBe('open');
    expect(db.tables.bot_errors).toHaveLength(1);
  });
  it('emergency flatten sets the kill switch and never closes the whole account', async () => {
    const db = fakeDb({ bot_settings: [settings()], bot_orders: [openOrder()] }), api = fakeApi({ positions: [{ symbol: OPTION, qty: '1', current_price: '1.10' }, { symbol: 'IWM261223C00266000', qty: '2', current_price: '2' }] });
    const outcome = await flattenGrokEngine('u1', deps(db, api));
    expect(outcome).toMatchObject({ killSwitch: true, closed: 1, stillOpen: 0 });
    expect(db.tables.bot_settings[0].kill_switch_active).toBe(true);
    expect(api.calls.filter((c: Row) => c.method === 'DELETE').map((c: Row) => c.path)).toEqual([`/v2/positions/${OPTION}?qty=1`]);
    expect(db.tables.bot_errors).toHaveLength(1);
  });
});
