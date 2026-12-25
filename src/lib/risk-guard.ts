// Deterministic risk guard for the bot engine. Pure TypeScript: no imports, no network, no database, no LLM.
// Nothing an LLM returns can widen a cap here: a model's size multiplier is clamped to (0, 1], so it can only shrink a trade.

export type BotMode = 'paper' | 'live';
export type Direction = 'CALL' | 'PUT';
export type AccountType = 'cash' | 'margin';

export const ALPACA_PAPER_URL = 'https://paper-api.alpaca.markets';
export const ALPACA_LIVE_URL = 'https://api.alpaca.markets';

/** Live trading needs BOTH the live mode and the explicit confirmation; anything else is paper. */
export function resolveAlpacaBaseUrl(mode: unknown, liveConfirm: unknown): string {
  return mode === 'live' && liveConfirm === true ? ALPACA_LIVE_URL : ALPACA_PAPER_URL;
}

export type RiskCaps = {
  maxAllocationUsd: number; maxPositionUsd: number; maxDailyLossUsd: number;
  maxConcurrentPositions: number; maxTradesPerDay: number;
  maxSpreadPct: number; minOpenInterest: number; minVolume: number;
  entryCutoffEt: string; flattenTimeEt: string;
};
export const DEFAULT_RISK_CAPS: RiskCaps = {
  maxAllocationUsd: 300, maxPositionUsd: 150, maxDailyLossUsd: 100,
  maxConcurrentPositions: 2, maxTradesPerDay: 6,
  maxSpreadPct: 0.08, minOpenInterest: 100, minVolume: 25,
  entryCutoffEt: '15:00', flattenTimeEt: '15:45',
};
export const DEFAULT_UNIVERSE = ['SPY', 'QQQ', 'NVDA', 'AAPL', 'MSFT', 'META', 'TSLA', 'AMZN', 'AMD', 'GOOGL'];

const num = (value: unknown, fallback: number) => { const n = Number(value); return value != null && Number.isFinite(n) && n >= 0 ? n : fallback; };
/** Maps a bot_settings row to caps. A missing or invalid value falls back to the default, never to "no limit". */
export function capsFromSettings(row: Record<string, unknown> | null | undefined): RiskCaps {
  const r = row ?? {}, d = DEFAULT_RISK_CAPS;
  return {
    maxAllocationUsd: num(r.max_allocation_usd, d.maxAllocationUsd), maxPositionUsd: num(r.max_position_usd, d.maxPositionUsd),
    maxDailyLossUsd: num(r.max_daily_loss_usd, d.maxDailyLossUsd),
    maxConcurrentPositions: Math.floor(num(r.max_concurrent_positions, d.maxConcurrentPositions)),
    maxTradesPerDay: Math.floor(num(r.max_trades_per_day, d.maxTradesPerDay)),
    maxSpreadPct: num(r.max_spread_pct, d.maxSpreadPct), minOpenInterest: num(r.min_open_interest, d.minOpenInterest),
    minVolume: num(r.min_volume, d.minVolume),
    entryCutoffEt: typeof r.entry_cutoff_et === 'string' ? r.entry_cutoff_et : d.entryCutoffEt,
    flattenTimeEt: typeof r.flatten_time_et === 'string' ? r.flatten_time_et : d.flattenTimeEt,
  };
}

// ---------- NYSE clock ----------
const etFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false });
export function etClock(now: Date): { date: string; weekday: string; minutes: number } {
  const p: Record<string, string> = {};
  for (const part of etFormat.formatToParts(now)) p[part.type] = part.value;
  return { date: `${p.year}-${p.month}-${p.day}`, weekday: p.weekday, minutes: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}
const hhmm = (text: string, fallback: number) => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : fallback; };
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
const dow = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
const nth = (y: number, m: number, weekday: number, n: number) => 1 + ((7 + weekday - dow(y, m, 1)) % 7) + (n - 1) * 7;
const lastMonday = (y: number, m: number) => { const last = new Date(Date.UTC(y, m, 0)).getUTCDate(); return last - ((dow(y, m, last) + 6) % 7); };
function easter(y: number): [number, number] {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return [Math.floor((h + l - 7 * m + 114) / 31), ((h + l - 7 * m + 114) % 31) + 1];
}
/** Fixed-date holidays move to Friday from Saturday and to Monday from Sunday; New Year's Day on a Saturday is not observed. */
function observed(y: number, m: number, d: number, skipSaturday = false): string | null {
  const day = dow(y, m, d);
  if (day === 6) return skipSaturday ? null : iso(y, m, d - 1);
  return day === 0 ? iso(y, m, d + 1) : iso(y, m, d);
}
/** Full-day NYSE closures for a year, as Eastern dates. Unscheduled closures are not known here; the broker stays authoritative. */
export function nyseHolidays(year: number): string[] {
  const [em, ed] = easter(year);
  return [
    observed(year, 1, 1, true), iso(year, 1, nth(year, 1, 1, 3)), iso(year, 2, nth(year, 2, 1, 3)), iso(year, em, ed - 2),
    iso(year, 5, lastMonday(year, 5)), observed(year, 6, 19), observed(year, 7, 4), iso(year, 9, nth(year, 9, 1, 1)),
    iso(year, 11, nth(year, 11, 4, 4)), observed(year, 12, 25),
  ].filter((d): d is string => !!d);
}
/** 1:00 PM ET closes: July 3 (when July 4 is Tuesday–Friday), the day after Thanksgiving and a Monday–Thursday Christmas Eve. */
export function nyseEarlyCloses(year: number): string[] {
  const out = [iso(year, 11, nth(year, 11, 4, 4) + 1)];
  if (dow(year, 7, 4) >= 2 && dow(year, 7, 4) <= 5) out.push(iso(year, 7, 3));
  if (dow(year, 12, 24) >= 1 && dow(year, 12, 24) <= 4) out.push(iso(year, 12, 24));
  return out;
}
export function nyseSession(now: Date): { date: string; minutes: number; isTradingDay: boolean; openMin: number; closeMin: number } {
  const { date, weekday, minutes } = etClock(now), year = Number(date.slice(0, 4));
  const isTradingDay = weekday !== 'Sat' && weekday !== 'Sun' && !nyseHolidays(year).includes(date);
  return { date, minutes, isTradingDay, openMin: 570, closeMin: nyseEarlyCloses(year).includes(date) ? 780 : 960 };
}

// ---------- Option contract selection ----------
export type OptionCandidate = {
  symbol: string; type: 'call' | 'put'; expiration: string; strike: number;
  bid: number | null; ask: number | null; delta: number | null; openInterest: number | null; volume: number | null;
};
export type ContractSelection = {
  contract: OptionCandidate; dte: number; mid: number; spreadPct: number; limitPrice: number; costUsd: number;
};
export const DTE_PREFERENCE = [1, 0, 2, 3, 4, 5];
export const DELTA_MIN = 0.2, DELTA_MAX = 0.55, DELTA_TARGET = 0.35;
const cents = (value: number) => Math.round(value * 100) / 100;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

/**
 * Picks one contract or null. A candidate with a missing quote, delta, open interest or volume is rejected, never assumed.
 * `today` is the Eastern trade date; DTE counts calendar days. The limit price is the mid rounded to the cent.
 */
export function selectBestOptionContract(input: { candidates: OptionCandidate[]; direction: Direction; today: string; caps?: Partial<RiskCaps> }): ContractSelection | null {
  const caps = { ...DEFAULT_RISK_CAPS, ...input.caps }, want = input.direction === 'CALL' ? 'call' : 'put';
  const eligible: (ContractSelection & { rank: number; deltaGap: number })[] = [];
  for (const c of input.candidates) {
    if (c.type !== want) continue;
    if (c.bid == null || c.ask == null || c.delta == null || c.openInterest == null || c.volume == null) continue;
    const bid = Number(c.bid), ask = Number(c.ask), delta = Math.abs(Number(c.delta));
    if (!(bid > 0) || !(ask >= bid) || !Number.isFinite(ask) || !Number.isFinite(delta)) continue;
    const mid = (bid + ask) / 2, spreadPct = (ask - bid) / mid, dte = daysBetween(input.today, c.expiration), rank = DTE_PREFERENCE.indexOf(dte);
    if (rank < 0 || ask * 100 > caps.maxPositionUsd || spreadPct > caps.maxSpreadPct) continue;
    if (!(Number(c.openInterest) >= caps.minOpenInterest) || !(Number(c.volume) >= caps.minVolume)) continue;
    if (delta < DELTA_MIN || delta > DELTA_MAX) continue;
    const limitPrice = cents(mid);
    if (!(limitPrice > 0)) continue;
    eligible.push({ contract: c, dte, mid, spreadPct, limitPrice, costUsd: cents(limitPrice * 100), rank, deltaGap: Math.abs(delta - DELTA_TARGET) });
  }
  eligible.sort((a, b) => a.rank - b.rank || a.deltaGap - b.deltaGap || a.spreadPct - b.spreadPct || a.contract.symbol.localeCompare(b.contract.symbol));
  const best = eligible[0];
  if (!best) return null;
  return { contract: best.contract, dte: best.dte, mid: best.mid, spreadPct: best.spreadPct, limitPrice: best.limitPrice, costUsd: best.costUsd };
}

// ---------- Entry guard ----------
export type RiskCode =
  | 'OK' | 'DISABLED' | 'KILL_SWITCH' | 'DAILY_LOSS' | 'MARKET_CLOSED' | 'ENTRY_CUTOFF' | 'FLATTEN_WINDOW' | 'NOT_IN_UNIVERSE'
  | 'MAX_POSITIONS' | 'MAX_TRADES' | 'DUPLICATE_SYMBOL' | 'OPPOSITE_SYMBOL' | 'INVALID_PRICE' | 'POSITION_CAP' | 'ALLOCATION_CAP' | 'SETTLED_FUNDS';
export type RiskInput = {
  now: Date;
  isEnabled: boolean; killSwitchActive: boolean; accountType: AccountType;
  universe: string[]; iwmEnabled: boolean;
  caps: RiskCaps;
  symbol: string; direction: Direction;
  /** Entry limit price per share of the chosen contract (cost of one contract = limitPrice x 100). */
  limitPrice: number;
  /** Open or pending bot positions right now. */
  openPositions: { symbol: string; direction: Direction; notionalUsd: number }[];
  tradesToday: number; realizedPnlUsd: number; unrealizedPnlUsd: number;
  /** Everything spent on entries today, including positions already closed (unsettled until T+1 in a cash account). */
  capitalSpentUsd: number;
  /** Optional model suggestion. Clamped to (0, 1]: it can shrink a trade, never grow it. */
  sizeMult?: number | null;
};
export type RiskResult = {
  allowed: boolean; code: RiskCode; reason: string;
  qty: number; notionalUsd: number;
  /** Open positions must be closed now (flatten time, kill switch or daily loss). */
  flatten: boolean;
  /** The caller must persist the kill switch with this reason. */
  tripKillSwitch: boolean; killSwitchReason: string | null;
};

export function evaluateRiskGuard(input: RiskInput): RiskResult {
  const caps = input.caps, session = nyseSession(input.now), symbol = String(input.symbol ?? '').toUpperCase();
  // Cutoffs can only be earlier than the session close: 60 and 15 minutes before it at the latest.
  const entryCutoff = Math.min(hhmm(caps.entryCutoffEt, 900), session.closeMin - 60);
  const flattenAt = Math.min(hhmm(caps.flattenTimeEt, 945), session.closeMin - 15);
  const dayPnl = (Number(input.realizedPnlUsd) || 0) + (Number(input.unrealizedPnlUsd) || 0);
  const lossHit = dayPnl <= -caps.maxDailyLossUsd;
  const inSession = session.isTradingDay && session.minutes >= session.openMin && session.minutes < session.closeMin;
  const flatten = input.killSwitchActive || lossHit || (session.isTradingDay && session.minutes >= flattenAt);
  const block = (code: RiskCode, reason: string, trip = false): RiskResult => ({
    allowed: false, code, reason, qty: 0, notionalUsd: 0, flatten, tripKillSwitch: trip, killSwitchReason: trip ? reason : null,
  });

  if (input.killSwitchActive) return block('KILL_SWITCH', 'Kill switch is active');
  if (lossHit) return block('DAILY_LOSS', `Daily loss limit reached (${dayPnl.toFixed(2)} vs -${caps.maxDailyLossUsd})`, true);
  if (!input.isEnabled) return block('DISABLED', 'Bot is turned off');
  if (!inSession) return block('MARKET_CLOSED', 'Outside NYSE regular hours');
  if (session.minutes >= flattenAt) return block('FLATTEN_WINDOW', 'Past the flatten time; no new entries');
  if (session.minutes >= entryCutoff) return block('ENTRY_CUTOFF', 'Past the entry cutoff');
  const universe = new Set((input.universe ?? []).map(s => String(s).toUpperCase()).filter(s => s !== 'IWM'));
  if (input.iwmEnabled) universe.add('IWM');
  if (!universe.has(symbol)) return block('NOT_IN_UNIVERSE', `${symbol || 'Symbol'} is not in the enabled universe`);
  const open = input.openPositions ?? [];
  const same = open.find(p => String(p.symbol).toUpperCase() === symbol);
  if (same) return same.direction === input.direction
    ? block('DUPLICATE_SYMBOL', `Already holding ${symbol} ${same.direction}`)
    : block('OPPOSITE_SYMBOL', `Holding the opposite side on ${symbol}`);
  if (open.length >= caps.maxConcurrentPositions) return block('MAX_POSITIONS', `Maximum of ${caps.maxConcurrentPositions} open positions reached`);
  if (!(input.tradesToday < caps.maxTradesPerDay)) return block('MAX_TRADES', `Maximum of ${caps.maxTradesPerDay} trades per day reached`);

  const price = Number(input.limitPrice);
  if (!Number.isFinite(price) || price <= 0) return block('INVALID_PRICE', 'No valid limit price');
  const cost = cents(price * 100);
  const mult = Number(input.sizeMult);
  const sizeMult = input.sizeMult == null || !Number.isFinite(mult) ? 1 : Math.min(1, Math.max(0, mult));
  const positionBudget = Math.min(caps.maxPositionUsd, caps.maxAllocationUsd) * sizeMult;
  if (cost > positionBudget) return block('POSITION_CAP', `One contract ($${cost.toFixed(2)}) is above the position limit ($${positionBudget.toFixed(2)})`);
  const openNotional = open.reduce((sum, p) => sum + Math.max(0, Number(p.notionalUsd) || 0), 0);
  const spent = Math.max(0, Number(input.capitalSpentUsd) || 0);
  if (openNotional + cost > caps.maxAllocationUsd) return block('ALLOCATION_CAP', 'Not enough room left in the allocation limit');
  // Cash accounts settle T+1: money used earlier today cannot fund another entry today.
  const cash = input.accountType !== 'margin';
  if (cash && spent + cost > caps.maxAllocationUsd) return block('SETTLED_FUNDS', 'Settled-funds limit reached for today (cash account, T+1)');
  const room = Math.min(positionBudget, caps.maxAllocationUsd - openNotional, cash ? caps.maxAllocationUsd - spent : Infinity);
  const qty = Math.floor((room + 1e-9) / cost);
  return { allowed: true, code: 'OK', reason: 'Passed all risk checks', qty, notionalUsd: cents(qty * cost), flatten, tripKillSwitch: false, killSwitchReason: null };
}

// ---------- Orders ----------
export type EntryOrder = { symbol: string; qty: string; side: 'buy'; type: 'limit'; time_in_force: 'day'; limit_price: string; client_order_id: string };
/** Entries are limit day orders only. There is no way to build a market entry here. */
export function buildEntryOrder(input: { optionSymbol: string; qty: number; limitPrice: number; clientOrderId: string }): EntryOrder {
  if (!input.optionSymbol || !input.clientOrderId) throw new Error('Entry order needs a contract and a client order id');
  if (!Number.isInteger(input.qty) || input.qty < 1) throw new Error('Entry order needs a whole number of contracts');
  if (!Number.isFinite(input.limitPrice) || input.limitPrice <= 0) throw new Error('Entry order needs a positive limit price');
  return { symbol: input.optionSymbol, qty: String(input.qty), side: 'buy', type: 'limit', time_in_force: 'day', limit_price: cents(input.limitPrice).toFixed(2), client_order_id: input.clientOrderId };
}
