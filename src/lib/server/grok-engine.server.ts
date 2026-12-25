// Grok-gated bot engine. Order of authority: deterministic risk guard > broker state > model answer.
// The model can only skip or shrink a trade. Entries are limit day orders; an intent row is written before any order is sent.
import { iwmAlpaca } from './iwm-alpaca.server';
import { callGrok } from './xai.server';
import {
  ALPACA_LIVE_URL, buildEntryOrder, capsFromSettings, etClock, evaluateRiskGuard, nyseSession, resolveAlpacaBaseUrl,
  selectBestOptionContract, type BotMode, type ContractSelection, type Direction, type OptionCandidate,
} from '@/lib/risk-guard';
import {
  ENGINE_STRATEGIES, GATE_TIMEOUT_MS, GROK_GATE_MODEL, GROK_REGIME_MODEL, ema920Signal, enabledEngineStrategies, engineUniverse,
  exitRule, fallbackDecision, gateSizeMult, grokCostUsd, parseDecision, parseJsonObject, parseRegime, sessionCutoffs, trackStats,
  ENGINE_STRATEGY_IDS, type EngineStrategy, type GateDecision,
} from '@/lib/grok-bot';
import { defaultPulseConfig, evaluatePulseBars } from '@/lib/pulse-bots/config';
import { resolveBotSettings } from '@/lib/pulse-bots/risk';
import { etParts } from '@/lib/pulse-bots/indicators';

type Rec = Record<string, any>;
type Api = Awaited<ReturnType<typeof iwmAlpaca>>;
export type EngineDeps = { db?: any; apiFor?: typeof iwmAlpaca; grok?: typeof callGrok; sleep?: (ms: number) => Promise<void>; now?: () => number };
type Ctx = { db: any; api: Api; grok: typeof callGrok; sleep: (ms: number) => Promise<void>; userId: string; settings: Rec; mode: BotMode; now: Date; today: string; minutes: number; closeMin: number };

const WORKING = ['pending', 'submitted', 'open', 'closing'];
const NOT_SPENT = ['canceled', 'rejected'];
const cents = (n: number) => Math.round(n * 100) / 100;
const sum = (rows: Rec[], key: string) => rows.reduce((s, r) => s + (Number(r[key]) || 0), 0);
const fail = (message: string) => { console.error(`[grok-engine] ${message}`); };
const must = <T extends { error: any; data: any }>(result: T, what: string): T['data'] => { if (result.error) throw new Error(`Could not ${what}`); return result.data; };
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

async function resolve(deps: EngineDeps) {
  return {
    db: deps.db ?? (await import('@/integrations/supabase/client.server')).supabaseAdmin,
    apiFor: deps.apiFor ?? iwmAlpaca, grok: deps.grok ?? callGrok,
    sleep: deps.sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms))), clock: deps.now ?? Date.now,
  };
}
/** Paper unless mode is live AND live_confirm is true; the records carry the account actually used. */
export function engineMode(settings: Rec | null | undefined): BotMode {
  return resolveAlpacaBaseUrl(settings?.mode, settings?.live_confirm) === ALPACA_LIVE_URL ? 'live' : 'paper';
}

// ---------- Scheduling helpers ----------
/** Accounts the 5-minute cycle must visit: bots that are on, plus anyone who still has an engine position to manage. */
export async function listEngineUsers(deps: EngineDeps = {}): Promise<string[]> {
  const session = nyseSession(new Date((deps.now ?? Date.now)()));
  // Cheap calendar pre-check so nights, weekends and holidays never wake the database. The broker clock stays authoritative per account.
  if (!session.isTradingDay || session.minutes < 570 || session.minutes >= session.closeMin + 5) return [];
  const { db } = await resolve(deps);
  const [enabled, working, shadow] = await Promise.all([
    db.from('bot_settings').select('user_id').eq('is_enabled', true).limit(500),
    db.from('bot_orders').select('user_id').in('status', WORKING).limit(1000),
    db.from('bot_shadow_ab_ledger').select('user_id').eq('track', 'raw').is('closed_at', null).limit(1000),
  ]);
  const ids = [...must(enabled, 'read bot settings'), ...must(working, 'read bot orders'), ...must(shadow, 'read the comparison ledger')].map((r: Rec) => String(r.user_id));
  return [...new Set(ids)].slice(0, 40);
}

// ---------- Market data ----------
async function loadBars(api: Api, symbols: string[], tf: number, now: Date) {
  const history: Record<string, Rec[]> = {}; let token: string | undefined;
  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({ symbols: symbols.join(','), timeframe: `${tf}Min`, start: new Date(now.getTime() - (tf <= 5 ? 6 : 14) * 86400000).toISOString(), end: now.toISOString(), feed: 'iex', adjustment: 'raw', limit: '10000', sort: 'asc', ...(token ? { page_token: token } : {}) });
    const r = await api.call(`/v2/stocks/bars?${params}`, 'GET', undefined, true);
    for (const [symbol, bars] of Object.entries(r.bars ?? {})) history[symbol] = [...(history[symbol] ?? []), ...(bars as Rec[])];
    token = r.next_page_token; if (!token) break;
  }
  if (token) throw new Error('Bar history incomplete; no signals evaluated');
  // Closed regular-session bars only.
  for (const symbol of symbols) history[symbol] = (history[symbol] ?? []).filter(b => { const m = etParts(b.t).minutes; return m >= 570 && m < 960 && Date.parse(b.t) + tf * 60000 <= now.getTime(); }).sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  return history;
}
/** Contracts within ±5% of spot and 0–5 days out, joined to their quote, delta and today's volume. Missing values stay null and are rejected by the guard. */
async function loadChain(api: Api, symbol: string, spot: number, today: string): Promise<OptionCandidate[]> {
  const range = { strike_price_gte: (spot * 0.95).toFixed(2), strike_price_lte: (spot * 1.05).toFixed(2), expiration_date_gte: today, expiration_date_lte: addDays(today, 5) };
  const contracts: Rec[] = []; const snapshots: Record<string, Rec> = {}; let token: string | undefined;
  for (let page = 0; page < 5; page++) {
    const r = await api.call(`/v2/options/contracts?${new URLSearchParams({ underlying_symbols: symbol, status: 'active', limit: '1000', ...range, ...(token ? { page_token: token } : {}) })}`);
    contracts.push(...(r.option_contracts ?? [])); token = r.next_page_token; if (!token) break;
  }
  token = undefined;
  for (let page = 0; page < 5; page++) {
    const r = await api.call(`/v1beta1/options/snapshots/${encodeURIComponent(symbol)}?${new URLSearchParams({ feed: 'indicative', limit: '1000', ...range, ...(token ? { page_token: token } : {}) })}`, 'GET', undefined, true);
    Object.assign(snapshots, r.snapshots ?? {}); token = r.next_page_token; if (!token) break;
  }
  const isToday = (t: unknown) => typeof t === 'string' && Number.isFinite(Date.parse(t)) && etParts(t).date === today;
  return contracts.filter(c => c.tradable && (c.type === 'call' || c.type === 'put')).map(c => {
    const snap = snapshots[c.symbol], quote = snap?.latestQuote, live = isToday(quote?.t);
    return {
      symbol: String(c.symbol), type: c.type, expiration: String(c.expiration_date), strike: Number(c.strike_price),
      bid: live && quote.bp != null ? Number(quote.bp) : null, ask: live && quote.ap != null ? Number(quote.ap) : null,
      delta: snap?.greeks?.delta != null ? Number(snap.greeks.delta) : null,
      openInterest: c.open_interest != null ? Number(c.open_interest) : null,
      volume: isToday(snap?.dailyBar?.t) && snap.dailyBar.v != null ? Number(snap.dailyBar.v) : null,
    };
  });
}

// ---------- Day state ----------
async function dayState(c: Ctx, unrealized = 0) {
  const [today, working] = await Promise.all([
    c.db.from('bot_orders').select('*').eq('user_id', c.userId).eq('mode', c.mode).eq('trade_date', c.today),
    c.db.from('bot_orders').select('*').eq('user_id', c.userId).eq('mode', c.mode).in('status', WORKING),
  ]);
  const todays: Rec[] = must(today, 'read today\'s bot orders'), open: Rec[] = must(working, 'read open bot orders');
  const counted = todays.filter(o => !NOT_SPENT.includes(o.status));
  return {
    openPositions: open.map(o => ({ symbol: String(o.symbol), direction: o.direction as Direction, notionalUsd: Number(o.notional_usd) || 0 })),
    tradesToday: counted.length, capitalSpentUsd: cents(sum(counted, 'notional_usd')),
    realizedPnlUsd: cents(sum(todays.filter(o => o.status === 'closed'), 'pnl_usd')), unrealizedPnlUsd: cents(unrealized),
  };
}
async function writeDailyPnl(c: Ctx, state: Awaited<ReturnType<typeof dayState>>) {
  const [raw, llm] = await Promise.all([
    c.db.from('bot_shadow_ab_ledger').select('pnl_usd').eq('user_id', c.userId).eq('mode', c.mode).eq('trade_date', c.today).eq('track', 'raw').not('closed_at', 'is', null),
    c.db.from('grok_decisions').select('est_cost_usd').eq('user_id', c.userId).eq('mode', c.mode).eq('trade_date', c.today),
  ]);
  const saved = await c.db.from('bot_daily_pnl').upsert({
    user_id: c.userId, trade_date: c.today, mode: c.mode, realized_pnl_usd: state.realizedPnlUsd, unrealized_pnl_usd: state.unrealizedPnlUsd,
    capital_spent_usd: state.capitalSpentUsd, trades_count: state.tradesToday, grok_pnl_usd: state.realizedPnlUsd,
    raw_pnl_usd: cents(sum(raw.data ?? [], 'pnl_usd')), llm_spend_usd: Math.round(sum(llm.data ?? [], 'est_cost_usd') * 1e6) / 1e6, updated_at: c.now.toISOString(),
  }, { onConflict: 'user_id,trade_date,mode' });
  if (saved.error) fail('daily P&L write failed');
}
async function tripKillSwitch(c: Ctx, reason: string) {
  const r = await c.db.from('bot_settings').update({ kill_switch_active: true, kill_switch_reason: reason }).eq('user_id', c.userId);
  if (r.error) throw new Error('Could not set the kill switch');
  c.settings.kill_switch_active = true; c.settings.kill_switch_reason = reason;
}

// ---------- Position monitor ----------
async function finalizeClose(c: Ctx, row: Rec, exitPrice: number | null, reason: string, closedAt?: string) {
  const fill = Number(row.fill_price), known = exitPrice != null && Number.isFinite(exitPrice) && fill > 0;
  const result = { exit_price: known ? exitPrice : null, pnl_usd: known ? cents((exitPrice! - fill) * 100 * row.qty) : null, pnl_pct: known ? cents((exitPrice! - fill) / fill * 100) : null, exit_reason: reason, closed_at: closedAt ?? c.now.toISOString() };
  must(await c.db.from('bot_orders').update({ ...result, status: 'closed' }).eq('id', row.id), 'record the closed position');
  if (row.signal_id) await c.db.from('bot_shadow_ab_ledger').update(result).eq('signal_id', row.signal_id).eq('track', 'grok_filtered');
}
/** Closes only this engine's contracts in that option (qty-limited), never the whole account. */
async function closePosition(c: Ctx, row: Rec, qty: number, reason: string) {
  let order: Rec;
  try { order = await c.api.call(`/v2/positions/${encodeURIComponent(row.option_symbol)}?qty=${qty}`, 'DELETE'); }
  catch { fail(`close request failed for ${row.option_symbol}; will retry next cycle`); return false; }
  must(await c.db.from('bot_orders').update({ status: 'closing', exit_broker_order_id: order?.id ?? null, exit_reason: reason }).eq('id', row.id), 'record the closing order');
  for (let i = 0; i < 4 && order?.id; i++) {
    await c.sleep(1500);
    const o = await c.api.order(order.id).catch(() => null);
    if (o?.status === 'filled') { await finalizeClose(c, row, Number(o.filled_avg_price), reason, o.filled_at); return true; }
  }
  return false;
}
/** Settles an entry whose outcome is not yet recorded (crash or timeout mid-order). The broker's order is the truth. */
async function reconcileEntry(c: Ctx, row: Rec, signalMid?: number | null) {
  const order = row.broker_order_id ? await c.api.order(row.broker_order_id) : row.signal_id ? await c.api.findOrder(`gb-${row.signal_id}`) : null;
  if (!order) { await c.db.from('bot_orders').update({ status: 'rejected', exit_reason: 'Order never reached the broker' }).eq('id', row.id); return null; }
  const final = ['filled', 'canceled', 'expired', 'rejected'].includes(order.status) ? order : await c.api.cancel(order.id);
  const filled = Math.floor(Number(final.filled_qty) || 0), price = Number(final.filled_avg_price);
  if (filled > 0 && price > 0) {
    const mid = signalMid ?? null;
    const update = { broker_order_id: final.id, status: 'open', qty: filled, fill_price: price, notional_usd: cents(price * 100 * filled), slippage_usd: mid != null ? cents((price - mid) * 100 * filled) : null, opened_at: final.filled_at ?? c.now.toISOString() };
    must(await c.db.from('bot_orders').update(update).eq('id', row.id), 'record the fill');
    return { ...row, ...update };
  }
  await c.db.from('bot_orders').update({ broker_order_id: final.id, status: 'canceled', exit_reason: 'Not filled; order canceled', notional_usd: 0, closed_at: c.now.toISOString() }).eq('id', row.id);
  return null;
}
async function monitorShadow(c: Ctx, flattenReason: string | null) {
  const rows: Rec[] = must(await c.db.from('bot_shadow_ab_ledger').select('*').eq('user_id', c.userId).eq('mode', c.mode).eq('track', 'raw').is('closed_at', null).limit(200), 'read the comparison ledger');
  const symbols = [...new Set(rows.map(r => r.option_symbol).filter(Boolean))];
  if (!symbols.length) return;
  const quotes: Record<string, Rec> = {};
  for (let i = 0; i < symbols.length; i += 100) {
    const r = await c.api.call(`/v1beta1/options/quotes/latest?${new URLSearchParams({ symbols: symbols.slice(i, i + 100).join(','), feed: 'indicative' })}`, 'GET', undefined, true);
    Object.assign(quotes, r.quotes ?? {});
  }
  for (const row of rows) {
    const q = quotes[row.option_symbol], bid = Number(q?.bp), ask = Number(q?.ap), entry = Number(row.entry_price);
    if (!(bid > 0) || !(ask >= bid) || !(entry > 0)) continue; // no quote: leave open, never invent a price
    const mid = (bid + ask) / 2, pnlPct = (mid - entry) / entry * 100, rule = exitRule(pnlPct, row.peak_pnl_pct), reason = flattenReason ?? rule.reason;
    const update = reason
      ? { peak_pnl_pct: cents(rule.peakPct), exit_price: cents(mid), pnl_pct: cents(pnlPct), pnl_usd: cents((mid - entry) * 100 * (row.qty ?? 1)), exit_reason: reason, closed_at: c.now.toISOString() }
      : { peak_pnl_pct: cents(rule.peakPct) };
    await c.db.from('bot_shadow_ab_ledger').update(update).eq('id', row.id);
  }
}
async function monitor(c: Ctx, force: string | null = null) {
  const caps = capsFromSettings(c.settings), { flattenAt } = sessionCutoffs(c.settings, c.closeMin);
  let rows: Rec[] = must(await c.db.from('bot_orders').select('*').eq('user_id', c.userId).eq('mode', c.mode).in('status', WORKING), 'read open bot orders');
  for (const row of rows.filter(r => r.status === 'pending' || r.status === 'submitted')) {
    try { const settled = await reconcileEntry(c, row); Object.assign(row, settled ?? { status: 'canceled' }); } catch { fail('entry reconciliation failed; will retry next cycle'); }
  }
  rows = rows.filter(r => r.status === 'open' || r.status === 'closing');
  let unrealized = 0; const marks = new Map<string, { mark: number; qty: number }>();
  if (rows.length) {
    for (const p of await c.api.positions()) marks.set(String(p.symbol), { mark: Number(p.current_price), qty: Math.abs(Number(p.qty)) });
    for (const row of rows.filter(r => r.status === 'closing')) {
      const o = row.exit_broker_order_id ? await c.api.order(row.exit_broker_order_id).catch(() => null) : null;
      if (o?.status === 'filled') { await finalizeClose(c, row, Number(o.filled_avg_price), row.exit_reason ?? 'closed', o.filled_at); row.status = 'closed'; }
      else if (!o || ['canceled', 'expired', 'rejected'].includes(o.status)) row.status = 'open'; // close did not happen: try again below
    }
    rows = rows.filter(r => r.status === 'open');
    for (const row of rows) { const m = marks.get(row.option_symbol); if (m && m.mark > 0) unrealized += (m.mark - Number(row.fill_price)) * 100 * row.qty; }
  }
  let state = await dayState(c, unrealized);
  const lossHit = state.realizedPnlUsd + state.unrealizedPnlUsd <= -caps.maxDailyLossUsd;
  if (lossHit && !c.settings.kill_switch_active) await tripKillSwitch(c, `Daily loss limit reached (${(state.realizedPnlUsd + state.unrealizedPnlUsd).toFixed(2)} vs -${caps.maxDailyLossUsd})`);
  const flattenReason = force ?? (lossHit ? 'daily_loss' : c.settings.kill_switch_active ? 'kill_switch' : c.minutes >= flattenAt ? 'flatten_time' : null);
  let closed = 0, stillOpen = 0;
  for (const row of rows) {
    const held = marks.get(row.option_symbol);
    if (!held || !(held.qty > 0)) { // closed outside the engine (expiry, manual close)
      const fillRow = await c.api.lastSellFill(row.option_symbol).catch(() => null);
      await finalizeClose(c, row, fillRow?.price != null ? Number(fillRow.price) : null, 'closed_outside_engine'); closed++; continue;
    }
    const pnlPct = held.mark > 0 ? (held.mark - Number(row.fill_price)) / Number(row.fill_price) * 100 : NaN;
    const rule = Number.isFinite(pnlPct) ? exitRule(pnlPct, row.peak_pnl_pct) : { reason: null, peakPct: Number(row.peak_pnl_pct) };
    const reason = flattenReason ?? rule.reason;
    if (!reason) { if (Number.isFinite(rule.peakPct)) await c.db.from('bot_orders').update({ peak_pnl_pct: cents(rule.peakPct) }).eq('id', row.id); stillOpen++; continue; }
    if (await closePosition(c, row, Math.min(row.qty, held.qty), reason)) closed++; else stillOpen++;
  }
  try { await monitorShadow(c, flattenReason); } catch { fail('comparison ledger update failed'); }
  state = await dayState(c, closed ? 0 : unrealized);
  await writeDailyPnl(c, state);
  return { state, closed, stillOpen, flattenReason };
}

// ---------- Decision gate ----------
type Candidate = { strategy: EngineStrategy; symbol: string; direction: Direction; reason: string; bar: Rec; timeframe: number };
async function decisionGate(c: Ctx, signal: Rec, pick: ContractSelection, qty: number, state: Rec) {
  const regime: Rec | null = (await c.db.from('grok_regime_daily').select('*').eq('trade_date', c.today).eq('mode', c.mode).maybeSingle()).data ?? null;
  let decision: GateDecision, model = GROK_GATE_MODEL, usage: Rec | null = null, latency: number | null = null, raw: Rec | null = null;
  if (regime && Array.isArray(regime.allowed_strategies) && regime.allowed_strategies.length && !regime.allowed_strategies.includes(signal.strategy)) {
    model = 'regime-filter';
    decision = { decision: 'SKIP', confidence: 1, size_mult: 0, rationale: `Today's regime read (${regime.regime}) does not allow ${signal.strategy}.`, risk_flags: ['regime_disallowed'] };
  } else {
    try {
      const reply = await c.grok({ model: GROK_GATE_MODEL, reasoningEffort: 'none', json: true, timeoutMs: GATE_TIMEOUT_MS, messages: [
        { role: 'system', content: 'You are a cautious decision gate for an intraday single-leg options bot. A deterministic rule already fired and hard risk limits are enforced elsewhere; you cannot change them. You may only APPROVE, SKIP or REDUCE the trade. Reply with strict JSON only: {"decision":"APPROVE"|"SKIP"|"REDUCE","confidence":0..1,"size_mult":0..1,"rationale":"1 concise sentence","risk_flags":["..."]}.' },
        { role: 'user', content: JSON.stringify({
          signal: { strategy: signal.strategy, symbol: signal.symbol, direction: signal.direction, timeframe: signal.timeframe, underlying_price: signal.underlying_price, reason: signal.reason, time_et_minutes: c.minutes },
          option: { symbol: pick.contract.symbol, dte: pick.dte, strike: pick.contract.strike, bid: pick.contract.bid, ask: pick.contract.ask, mid: cents(pick.mid), spread_pct: Number(pick.spreadPct.toFixed(4)), delta: pick.contract.delta, open_interest: pick.contract.openInterest, volume: pick.contract.volume, limit_price: pick.limitPrice, contracts: qty },
          regime: regime ? { regime: regime.regime, bias: regime.bias, volatility_regime: regime.volatility_regime, catalysts: regime.catalysts, risk_notes: regime.risk_notes, size_bias: regime.size_bias } : null,
          day: { trades_today: state.tradesToday, open_positions: state.openPositions.length, realized_pnl_usd: state.realizedPnlUsd, unrealized_pnl_usd: state.unrealizedPnlUsd },
        }) },
      ] });
      usage = reply.usage; latency = reply.latencyMs; raw = parseJsonObject(reply.content) ?? { text: reply.content.slice(0, 2000) };
      decision = parseDecision(reply.content) ?? fallbackDecision(c.settings.on_llm_error, 'invalid answer');
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'error';
      raw = { error: detail }; decision = fallbackDecision(c.settings.on_llm_error, detail);
    }
  }
  const saved = await c.db.from('grok_decisions').insert({
    signal_id: signal.id, user_id: c.userId, trade_date: c.today, mode: c.mode, model, decision: decision.decision, confidence: decision.confidence, size_mult: decision.size_mult,
    rationale: decision.rationale, risk_flags: decision.risk_flags, latency_ms: latency, prompt_tokens: usage?.prompt_tokens ?? null, completion_tokens: usage?.completion_tokens ?? null, est_cost_usd: grokCostUsd(usage), raw_json: raw,
  }).select('id').single();
  const decisionId: string = must(saved, 'save the Grok decision').id;
  // Raw track: every signal that passed the risk guard, priced at the mid, whatever Grok decided.
  const ledger = await c.db.from('bot_shadow_ab_ledger').upsert({
    user_id: c.userId, signal_id: signal.id, trade_date: c.today, mode: c.mode, track: 'raw', strategy: signal.strategy, symbol: signal.symbol, option_symbol: pick.contract.symbol,
    direction: signal.direction, entry_price: pick.limitPrice, qty, notional_usd: cents(pick.limitPrice * 100 * qty), opened_at: c.now.toISOString(),
  }, { onConflict: 'signal_id,track', ignoreDuplicates: true });
  if (ledger.error) fail('raw ledger write failed');
  return { decision, decisionId, sizeMult: gateSizeMult(decision, regime?.size_bias) };
}

// ---------- Executor ----------
async function execute(c: Ctx, signal: Rec, pick: ContractSelection, decisionId: string, sizeMult: number, unrealized: number) {
  const base = { user_id: c.userId, signal_id: signal.id, decision_id: decisionId, trade_date: c.today, mode: c.mode, symbol: signal.symbol, option_symbol: pick.contract.symbol, direction: signal.direction, side: 'buy', limit_price: pick.limitPrice };
  const reject = async (reason: string) => { fail(`entry not placed: ${reason}`); const r = await c.db.from('bot_orders').insert({ ...base, qty: 1, notional_usd: 0, status: 'rejected', exit_reason: reason }); if (r.error) fail('rejected-order log failed'); return { placed: false, reason }; };
  const account = await c.api.account();
  if (account?.status !== 'ACTIVE') return reject('Alpaca account is not ACTIVE');
  if (!(Number(account.options_trading_level) >= 2)) return reject(`Alpaca options trading level ${Number(account.options_trading_level) || 0} is below the required level 2`);
  // Re-check every cap against fresh state, now with the model's (only ever smaller) size.
  const state = await dayState(c, unrealized);
  const guard = evaluateRiskGuard({
    now: c.now, isEnabled: c.settings.is_enabled === true, killSwitchActive: c.settings.kill_switch_active === true, accountType: c.settings.account_type === 'margin' ? 'margin' : 'cash',
    universe: c.settings.universe ?? [], iwmEnabled: c.settings.iwm_enabled === true, caps: capsFromSettings(c.settings), symbol: signal.symbol, direction: signal.direction, limitPrice: pick.limitPrice, ...state, sizeMult,
  });
  if (!guard.allowed || guard.qty < 1) return reject(`Risk guard: ${guard.reason}`);
  if (!(Number(account.options_buying_power) >= guard.notionalUsd)) return reject('Not enough options buying power for this order');
  const order = buildEntryOrder({ optionSymbol: pick.contract.symbol, qty: guard.qty, limitPrice: pick.limitPrice, clientOrderId: `gb-${signal.id}` });
  // Intent first: one row per signal (unique), so a retry can never send a second order.
  const intent = await c.db.from('bot_orders').insert({ ...base, qty: guard.qty, notional_usd: guard.notionalUsd, status: 'pending' }).select('*').single();
  if (intent.error) return { placed: false, reason: 'An order for this signal already exists' };
  let row: Rec = intent.data;
  try {
    const submitted = await c.api.submit(order);
    await c.db.from('bot_orders').update({ broker_order_id: submitted.id, status: 'submitted' }).eq('id', row.id);
    row = { ...row, broker_order_id: submitted.id };
    for (let i = 0; i < 10; i++) { // up to ~20 seconds
      await c.sleep(2000);
      const o = await c.api.order(submitted.id).catch(() => null);
      if (o && ['filled', 'canceled', 'expired', 'rejected'].includes(o.status)) break;
    }
  } catch { fail('order submission did not confirm; reconciling by client order id'); }
  const filled = await reconcileEntry(c, row, pick.mid);
  const ledger = await c.db.from('bot_shadow_ab_ledger').upsert({
    user_id: c.userId, signal_id: signal.id, trade_date: c.today, mode: c.mode, track: 'grok_filtered', strategy: signal.strategy, symbol: signal.symbol, option_symbol: pick.contract.symbol, direction: signal.direction,
    ...(filled ? { entry_price: filled.fill_price, qty: filled.qty, notional_usd: filled.notional_usd, opened_at: filled.opened_at } : { entry_price: null, qty: guard.qty, notional_usd: 0, pnl_usd: 0, exit_reason: 'entry_unfilled', opened_at: c.now.toISOString(), closed_at: c.now.toISOString() }),
  }, { onConflict: 'signal_id,track', ignoreDuplicates: true });
  if (ledger.error) fail('filtered ledger write failed');
  return { placed: !!filled, reason: filled ? 'filled' : 'not filled' };
}

// ---------- Signal scan ----------
function findSignals(settings: Rec, histories: Map<number, Record<string, Rec[]>>, symbols: string[], strategies: EngineStrategy[], seen: Set<string>, now: Date, today: string): Candidate[] {
  const out: Candidate[] = [];
  for (const symbol of symbols) for (const strategy of strategies) {
    const timeframe = ENGINE_STRATEGIES[strategy], bars = histories.get(timeframe)?.[symbol] ?? [], bar = bars.at(-1);
    // Only the newest closed bar of today, and only while it is still the latest one.
    if (!bar || etParts(bar.t).date !== today || now.getTime() - (Date.parse(bar.t) + timeframe * 60000) >= timeframe * 60000) continue;
    let hit: { direction: Direction; reason: string } | null = null;
    if (strategy === 'ema_9_20') hit = ema920Signal(bars as any);
    else {
      const resolved = resolveBotSettings({ ...defaultPulseConfig(strategy), symbols: [symbol], timeframe, direction: 'both' } as any, { isPaper: true });
      const memo = new Set<string>();
      for (const side of ['long', 'short']) if (seen.has(`orb|${symbol}|${side === 'long' ? 'CALL' : 'PUT'}`)) memo.add(`${today}|orb|${side}`); // one Opening Bell per side per day
      const result = evaluatePulseBars(bars as any, resolved, memo);
      if (result.entry) hit = { direction: result.entry.side === 'long' ? 'CALL' : 'PUT', reason: result.entry.reason };
    }
    if (hit && !seen.has(`${strategy}|${symbol}|${hit.direction}|${Date.parse(bar.t)}`)) out.push({ strategy, symbol, direction: hit.direction, reason: hit.reason, bar, timeframe });
  }
  return out;
}

/**
 * Positions opened on the account the engine no longer points at (after a paper/live change) keep their stops,
 * targets and end-of-day flatten. Entries, day caps and the daily record stay with the current account only, and a
 * failure here never stops the current account from being managed.
 */
async function monitorOtherModes(base: Pick<Ctx, 'db' | 'grok' | 'sleep' | 'userId' | 'settings'>, apiFor: any, current: BotMode, force: string | null = null) {
  const out = { closed: 0, stillOpen: 0, error: null as string | null };
  for (const mode of (['paper', 'live'] as BotMode[]).filter(m => m !== current)) {
    try {
      const left: Rec[] = must(await base.db.from('bot_orders').select('id').eq('user_id', base.userId).eq('mode', mode).in('status', WORKING).limit(1), 'read open bot orders');
      if (!left.length) continue;
      const api = await apiFor(base.db, base.userId, undefined, mode), clock = await api.clock();
      if (clock?.is_open !== true && !force) continue;
      const now = new Date(clock.timestamp), et = etClock(now);
      const watch = await monitor({ ...base, api, mode, now, today: et.date, minutes: et.minutes, closeMin: etClock(new Date(clock.next_close)).minutes || 960 }, force);
      out.closed += watch.closed; out.stillOpen += watch.stillOpen;
    } catch (error) {
      out.error = `${mode} account: ${error instanceof Error ? error.message : 'could not be managed'}`;
      await base.db.from('bot_errors').insert({ user_id: base.userId, where: 'grok-engine other-account monitor', message: out.error });
    }
  }
  return out;
}

/** One 5-minute pass for one account: manage open positions, then scan, guard, gate and (if approved) enter. */
export async function runGrokUserCycle(userId: string, deps: EngineDeps = {}) {
  const { db, apiFor, grok, sleep, clock: wall } = await resolve(deps), started = wall();
  const settings: Rec | null = must(await db.from('bot_settings').select('*').eq('user_id', userId).maybeSingle(), 'read bot settings');
  if (!settings) return { status: 'no settings' };
  const mode = engineMode(settings);
  await monitorOtherModes({ db, grok, sleep, userId, settings }, apiFor, mode);
  const api = await apiFor(db, userId, undefined, mode);
  const clock = await api.clock();
  if (clock?.is_open !== true) return { status: 'market closed' }; // weekends, holidays and after an early close
  const now = new Date(clock.timestamp), et = etClock(now), closeMin = etClock(new Date(clock.next_close)).minutes || 960;
  const c: Ctx = { db, api, grok, sleep, userId, settings, mode, now, today: et.date, minutes: et.minutes, closeMin };
  const watch = await monitor(c);
  const result = { status: 'ok', mode, closed: watch.closed, signals: 0, passed: 0, approved: 0, filled: 0 };
  if (settings.is_enabled !== true || settings.kill_switch_active === true || watch.flattenReason) return { ...result, status: watch.flattenReason ?? 'entries off' };
  if (c.minutes >= sessionCutoffs(settings, closeMin).entryCutoff) return { ...result, status: 'past entry cutoff' };
  const tier = await db.rpc('plan_tier', { _user_id: userId });
  if (tier.error || tier.data !== 'bots') return { ...result, status: 'plan does not include bots' };
  const symbols = engineUniverse(settings.universe, settings.iwm_enabled), strategies = enabledEngineStrategies(settings.enabled_strategies);
  if (!symbols.length || !strategies.length) return { ...result, status: 'nothing to scan' };
  const histories = new Map<number, Record<string, Rec[]>>();
  for (const tf of new Set(strategies.map(s => ENGINE_STRATEGIES[s]))) histories.set(tf, await loadBars(api, symbols, tf, now));
  const prior: Rec[] = must(await db.from('bot_signals').select('strategy,symbol,direction,bar_time').eq('user_id', userId).eq('mode', mode).eq('trade_date', c.today).limit(1000), 'read today\'s signals');
  const seen = new Set<string>();
  for (const p of prior) { seen.add(`${p.strategy}|${p.symbol}|${p.direction}|${Date.parse(p.bar_time)}`); seen.add(`${p.strategy}|${p.symbol}|${p.direction}`); }
  const caps = capsFromSettings(settings), chains = new Map<string, OptionCandidate[]>();
  let unrealized = watch.state.unrealizedPnlUsd;
  for (const cand of findSignals(settings, histories, symbols, strategies, seen, now, c.today)) {
    result.signals++;
    const spot = Number(cand.bar.c);
    let pick: ContractSelection | null = null, guard: ReturnType<typeof evaluateRiskGuard> | null = null, note = '', state = await dayState(c, unrealized);
    if (wall() - started > 70000) note = 'Run time budget reached before this signal could be evaluated';
    else try {
      if (!chains.has(cand.symbol)) chains.set(cand.symbol, await loadChain(api, cand.symbol, spot, c.today));
      pick = selectBestOptionContract({ candidates: chains.get(cand.symbol) ?? [], direction: cand.direction, today: c.today, caps });
      if (!pick) note = 'No option contract met the price, spread, liquidity and delta limits';
      else guard = evaluateRiskGuard({
        now, isEnabled: true, killSwitchActive: settings.kill_switch_active === true, accountType: settings.account_type === 'margin' ? 'margin' : 'cash', universe: settings.universe ?? [], iwmEnabled: settings.iwm_enabled === true,
        caps, symbol: cand.symbol, direction: cand.direction, limitPrice: pick.limitPrice, ...state,
      });
    } catch { note = 'Option data was unavailable'; }
    const passed = !!guard?.allowed && guard.qty >= 1;
    const saved = await db.from('bot_signals').upsert({
      user_id: userId, trade_date: c.today, mode, strategy: cand.strategy, symbol: cand.symbol, direction: cand.direction, timeframe: `${cand.timeframe}Min`, bar_time: cand.bar.t, underlying_price: spot, reason: cand.reason,
      metrics: { bar: { o: cand.bar.o, h: cand.bar.h, l: cand.bar.l, c: cand.bar.c, v: cand.bar.v ?? null }, ...(pick ? { dte: pick.dte, delta: pick.contract.delta, strike: pick.contract.strike, limit_price: pick.limitPrice, qty: guard?.qty ?? 0 } : {}) },
      option_symbol: pick?.contract.symbol ?? null, option_bid: pick?.contract.bid ?? null, option_ask: pick?.contract.ask ?? null, option_mid: pick ? cents(pick.mid) : null, option_spread_pct: pick ? Number(pick.spreadPct.toFixed(4)) : null,
      option_oi: pick?.contract.openInterest ?? null, option_volume: pick?.contract.volume ?? null, risk_passed: passed, risk_reason: guard ? guard.reason : note,
    }, { onConflict: 'user_id,mode,strategy,symbol,direction,bar_time', ignoreDuplicates: true }).select('*');
    const signal: Rec | undefined = must(saved, 'log the signal')?.[0];
    if (!signal) continue; // another run already logged it: never act twice
    if (guard?.tripKillSwitch && guard.killSwitchReason) await tripKillSwitch(c, guard.killSwitchReason);
    if (!passed || !pick || !guard) continue;
    result.passed++;
    try {
      const gate = await decisionGate(c, signal, pick, guard.qty, state);
      if (gate.decision.decision === 'SKIP' || !(gate.sizeMult > 0)) continue;
      result.approved++;
      if ((await execute(c, signal, pick, gate.decisionId, gate.sizeMult, unrealized)).placed) result.filled++;
    } catch (error) { fail(`gate or execution failed for ${cand.symbol}: ${error instanceof Error ? error.message : 'error'}`); }
  }
  if (result.signals) await writeDailyPnl(c, await dayState(c, unrealized));
  return result;
}

// ---------- Kill switch / emergency flatten ----------
/** Sets the kill switch first, then closes only this engine's positions and working entries on the account the engine uses. */
export async function flattenGrokEngine(userId: string, deps: EngineDeps = {}) {
  const { db, apiFor, grok, sleep } = await resolve(deps), reason = 'Emergency flatten requested by the account owner';
  const existing: Rec | null = must(await db.from('bot_settings').select('*').eq('user_id', userId).maybeSingle(), 'read bot settings');
  const write = existing ? await db.from('bot_settings').update({ kill_switch_active: true, kill_switch_reason: reason }).eq('user_id', userId)
    : await db.from('bot_settings').insert({ user_id: userId, kill_switch_active: true, kill_switch_reason: reason });
  if (write.error) throw new Error('Could not set the kill switch');
  const settings = { ...(existing ?? {}), kill_switch_active: true, kill_switch_reason: reason }, mode = engineMode(settings);
  let outcome = { killSwitch: true, mode, marketOpen: false, closed: 0, stillOpen: 0, error: null as string | null };
  try {
    const api = await apiFor(db, userId, undefined, mode), clock = await api.clock();
    const now = new Date(clock.timestamp), et = etClock(now);
    const watch = await monitor({ db, api, grok, sleep, userId, settings, mode, now, today: et.date, minutes: et.minutes, closeMin: etClock(new Date(clock.next_close)).minutes || 960 }, 'kill_switch');
    outcome = { ...outcome, marketOpen: clock.is_open === true, closed: watch.closed, stillOpen: watch.stillOpen };
  } catch (error) { outcome.error = error instanceof Error ? error.message : 'Could not reach the broker'; }
  const other = await monitorOtherModes({ db, grok, sleep, userId, settings }, apiFor, mode, 'kill_switch');
  outcome = { ...outcome, closed: outcome.closed + other.closed, stillOpen: outcome.stillOpen + other.stillOpen, error: outcome.error ?? other.error };
  const log = await db.from('bot_errors').insert({ user_id: userId, where: 'grok-engine emergency flatten', message: `Kill switch set (${mode}). Closed ${outcome.closed}, still open ${outcome.stillOpen}${outcome.error ? `; ${outcome.error}` : ''}.`, payload: outcome });
  if (log.error) fail('flatten event log failed');
  return outcome;
}

// ---------- Pre-market regime ----------
export async function runGrokPremarket(input: { force?: boolean } = {}, deps: EngineDeps = {}) {
  const { db, apiFor, grok, clock } = await resolve(deps), now = new Date(clock()), session = nyseSession(now), today = session.date;
  if (!session.isTradingDay && !input.force) return { status: 'market holiday', trade_date: today };
  const settingsRows: Rec[] = must(await db.from('bot_settings').select('*').order('is_enabled', { ascending: false }).limit(200), 'read bot settings');
  const active = settingsRows.filter(s => s.is_enabled === true);
  const modes = [...new Set<BotMode>(['paper', ...active.map(engineMode)])];
  const have: Rec[] = must(await db.from('grok_regime_daily').select('mode').eq('trade_date', today), 'read the regime');
  const missing = modes.filter(m => !have.some(h => h.mode === m));
  if (!missing.length) return { status: 'already recorded', trade_date: today };
  // Market data comes through one member's existing paper connection (read-only GET requests).
  const owners: Rec[] = must(await db.from('connections').select('user_id').eq('provider', 'alpaca').eq('environment', 'paper').order('created_at').limit(20), 'read connections');
  let api: Api | null = null;
  for (const id of new Set<string>([...settingsRows.map(s => s.user_id), ...owners.map(o => o.user_id)])) { try { api = await apiFor(db, id, undefined, 'paper'); break; } catch { /* try the next connection */ } }
  if (!api) throw new Error('No Alpaca paper connection is available for market data');
  const [daily, snaps] = await Promise.all([
    api.call(`/v2/stocks/bars?${new URLSearchParams({ symbols: 'SPY,QQQ', timeframe: '1Day', start: new Date(now.getTime() - 20 * 86400000).toISOString(), end: now.toISOString(), feed: 'iex', adjustment: 'raw', limit: '1000', sort: 'asc' })}`, 'GET', undefined, true),
    api.call(`/v2/stocks/snapshots?${new URLSearchParams({ symbols: 'SPY,QQQ', feed: 'iex' })}`, 'GET', undefined, true),
  ]);
  const context = ['SPY', 'QQQ'].map(symbol => {
    const bars: Rec[] = (daily.bars?.[symbol] ?? []).filter((b: Rec) => etParts(b.t).date < today), closes = bars.map(b => Number(b.c)), prior = closes.at(-1) ?? null;
    const last = Number(snaps?.[symbol]?.latestTrade?.p), moves = closes.slice(-6).map((v, i, a) => i ? Math.abs(v / a[i - 1] - 1) * 100 : NaN).filter(Number.isFinite);
    return { symbol, prior_close: prior, latest_price: last > 0 ? last : null, gap_pct: prior && last > 0 ? Number(((last / prior - 1) * 100).toFixed(2)) : null,
      avg_abs_daily_move_5d_pct: moves.length === 5 ? Number((moves.reduce((s, v) => s + v, 0) / 5).toFixed(2)) : null, five_day_return_pct: closes.length >= 6 ? Number(((closes.at(-1)! / closes.at(-6)! - 1) * 100).toFixed(2)) : null };
  });
  const enabled = active.length ? ENGINE_STRATEGY_IDS.filter(id => active.some(s => enabledEngineStrategies(s.enabled_strategies).includes(id))) : ENGINE_STRATEGY_IDS;
  const reply = await grok({ model: GROK_REGIME_MODEL, reasoningEffort: 'medium', json: true, timeoutMs: 60000, messages: [
    { role: 'system', content: 'You classify the US equity session before the open for an intraday options bot. Use only the data given plus widely known scheduled events for the date; if unsure about an event, leave it out. Reply with strict JSON only: {"regime":"trend"|"chop"|"event_heavy","bias":"bullish"|"bearish"|"neutral","volatility_regime":"low"|"normal"|"elevated","catalysts":string[],"risk_notes":string,"allowed_strategies":string[],"size_bias":number}. allowed_strategies must be a subset of enabled_strategies. size_bias is between 0 and 1 and can only reduce position size.' },
    { role: 'user', content: JSON.stringify({ trade_date: today, is_regular_trading_day: session.isTradingDay, early_close: session.closeMin < 960, index_context: context, enabled_strategies: enabled }) },
  ] });
  const regime = parseRegime(reply.content);
  if (!regime) throw new Error('Grok returned an invalid regime read; nothing was saved');
  const rows = missing.map((mode, i) => ({
    trade_date: today, mode, model: GROK_REGIME_MODEL, regime: regime.regime, bias: regime.bias, volatility_regime: regime.volatility_regime, catalysts: regime.catalysts, risk_notes: regime.risk_notes,
    allowed_strategies: regime.allowed_strategies.filter(id => enabled.includes(id as EngineStrategy)), size_bias: regime.size_bias,
    // One model call serves every mode; its tokens and cost are booked once.
    prompt_tokens: i ? 0 : reply.usage?.prompt_tokens ?? null, completion_tokens: i ? 0 : reply.usage?.completion_tokens ?? null, est_cost_usd: i ? 0 : grokCostUsd(reply.usage),
  }));
  must(await db.from('grok_regime_daily').upsert(rows, { onConflict: 'trade_date,mode', ignoreDuplicates: true }), 'save the regime');
  return { status: 'saved', trade_date: today, modes: missing, regime: regime.regime, bias: regime.bias };
}

// ---------- Post-close review ----------
export async function listPostcloseUsers(deps: EngineDeps = {}): Promise<{ userId: string; mode: BotMode; tradeDate: string }[]> {
  const session = nyseSession(new Date((deps.now ?? Date.now)()));
  if (!session.isTradingDay) return [];
  const { db } = await resolve(deps);
  const rows: Rec[] = must(await db.from('bot_signals').select('user_id,mode').eq('trade_date', session.date).limit(5000), 'read today\'s signals');
  return [...new Map(rows.map(r => [`${r.user_id}|${r.mode}`, { userId: String(r.user_id), mode: r.mode as BotMode, tradeDate: session.date }])).values()].slice(0, 40);
}
export async function runGrokPostclose(input: { userId: string; mode: BotMode; tradeDate: string }, deps: EngineDeps = {}) {
  const { db, grok } = await resolve(deps), scope = (table: string, columns: string) => db.from(table).select(columns).eq('user_id', input.userId).eq('mode', input.mode).eq('trade_date', input.tradeDate).limit(2000);
  const existing: Rec | null = (await db.from('bot_daily_pnl').select('postclose_summary_md,llm_spend_usd').eq('user_id', input.userId).eq('mode', input.mode).eq('trade_date', input.tradeDate).maybeSingle()).data ?? null;
  if (existing?.postclose_summary_md) return { status: 'already written' };
  // Comparison rows that never got a closing quote are closed without a result, never with an invented price.
  await db.from('bot_shadow_ab_ledger').update({ exit_reason: 'no_closing_quote', closed_at: new Date().toISOString() }).eq('user_id', input.userId).eq('mode', input.mode).eq('trade_date', input.tradeDate).eq('track', 'raw').is('closed_at', null);
  const [signals, decisions, orders, ledger] = await Promise.all([
    scope('bot_signals', 'strategy,symbol,direction,risk_passed,risk_reason'), scope('grok_decisions', 'decision,confidence,rationale,risk_flags,est_cost_usd,latency_ms'),
    scope('bot_orders', 'symbol,direction,qty,status,fill_price,exit_price,slippage_usd,pnl_usd,pnl_pct,exit_reason'), scope('bot_shadow_ab_ledger', 'track,strategy,symbol,direction,pnl_usd,pnl_pct,exit_reason,closed_at'),
  ]);
  const s: Rec[] = must(signals, 'read signals'), d: Rec[] = must(decisions, 'read decisions'), o: Rec[] = must(orders, 'read orders'), l: Rec[] = must(ledger, 'read the comparison ledger');
  const gateCost = sum(d, 'est_cost_usd');
  const summary = {
    trade_date: input.tradeDate, mode: input.mode, signals: s.length, passed_risk_guard: s.filter(r => r.risk_passed).length,
    blocked_reasons: Object.entries(s.filter(r => !r.risk_passed).reduce((m: Rec, r) => { const k = String(r.risk_reason ?? 'unknown').slice(0, 80); m[k] = (m[k] ?? 0) + 1; return m; }, {})).slice(0, 12),
    decisions: { approve: d.filter(r => r.decision === 'APPROVE').length, reduce: d.filter(r => r.decision === 'REDUCE').length, skip: d.filter(r => r.decision === 'SKIP').length, llm_errors: d.filter(r => (r.risk_flags ?? []).includes('llm_error')).length },
    raw_track: trackStats(l as any, 'raw'), grok_filtered_track: trackStats(l as any, 'grok_filtered'),
    orders: o.slice(0, 40), total_slippage_usd: cents(sum(o, 'slippage_usd')), realized_pnl_usd: cents(sum(o.filter(r => r.status === 'closed'), 'pnl_usd')), gate_api_cost_usd: Math.round(gateCost * 1e6) / 1e6,
    note: 'raw_track is hypothetical (priced at the mid with the same exit rules); grok_filtered_track is actual fills.',
  };
  const reply = await grok({ model: GROK_REGIME_MODEL, reasoningEffort: 'medium', timeoutMs: 75000, messages: [
    { role: 'system', content: 'Write a concise daily post-mortem in Markdown (under 350 words) for an options bot owner. Use only the numbers provided; never invent trades, prices or causes. Cover: what fired, what the risk guard blocked and why, raw vs Grok-filtered results (win rate, net P&L), slippage, API cost, and one or two factual observations. State that the raw track is hypothetical. No predictions and no advice.' },
    { role: 'user', content: JSON.stringify(summary) },
  ] });
  const spend = Math.round((gateCost + (grokCostUsd(reply.usage) ?? 0)) * 1e6) / 1e6;
  must(await db.from('bot_daily_pnl').upsert({ user_id: input.userId, trade_date: input.tradeDate, mode: input.mode, postclose_summary_md: reply.content.slice(0, 8000), llm_spend_usd: spend,
    raw_pnl_usd: summary.raw_track.netPnlUsd, grok_pnl_usd: summary.realized_pnl_usd, updated_at: new Date().toISOString() }, { onConflict: 'user_id,trade_date,mode' }), 'save the review');
  return { status: 'saved', signals: s.length };
}
