// Signal Desk (voice market assistant): pure rules shared by the server tools and, later, the desk UI.
// Everything here reports impersonal market data; nothing recommends a trade.

/** Built-in xAI voices (verified against the provider's voice list). */
export const VOICE_IDS = ['altair', 'ara', 'atlas', 'aurora', 'carina', 'castor', 'celeste', 'cosmo', 'eve', 'helios', 'helix', 'iris', 'kepler', 'leo', 'liora', 'lumen', 'luna', 'lux', 'naksh', 'orion', 'perseus', 'rex', 'rigel', 'sal', 'sirius', 'ursa', 'zagan', 'zenith'] as const;
export const DEFAULT_VOICE = 'lux';
export const voiceOrDefault = (v: unknown) => (VOICE_IDS as readonly string[]).includes(String(v)) ? String(v) : DEFAULT_VOICE;
export const VOICE_MODEL = 'grok-voice-3.0';
export const IV_UNIVERSE = ['SPY', 'QQQ', 'IWM', 'NVDA', 'AAPL', 'MSFT', 'META', 'TSLA', 'AMZN', 'AMD', 'GOOGL'];
export const MAX_IV_SYMBOLS = 5;
export const TOO_MANY_TICKERS = 'Please ask for up to 5 tickers at a time.';
export const IV_NOTE = 'This is an at-the-money implied volatility snapshot, not a 52-week IV rank.';
export const VOICE_TOOLS = ['get_market_news', 'get_top_movers', 'get_upcoming_events', 'get_implied_volatility'] as const;
export type VoiceTool = typeof VOICE_TOOLS[number];
export type ToolResult =
  | { ok: true; card_type: 'news' | 'movers' | 'events' | 'iv'; data: Record<string, any>; spoken_summary: string; as_of: string | null; data_note: string }
  | { ok: false; error: string };

const SYMBOL = /^[A-Z][A-Z.]{0,5}$/;
/** Trim, uppercase and validate tickers. Anything that is not a plain ticker is rejected, never guessed. */
export function normalizeSymbols(input: unknown, max = MAX_IV_SYMBOLS, required = false): { ok: true; symbols: string[] } | { ok: false; error: string } {
  if (input == null) return required ? { ok: false, error: 'Please name at least one ticker.' } : { ok: true, symbols: [] };
  if (!Array.isArray(input)) return { ok: false, error: 'Tickers must be a list.' };
  const symbols = [...new Set(input.map(s => String(s ?? '').trim().toUpperCase()).filter(Boolean))];
  if (required && !symbols.length) return { ok: false, error: 'Please name at least one ticker.' };
  if (symbols.length > max) return { ok: false, error: TOO_MANY_TICKERS };
  const bad = symbols.filter(s => !SYMBOL.test(s));
  if (bad.length) return { ok: false, error: `Not a valid ticker: ${bad.join(', ').slice(0, 60)}.` };
  return { ok: true, symbols };
}
export const clampInt = (v: unknown, fallback: number, min: number, max: number) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };

/** OCC option symbol: root + YYMMDD + C/P + strike in thousandths (8 digits). */
export function parseOcc(symbol: string): { root: string; expiration: string; type: 'call' | 'put'; strike: number } | null {
  const m = /^([A-Z.]{1,6})(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/.exec(symbol);
  if (!m) return null;
  return { root: m[1], expiration: `20${m[2]}-${m[3]}-${m[4]}`, type: m[5] === 'C' ? 'call' : 'put', strike: Number(m[6]) / 1000 };
}
const positive = (v: unknown) => { const n = Number(v); return v != null && Number.isFinite(n) && n > 0 ? n : null; };
const finite = (v: unknown) => { const n = Number(v); return v != null && Number.isFinite(n) ? n : null; };
export type AtmIv = { expiration: string; strike: number; callIv: number | null; putIv: number | null; atmIv: number; callDelta: number | null; putDelta: number | null; snapshotTime: string | null };
/**
 * ATM nearest-expiration IV snapshot: nearest expiration on or after today, the strike closest to the underlying price,
 * and the average of that strike's call and put implied volatility (or whichever exists). Missing IV gives null, never an estimate.
 */
export function pickAtmIv(snapshots: Record<string, any>, spot: number, today: string): AtmIv | null {
  if (!(spot > 0)) return null;
  const contracts = Object.entries(snapshots ?? {}).map(([symbol, snap]) => ({ occ: parseOcc(symbol), snap })).filter(c => c.occ && c.occ.expiration >= today) as { occ: NonNullable<ReturnType<typeof parseOcc>>; snap: any }[];
  if (!contracts.length) return null;
  const expiration = contracts.map(c => c.occ.expiration).sort()[0];
  const near = contracts.filter(c => c.occ.expiration === expiration);
  const strike = [...new Set(near.map(c => c.occ.strike))].sort((a, b) => Math.abs(a - spot) - Math.abs(b - spot) || a - b)[0];
  const side = (type: 'call' | 'put') => near.find(c => c.occ.strike === strike && c.occ.type === type)?.snap;
  const call = side('call'), put = side('put'), callIv = positive(call?.impliedVolatility), putIv = positive(put?.impliedVolatility);
  if (callIv == null && putIv == null) return null;
  const times = [call?.latestQuote?.t, put?.latestQuote?.t].filter((t): t is string => typeof t === 'string').sort();
  return { expiration, strike, callIv, putIv, atmIv: callIv != null && putIv != null ? (callIv + putIv) / 2 : (callIv ?? putIv)!,
    callDelta: finite(call?.greeks?.delta), putDelta: finite(put?.greeks?.delta), snapshotTime: times.at(-1) ?? null };
}

export const etTime = (iso: string | Date | null | undefined) => {
  const d = iso ? new Date(iso) : null;
  return d && Number.isFinite(d.getTime()) ? `${d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} ET` : 'time unavailable';
};
const pct = (v: number) => `${v > 0 ? 'up' : v < 0 ? 'down' : 'flat at'} ${Math.abs(v).toFixed(v === 0 ? 0 : 2)}%`.replace('flat at 0%', 'flat');
export const feedNote = (stockFeed: string, optionsFeed?: string) => [
  stockFeed === 'iex' ? 'Stock prices: IEX feed.' : stockFeed === 'delayed_sip' ? 'Stock prices: consolidated feed, delayed 15 minutes.' : 'Stock prices: consolidated feed.',
  ...(optionsFeed ? [optionsFeed === 'indicative' ? 'Indicative feed: delayed and modified quotes.' : 'Options: OPRA feed.'] : []),
].join(' ');

/** Which refresh jobs are due on a 5-minute tick. Off-hours ticks do nothing except on the half hour, so the database can rest. */
export function refreshJobs(session: { minutes: number; isTradingDay: boolean; openMin: number; closeMin: number }, hasEventsKey: boolean): ('movers' | 'news' | 'iv' | 'events')[] {
  const m = session.minutes, jobs: ('movers' | 'news' | 'iv' | 'events')[] = [];
  const busy = session.isTradingDay && m >= 480 && m < 1020; // 8:00 AM–5:00 PM ET
  if (busy || m % 30 < 5) jobs.push('movers', 'news');
  if (session.isTradingDay && m >= session.openMin && m < session.closeMin + 5) jobs.push('iv');
  if (hasEventsKey && session.isTradingDay && ((m >= 360 && m < 365) || (m >= 1020 && m < 1025))) jobs.push('events');
  return jobs;
}

export const firstName = (fullName: unknown) => { const n = String(fullName ?? '').trim().split(/\s+/)[0] ?? ''; return /^[\p{L}][\p{L}'-]{0,29}$/u.test(n) ? n : ''; };
export type BriefingInput = {
  fullName?: string | null; marketOpen: boolean; asOf: string;
  spyPct: number | null; qqqPct: number | null;
  gainer?: { symbol: string; percent_change: number } | null; loser?: { symbol: string; percent_change: number } | null;
  nextMacro?: { title: string; event_date: string; event_time?: string | null } | null; earnings?: string[];
};
/** The greeting uses the member's first name only; the market content is identical for every member. */
export function buildBriefing(input: BriefingInput): { greeting_text: string; briefing_text: string } {
  const name = firstName(input.fullName), greeting = name ? `Welcome back, ${name}.` : 'Welcome back.';
  const parts = [input.marketOpen ? 'Markets are open.' : 'Markets are closed.'];
  const tape = [input.spyPct != null ? `SPY is ${pct(input.spyPct)}` : null, input.qqqPct != null ? `QQQ is ${pct(input.qqqPct)}` : null].filter(Boolean);
  if (tape.length) parts.push(`${tape.join(' and ')} ${input.marketOpen ? `as of ${etTime(input.asOf)}` : 'at the last close'}.`);
  const movers = [input.gainer ? `${input.gainer.symbol} leads gainers, ${pct(input.gainer.percent_change)}` : null, input.loser ? `${input.loser.symbol} leads losers, ${pct(input.loser.percent_change)}` : null].filter(Boolean);
  if (movers.length) parts.push(`${movers.join('; ')}.`);
  if (input.nextMacro) parts.push(`Next scheduled release: ${input.nextMacro.title} on ${input.nextMacro.event_date}.`);
  if (input.earnings?.length) parts.push(`Earnings in the next two days: ${input.earnings.slice(0, 4).join(', ')}.`);
  let body = parts.join(' ');
  while (body.length > 340 && parts.length > 2) { parts.pop(); body = parts.join(' '); }
  return { greeting_text: greeting, briefing_text: `${greeting} ${body} How can I assist you?` };
}
