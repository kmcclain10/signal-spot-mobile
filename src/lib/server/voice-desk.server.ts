// Signal Desk backend: cached market data, the four read-only tools, voice session tokens and the welcome briefing.
// It never places, changes or cancels an order: every broker request below is a GET against an allowlist.
import { nyseSession } from '@/lib/risk-guard';
import { marketStatus } from '@/lib/market-hours';
import { IV_NOTE, IV_UNIVERSE, MAX_IV_SYMBOLS, VOICE_MODEL, buildBriefing, clampInt, etTime, feedNote, normalizeSymbols, pickAtmIv, refreshJobs, voiceOrDefault, type ToolResult, type VoiceTool } from '@/lib/voice-desk';

type Rec = Record<string, any>;
type Get = (path: string) => Promise<any>;
type Api = { call: (path: string, method?: string, body?: undefined, marketData?: boolean) => Promise<any> };
export type DeskDeps = { db: any; get?: Get; now?: Date; fetcher?: typeof fetch; /** Service client for the staff-only runtime settings, so members and staff read the same feeds. */ settingsDb?: any };
const XAI = 'https://api.x.ai';
const ALLOWED = /^\/(v2\/stocks\/snapshots|v1beta1\/(news|screener\/stocks\/(movers|most-actives)|options\/snapshots\/[A-Z.]{1,6}))$/;
const must = <T,>(r: { data: T; error: any }, what: string): T => { if (r.error) throw new Error(`Could not ${what}`); return r.data; };
const num = (v: unknown) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) ? n : null; };

/** Market-data-only reader. It is handed GET access to five data paths and nothing else. */
export function marketGet(api: Api): Get {
  return async (path) => {
    if (!ALLOWED.test(path.split('?')[0])) throw new Error('Signal Desk access is restricted to market data.');
    return api.call(path, 'GET', undefined, true);
  };
}
/** Reuses an existing Alpaca paper connection (the member's own first) for read-only market data. Connections are never changed. */
async function resolveGet(deps: DeskDeps, userId?: string): Promise<Get> {
  if (deps.get) return deps.get;
  const { iwmAlpaca } = await import('@/lib/server/iwm-alpaca.server');
  const owners: Rec[] = must(await deps.db.from('connections').select('user_id').eq('provider', 'alpaca').eq('environment', 'paper').order('created_at').limit(20), 'read connections');
  for (const id of new Set<string>([...(userId ? [userId] : []), ...owners.map(o => String(o.user_id))])) {
    try { return marketGet(await iwmAlpaca(deps.db, id, undefined, 'paper')); } catch { /* try the next connection */ }
  }
  throw new Error('No Alpaca paper connection is available for market data');
}
async function config(db: any): Promise<Rec> { return must(await db.from('voice_runtime_config').select('*').maybeSingle(), 'read voice settings') ?? {}; }

// ---------- Cache refresh (never writes placeholder numbers; an upstream error leaves the previous rows in place) ----------
async function refreshMovers(db: any, get: Get, stockFeed: string) {
  const [movers, actives] = await Promise.all([get('/v1beta1/screener/stocks/movers?top=10'), get('/v1beta1/screener/stocks/most-actives?by=volume&top=10')]);
  const fetched_at = new Date().toISOString(), note = 'Screener: consolidated market data. Before the open it shows the previous session.';
  const rows = (kind: string, list: any, updated: unknown) => (Array.isArray(list) ? list : []).filter((r: Rec) => typeof r?.symbol === 'string').map((r: Rec, i: number) => ({
    kind, rank: i + 1, symbol: r.symbol, price: num(r.price), change: num(r.change), percent_change: num(r.percent_change), volume: num(r.volume), trade_count: num(r.trade_count),
    source_last_updated: typeof updated === 'string' ? updated : null, fetched_at, feed_note: note }));
  const sets: [string, Rec[]][] = [['gainers', rows('gainers', movers?.gainers, movers?.last_updated)], ['losers', rows('losers', movers?.losers, movers?.last_updated)], ['most_actives', rows('most_actives', actives?.most_actives, actives?.last_updated)]];
  let written = 0;
  for (const [kind, list] of sets) {
    if (!list.length) continue; // keep the previous list rather than blanking it
    must(await db.from('market_movers_cache').upsert(list, { onConflict: 'kind,rank' }), 'save movers');
    must(await db.from('market_movers_cache').delete().eq('kind', kind).gt('rank', list.length), 'trim movers');
    written += list.length;
  }
  void stockFeed;
  return written;
}
async function refreshNews(db: any, get: Get) {
  const result = await get('/v1beta1/news?limit=50&sort=desc');
  const rows = (Array.isArray(result?.news) ? result.news : []).filter((n: Rec) => Number.isFinite(Number(n?.id)) && typeof n?.headline === 'string' && n.headline && typeof n?.created_at === 'string').map((n: Rec) => ({
    id: Number(n.id), headline: String(n.headline).slice(0, 500), summary: typeof n.summary === 'string' ? n.summary.slice(0, 1500) : null, source: n.source ?? null, author: n.author ?? null,
    url: typeof n.url === 'string' && /^https:\/\//.test(n.url) ? n.url : null, symbols: Array.isArray(n.symbols) ? n.symbols.map(String).slice(0, 30) : [],
    created_at_source: n.created_at, updated_at_source: n.updated_at ?? null, fetched_at: new Date().toISOString() }));
  if (!rows.length) return 0;
  must(await db.from('market_news_cache').upsert(rows, { onConflict: 'id' }), 'save news');
  const cutoff: Rec[] = must(await db.from('market_news_cache').select('created_at_source').order('created_at_source', { ascending: false }).order('id', { ascending: false }).range(300, 300), 'read news');
  if (cutoff[0]) must(await db.from('market_news_cache').delete().lte('created_at_source', cutoff[0].created_at_source), 'trim news');
  return rows.length;
}
const snapshotsOf = (result: any) => (result?.snapshots ?? result ?? {}) as Rec;
/** ATM nearest-expiration IV for each symbol; symbols without a price or ATM implied volatility come back as unavailable. */
export async function fetchIv(db: any, get: Get, symbols: string[], cfg: Rec, now: Date) {
  const stockFeed = cfg.stock_feed ?? 'iex', optionsFeed = cfg.options_feed ?? 'indicative', today = nyseSession(now).date;
  const stocks = snapshotsOf(await get(`/v2/stocks/snapshots?${new URLSearchParams({ symbols: symbols.join(','), feed: stockFeed })}`));
  const rows: Rec[] = [], unavailable: string[] = [];
  await Promise.all(symbols.map(async (symbol) => {
    const spot = num(stocks[symbol]?.latestTrade?.p);
    if (!spot || spot <= 0) { unavailable.push(symbol); return; }
    try {
      const chain: Rec = {}; let token: string | undefined;
      // Only strikes near the money over the next weeks are needed to find the nearest expiration's ATM pair.
      const range = { strike_price_gte: (spot * 0.97).toFixed(2), strike_price_lte: (spot * 1.03).toFixed(2), expiration_date_gte: today, expiration_date_lte: new Date(now.getTime() + 45 * 86400000).toISOString().slice(0, 10) };
      for (let page = 0; page < 6; page++) {
        const r = await get(`/v1beta1/options/snapshots/${symbol}?${new URLSearchParams({ feed: optionsFeed, limit: '1000', ...range, ...(token ? { page_token: token } : {}) })}`);
        Object.assign(chain, r?.snapshots ?? {});
        token = typeof r?.next_page_token === 'string' && r.next_page_token ? r.next_page_token : undefined;
        if (!token) break;
      }
      const atm = pickAtmIv(chain, spot, today);
      if (!atm) { unavailable.push(symbol); return; }
      rows.push({ symbol, expiration_date: atm.expiration, underlying_price: spot, atm_strike: atm.strike, atm_call_iv: atm.callIv, atm_put_iv: atm.putIv, atm_iv: atm.atmIv,
        atm_call_delta: atm.callDelta, atm_put_delta: atm.putDelta, feed: optionsFeed, snapshot_time: atm.snapshotTime, fetched_at: now.toISOString() });
    } catch { unavailable.push(symbol); }
  }));
  if (rows.length) {
    must(await db.from('ticker_iv_cache').upsert(rows, { onConflict: 'symbol,expiration_date' }), 'save implied volatility');
    // Daily history is kept for a possible future IV-rank feature; nothing reads or displays it yet.
    await db.from('ticker_iv_daily_history').upsert(rows.map(r => ({ symbol: r.symbol, trade_date: today, atm_iv: r.atm_iv, feed: r.feed })), { onConflict: 'symbol,trade_date' });
  }
  return { rows, unavailable };
}
const field = (row: Rec, ...keys: string[]) => { for (const k of keys) if (row?.[k] != null && row[k] !== '') return row[k]; return null; };
async function refreshEvents(db: any, now: Date, fetcher: typeof fetch) {
  const key = process.env['FMP_API_KEY'];
  if (!key) return 0;
  const from = nyseSession(now).date, to = new Date(now.getTime() + 14 * 86400000).toISOString().slice(0, 10), fetched_at = now.toISOString();
  const load = async (path: string, extra: Record<string, string> = {}) => {
    const r = await fetcher(`https://financialmodelingprep.com/stable/${path}?${new URLSearchParams({ from, to, ...extra, apikey: key })}`);
    if (!r.ok) { await r.body?.cancel(); throw new Error(`Calendar request failed (${r.status})`); }
    const body = await r.json();
    if (Array.isArray(body) && body[0]) console.log(`[signal-desk] ${path} fields: ${Object.keys(body[0]).join(',')}`); // field names only, to verify the mapping
    return Array.isArray(body) ? body as Rec[] : [];
  };
  const [earnings, macro] = await Promise.all([load('earnings-calendar'), load('economic-calendar', { country: 'US' })]);
  const day = (v: unknown) => /^\d{4}-\d{2}-\d{2}/.test(String(v ?? '')) ? String(v).slice(0, 10) : null;
  const rows = [
    ...earnings.map(e => ({ symbol: field(e, 'symbol'), date: day(field(e, 'date')), e })).filter(x => typeof x.symbol === 'string' && x.date).map(({ symbol, date, e }) => ({
      event_key: `earnings|${date}|${symbol}`, event_type: 'earnings', event_date: date, event_time: field(e, 'time', 'reportTime'), symbol, title: `${symbol} earnings`, country: 'US', impact: null,
      eps_estimated: num(field(e, 'epsEstimated', 'epsEstimate')), eps_actual: num(field(e, 'epsActual', 'eps')), revenue_estimated: num(field(e, 'revenueEstimated', 'revenueEstimate')), revenue_actual: num(field(e, 'revenueActual', 'revenue')), source: 'FMP', fetched_at })),
    ...macro.map(e => ({ title: field(e, 'event', 'name'), date: day(field(e, 'date')), e })).filter(x => typeof x.title === 'string' && x.date).map(({ title, date, e }) => ({
      event_key: `macro|${date}|${String(title).slice(0, 120)}`, event_type: 'macro', event_date: date, event_time: String(field(e, 'date') ?? '').slice(11, 16) || null, symbol: null, title: String(title).slice(0, 200), country: field(e, 'country') ?? 'US', impact: field(e, 'impact'),
      eps_estimated: null, eps_actual: null, revenue_estimated: null, revenue_actual: null, source: 'FMP', fetched_at })),
  ];
  const unique = [...new Map(rows.map(r => [r.event_key, r])).values()];
  for (let i = 0; i < unique.length; i += 500) must(await db.from('market_events_cache').upsert(unique.slice(i, i + 500), { onConflict: 'event_key' }), 'save events');
  must(await db.from('market_events_cache').delete().lt('event_date', from), 'trim past events');
  return unique.length;
}
/** One scheduler tick. `job` forces a job for a test run; otherwise the clock decides what is due. */
export async function runMarketRefresh(input: { job?: string } = {}, deps?: Partial<DeskDeps>) {
  const now = deps?.now ?? new Date(), hasKey = !!process.env['FMP_API_KEY'];
  const all = ['movers', 'news', 'iv', 'events'] as const;
  const jobs = input.job === 'all' ? [...all] : all.includes(input.job as any) ? [input.job as typeof all[number]] : refreshJobs(nyseSession(now), hasKey);
  if (!jobs.length) return { status: 'nothing due', jobs: [] };
  const db = deps?.db ?? (await import('@/integrations/supabase/client.server')).supabaseAdmin;
  const cfg = await config(db), results: Rec = {}, errors: Rec = {};
  let get: Get | null = null;
  const reader = async () => (get ??= await resolveGet({ db, get: deps?.get }));
  for (const job of jobs) {
    try {
      if (job === 'movers') results.movers = await refreshMovers(db, await reader(), cfg.stock_feed ?? 'iex');
      if (job === 'news') results.news = await refreshNews(db, await reader());
      if (job === 'iv') { const r = await fetchIv(db, await reader(), IV_UNIVERSE, cfg, now); results.iv = r.rows.length; if (r.unavailable.length) results.iv_unavailable = r.unavailable; }
      if (job === 'events') results.events = hasKey ? await refreshEvents(db, now, deps?.fetcher ?? fetch) : 'skipped: no calendar provider key';
    } catch (e) { errors[job] = e instanceof Error ? e.message.slice(0, 200) : 'failed'; console.error(`[signal-desk] ${job} refresh failed; previous data kept`); }
  }
  return { status: Object.keys(errors).length ? 'partial' : 'ok', jobs, results, errors };
}

// ---------- Tools ----------
/** Members get the desk only when it is switched on; staff can always use it for the internal preview. */
export async function deskAccess(userDb: any, userId: string): Promise<boolean> {
  const admin = await userDb.rpc('has_role', { _user_id: userId, _role: 'admin' });
  if (!admin.error && admin.data === true) return true;
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const cfg = await config(supabaseAdmin);
  return cfg.feature_enabled === true && cfg.global_kill_switch !== true;
}
const latest = (rows: Rec[], key: string) => rows.map(r => r[key]).filter(Boolean).sort().at(-1) ?? null;
export async function runVoiceTool(tool: VoiceTool, args: Rec, deps: DeskDeps & { userId?: string }): Promise<ToolResult> {
  const { db } = deps, now = deps.now ?? new Date(), cfg = await config(deps.settingsDb ?? db), stockFeed = cfg.stock_feed ?? 'iex';
  if (tool === 'get_market_news') {
    const s = normalizeSymbols(args.symbols); if (!s.ok) return s;
    let q = db.from('market_news_cache').select('id,headline,summary,source,url,symbols,created_at_source,fetched_at').order('created_at_source', { ascending: false }).order('id', { ascending: false }).limit(clampInt(args.limit, 5, 1, 10));
    if (s.symbols.length) q = q.overlaps('symbols', s.symbols);
    const items: Rec[] = must(await q, 'read news');
    if (!items.length) return { ok: true, card_type: 'news', data: { items: [], symbols: s.symbols }, spoken_summary: 'No headlines are available right now.', as_of: null, data_note: 'News: Alpaca news feed.' };
    const asOf = latest(items, 'fetched_at');
    return { ok: true, card_type: 'news', data: { items, symbols: s.symbols }, as_of: asOf, data_note: 'News: Alpaca news feed; headlines can lag by up to 15 minutes.',
      spoken_summary: `Latest headline, as of ${etTime(asOf)}: ${items[0].headline}${items[1] ? ` Also: ${items[1].headline}` : ''}` };
  }
  if (tool === 'get_top_movers') {
    const list = ['gainers', 'losers', 'most_actives', 'all'].includes(args.list) ? args.list : 'all', limit = clampInt(args.limit, 5, 1, 10);
    let q = db.from('market_movers_cache').select('kind,rank,symbol,price,change,percent_change,volume,trade_count,source_last_updated,feed_note').lte('rank', limit).order('kind').order('rank');
    if (list !== 'all') q = q.eq('kind', list);
    const rows: Rec[] = must(await q, 'read movers');
    const of = (kind: string) => rows.filter(r => r.kind === kind), g = of('gainers')[0], l = of('losers')[0], a = of('most_actives')[0];
    if (!rows.length) return { ok: true, card_type: 'movers', data: { gainers: [], losers: [], most_actives: [] }, spoken_summary: 'Mover data is not available right now.', as_of: null, data_note: 'Screener data unavailable.' };
    const asOf = latest(rows, 'source_last_updated'), says = [g && `${g.symbol} leads gainers at ${Number(g.percent_change).toFixed(1)}%`, l && `${l.symbol} leads losers at ${Number(l.percent_change).toFixed(1)}%`, a && `${a.symbol} is the most active by volume`].filter(Boolean);
    return { ok: true, card_type: 'movers', data: { gainers: of('gainers'), losers: of('losers'), most_actives: of('most_actives') }, as_of: asOf, data_note: rows[0].feed_note ?? 'Screener: consolidated market data.',
      spoken_summary: `As of ${etTime(asOf)}, ${says.join('; ')}.` };
  }
  if (tool === 'get_upcoming_events') {
    const s = normalizeSymbols(args.symbols); if (!s.ok) return s;
    const include = ['earnings', 'macro', 'all'].includes(args.include) ? args.include : 'all', today = nyseSession(now).date, until = new Date(now.getTime() + clampInt(args.days_ahead, 7, 1, 14) * 86400000).toISOString().slice(0, 10);
    let q = db.from('market_events_cache').select('event_type,event_date,event_time,symbol,title,country,impact,eps_estimated,eps_actual,revenue_estimated,revenue_actual,source,fetched_at').gte('event_date', today).lte('event_date', until).order('event_date').order('event_key').limit(40);
    if (include !== 'all') q = q.eq('event_type', include);
    if (s.symbols.length) q = q.in('symbol', s.symbols);
    const events: Rec[] = must(await q, 'read events');
    if (!events.length) return { ok: true, card_type: 'events', data: { events: [] }, spoken_summary: 'Calendar data is not available yet.', as_of: null, data_note: 'Calendar data not available yet.' };
    const asOf = latest(events, 'fetched_at'), first = events[0];
    return { ok: true, card_type: 'events', data: { events }, as_of: asOf, data_note: `Calendar source: ${first.source}. Dates can change.`,
      spoken_summary: `${events.length} scheduled ${events.length === 1 ? 'event' : 'events'} through ${until}. Next: ${first.title} on ${first.event_date}. Calendar as of ${etTime(asOf)}.` };
  }
  const s = normalizeSymbols(args.symbols, MAX_IV_SYMBOLS, true); if (!s.ok) return s;
  const optionsFeed = cfg.options_feed ?? 'indicative', today = nyseSession(now).date, fresh = new Date(now.getTime() - 5 * 60000).toISOString();
  const cached: Rec[] = must(await db.from('ticker_iv_cache').select('*').in('symbol', s.symbols).eq('feed', optionsFeed).gte('expiration_date', today).gte('fetched_at', fresh).order('expiration_date'), 'read implied volatility');
  const bySymbol = new Map<string, Rec>(); for (const r of cached) if (!bySymbol.has(r.symbol)) bySymbol.set(r.symbol, r);
  const missing = s.symbols.filter(sym => !bySymbol.has(sym)); let unavailable: string[] = [];
  if (missing.length) {
    try {
      const { supabaseAdmin } = deps.get ? { supabaseAdmin: db } : await import('@/integrations/supabase/client.server');
      const got = await fetchIv(supabaseAdmin, await resolveGet({ db: supabaseAdmin, get: deps.get }, deps.userId), missing, cfg, now);
      for (const r of got.rows) bySymbol.set(r.symbol, r); unavailable = got.unavailable;
    } catch { unavailable = missing; }
  }
  const tickers = s.symbols.filter(sym => bySymbol.has(sym)).map(sym => bySymbol.get(sym)!);
  const note = `${feedNote(stockFeed, optionsFeed)} ${IV_NOTE}`;
  if (!tickers.length) return { ok: true, card_type: 'iv', data: { tickers: [], unavailable, stock_feed: stockFeed }, spoken_summary: `Implied volatility is not available for ${unavailable.join(', ')} right now.`, as_of: null, data_note: note };
  const asOf = latest(tickers, 'fetched_at');
  return { ok: true, card_type: 'iv', data: { tickers, unavailable, stock_feed: stockFeed }, as_of: asOf, data_note: note,
    spoken_summary: `At-the-money, nearest-expiration implied volatility snapshot as of ${etTime(asOf)}${optionsFeed === 'indicative' ? ', indicative and delayed' : ''}: ${tickers.map(t => `${t.symbol} ${(Number(t.atm_iv) * 100).toFixed(1)}%`).join(', ')}.${unavailable.length ? ` Not available: ${unavailable.join(', ')}.` : ''} This is not a 52-week IV rank.` };
}

// ---------- Voice sessions ----------
const SESSION_MESSAGES: Record<string, string> = {
  disabled: 'The Signal Desk is not available on this account yet.', paused: 'Voice is paused right now.', spend_cap: 'Voice is paused for today.',
  busy: 'The desk is assisting other members right now.', plan: 'The Signal Desk needs an active plan.', quota: "You've reached today's voice minutes.", token: 'Voice could not start. Please try again.',
};
const REFUSAL_KINDS = ['quota', 'busy', 'spend_cap', 'paused', 'plan', 'disabled'];
/** Checks every cap, then mints a 5-minute browser token. The provider key itself never leaves the server. */
export async function startVoiceSession(admin: any, userId: string, mode: string, fetcher: typeof fetch = fetch) {
  const started: Rec = must(await admin.rpc('voice_session_start', { _user: userId, _mode: mode }), 'start the voice session');
  if (!started?.ok) {
    const code = String(started?.code ?? 'disabled');
    // Refusals are counted for the staff usage view. A failed write never changes the answer the member gets.
    try { if (REFUSAL_KINDS.includes(code)) await admin.from('voice_events').insert({ user_id: userId, kind: code }); } catch { /* telemetry only */ }
    return { ok: false as const, code, message: SESSION_MESSAGES[code] ?? SESSION_MESSAGES.disabled };
  }
  const fail = async () => { await admin.rpc('voice_session_end', { _user: userId, _session: started.session_id, _reason: 'token_failed', _turns: 0 }); return { ok: false as const, code: 'token', message: SESSION_MESSAGES.token }; };
  const key = process.env['XAI_API_KEY'];
  if (!key) return fail();
  try {
    const r = await fetcher(`${XAI}/v1/realtime/client_secrets`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ expires_after: { seconds: 300 } }), signal: AbortSignal.timeout(10000) });
    if (!r.ok) { await r.body?.cancel(); return fail(); }
    const body: any = await r.json();
    if (typeof body?.value !== 'string' || !body.value) return fail();
    return { ok: true as const, token: body.value as string, expires_at: Number(body.expires_at) || null, session_id: String(started.session_id), model: VOICE_MODEL, voice: voiceOrDefault(started.voice), remaining_minutes_today: Number(started.remaining_minutes_today) };
  } catch { return fail(); }
}
export async function touchVoiceSession(admin: any, userId: string, sessionId: string) {
  const r: Rec = must(await admin.rpc('voice_session_touch', { _user: userId, _session: sessionId }), 'update the voice session');
  return { ok: r?.ok === true, code: r?.code ?? null, remaining_minutes_today: Number(r?.remaining_minutes_today ?? 0) };
}
export async function endVoiceSession(admin: any, userId: string, sessionId: string, reason: string, textTurns: number) {
  const r: Rec = must(await admin.rpc('voice_session_end', { _user: userId, _session: sessionId, _reason: reason, _turns: textTurns }), 'end the voice session');
  return { ok: r?.ok === true, duration_seconds: Number(r?.duration_seconds ?? 0), cost_estimate_usd: Number(r?.cost_estimate_usd ?? 0) };
}

// ---------- Welcome briefing ----------
const BUCKET = 'briefing-audio';
async function sha256(text: string) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join(''); }
/** Cached text-to-speech: each distinct briefing and voice is generated once, then replayed from private storage. */
async function briefingAudio(admin: any, text: string, voice: string, fetcher: typeof fetch): Promise<string | null> {
  try {
    const hash = await sha256(`${voice}|${text}`), path = `${voice}/${hash}.mp3`;
    const hit = await admin.from('briefing_audio_cache').select('storage_path').eq('text_hash', hash).maybeSingle();
    if (!hit.data) {
      const key = process.env['XAI_API_KEY']; if (!key) return null;
      const r = await fetcher(`${XAI}/v1/tts`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ text, voice_id: voice, language: 'en' }), signal: AbortSignal.timeout(20000) });
      if (!r.ok) { await r.body?.cancel(); return null; }
      const audio = await r.arrayBuffer();
      if (audio.byteLength < 500 || audio.byteLength > 2_000_000) return null;
      const up = await admin.storage.from(BUCKET).upload(path, audio, { contentType: 'audio/mpeg', upsert: true });
      if (up.error) return null;
      await admin.from('briefing_audio_cache').upsert({ text_hash: hash, voice_name: voice, storage_path: path, char_count: text.length }, { onConflict: 'text_hash' });
    }
    const signed = await admin.storage.from(BUCKET).createSignedUrl(hit.data?.storage_path ?? path, 600);
    return signed.data?.signedUrl ?? null;
  } catch { return null; }
}
export async function welcomeBriefing(deps: DeskDeps & { userDb: any; userId: string; audio: boolean }) {
  const { db: admin, userDb, userId } = deps, now = deps.now ?? new Date(), cfg = await config(admin), stockFeed = cfg.stock_feed ?? 'iex';
  const today = nyseSession(now).date, twoDays = new Date(now.getTime() + 2 * 86400000).toISOString().slice(0, 10);
  const [profile, prefs, movers, macro, earnings] = await Promise.all([
    userDb.from('profiles').select('full_name').eq('user_id', userId).maybeSingle(),
    userDb.from('user_voice_prefs').select('voice_name,briefing_enabled,muted').eq('user_id', userId).maybeSingle(),
    userDb.from('market_movers_cache').select('kind,rank,symbol,price,change,percent_change,source_last_updated').in('kind', ['gainers', 'losers']).lte('rank', 3).order('kind').order('rank'),
    userDb.from('market_events_cache').select('title,event_date,event_time,impact').eq('event_type', 'macro').gte('event_date', today).order('event_date').order('event_key').limit(1),
    userDb.from('market_events_cache').select('symbol,event_date').eq('event_type', 'earnings').in('symbol', IV_UNIVERSE).gte('event_date', today).lte('event_date', twoDays).order('event_date').limit(6),
  ]);
  const open = marketStatus(now).phase === 'open' && nyseSession(now).isTradingDay;
  let tape: Rec[] = [];
  try {
    const snaps = snapshotsOf(await (await resolveGet({ db: admin, get: deps.get }, userId))(`/v2/stocks/snapshots?${new URLSearchParams({ symbols: 'SPY,QQQ', feed: stockFeed })}`));
    tape = ['SPY', 'QQQ'].map(symbol => {
      const snap = snaps[symbol], prev = num(snap?.prevDailyBar?.c), last = open ? num(snap?.latestTrade?.p) : num(snap?.dailyBar?.c);
      return { symbol, price: last, percent_change: prev && last ? Number(((last / prev - 1) * 100).toFixed(2)) : null, basis: open ? 'latest' : 'last close' };
    });
  } catch { /* the briefing simply omits the index line */ }
  const moverRows: Rec[] = movers.data ?? [], gainer = moverRows.find(r => r.kind === 'gainers' && r.percent_change != null), loser = moverRows.find(r => r.kind === 'losers' && r.percent_change != null);
  const script = buildBriefing({ fullName: profile.data?.full_name, marketOpen: open, asOf: new Date(Math.floor(now.getTime() / 300000) * 300000).toISOString(), spyPct: tape[0]?.percent_change ?? null, qqqPct: tape[1]?.percent_change ?? null,
    gainer: gainer ? { symbol: gainer.symbol, percent_change: Number(gainer.percent_change) } : null, loser: loser ? { symbol: loser.symbol, percent_change: Number(loser.percent_change) } : null,
    nextMacro: macro.data?.[0] ?? null, earnings: [...new Set<string>((earnings.data ?? []).map((e: Rec) => String(e.symbol)))] });
  const wantAudio = deps.audio && prefs.data?.briefing_enabled !== false && prefs.data?.muted !== true;
  const audio_url = wantAudio ? await briefingAudio(admin, script.briefing_text, voiceOrDefault(prefs.data?.voice_name), deps.fetcher ?? fetch) : null;
  return { ...script, cards: { tape, movers: { gainers: moverRows.filter(r => r.kind === 'gainers'), losers: moverRows.filter(r => r.kind === 'losers') }, events: { macro: macro.data ?? [], earnings: earnings.data ?? [] } },
    audio_url, stock_feed: String(stockFeed), as_of: now.toISOString(), data_note: `${feedNote(stockFeed)} Movers: consolidated screener. Informational market data only — not investment advice.` };
}

// ---------- Desk screen: availability, preferences, voice preview ----------
export const VOICE_PREVIEW_LINE = 'Welcome back. Markets are calm this morning. How can I assist you?';
/** What the docked desk needs to draw itself. Members who cannot use the desk get `available: false` and nothing else. */
export async function deskState(admin: any, userDb: any, userId: string, now = new Date()) {
  const [role, cfg] = await Promise.all([userDb.rpc('has_role', { _user_id: userId, _role: 'admin' }), config(admin)]);
  const staff = !role.error && role.data === true;
  if (!staff && !(cfg.feature_enabled === true && cfg.global_kill_switch !== true)) return { available: false as const };
  const [prefs, quota] = await Promise.all([
    userDb.from('user_voice_prefs').select('voice_name,briefing_enabled,muted,accent,preferred_mode,notice_acknowledged_at').eq('user_id', userId).maybeSingle(),
    userDb.from('voice_usage_quotas').select('daily_minute_cap,minutes_used_today,day_key,voice_disabled').eq('user_id', userId).maybeSingle(),
  ]);
  let cap = quota.data ? Number(quota.data.daily_minute_cap) : null;
  if (cap == null) {
    // No voice session yet: show the allowance the first session will get.
    const [tier, trial, grant] = await Promise.all([admin.rpc('plan_tier', { _user_id: userId }), admin.from('subscriptions').select('current_period_end').eq('user_id', userId).eq('status', 'trialing').limit(5), admin.from('plan_grants').select('user_id').eq('user_id', userId).limit(1)]);
    const trialing = (trial.data ?? []).some((s: Rec) => !s.current_period_end || new Date(s.current_period_end) > now) && !(grant.data ?? []).length;
    cap = tier.data == null ? 0 : trialing ? Number(cfg.trial_daily_minutes ?? 5) : tier.data === 'bots' ? Number(cfg.automation_daily_minutes ?? 20) : Number(cfg.alerts_daily_minutes ?? 10);
  }
  const p: Rec = prefs.data ?? {}, today = nyseSession(now).date;
  return { available: true as const, staff_preview: staff && cfg.feature_enabled !== true, notice_acknowledged: !!p.notice_acknowledged_at,
    prefs: { voice_name: voiceOrDefault(p.voice_name), briefing_enabled: p.briefing_enabled !== false, muted: p.muted === true, accent: ['amber', 'cyan', 'emerald'].includes(p.accent) ? String(p.accent) : 'amber' },
    quota: { daily_cap: cap, used_today: quota.data && quota.data.day_key === today ? Number(quota.data.minutes_used_today) : 0, voice_off: quota.data?.voice_disabled === true || cfg.global_kill_switch === true,
      paused_today: cfg.spend_day === today && Number(cfg.spend_today_usd) >= Number(cfg.global_daily_spend_cap_usd) },
    idle_seconds: clampInt(cfg.idle_sleep_seconds, 75, 20, 600), hands_free_idle_seconds: clampInt(cfg.hands_free_idle_sleep_seconds, 60, 20, 600) };
}
/** Members change only their own voice preferences; the database enforces the same rule. */
export async function saveVoicePrefs(userDb: any, userId: string, input: Rec) {
  const { acknowledge_notice, ...patch } = input;
  if (acknowledge_notice === true) patch.notice_acknowledged_at = new Date().toISOString();
  must(await userDb.from('user_voice_prefs').upsert({ user_id: userId, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }), 'save voice preferences');
  return { ok: true as const };
}
/** Staff usage view: daily totals plus the current switches and caps. No audio or transcripts exist to show. */
export async function voiceTelemetry(admin: any, days = 14, now = new Date()) {
  const [rows, cfg, active] = await Promise.all([admin.rpc('voice_telemetry', { _days: days }), config(admin), admin.from('voice_sessions').select('id', { count: 'exact', head: true }).eq('status', 'active')]);
  const today = nyseSession(now).date;
  return { days: (must(rows, 'read voice usage') ?? []) as Rec[],
    config: { feature_enabled: cfg.feature_enabled === true, kill_switch: cfg.global_kill_switch === true, spend_today_usd: cfg.spend_day === today ? Number(cfg.spend_today_usd ?? 0) : 0, spend_cap_usd: Number(cfg.global_daily_spend_cap_usd ?? 0),
      max_concurrent_sessions: Number(cfg.max_concurrent_sessions ?? 0), active_sessions: active.count ?? 0,
      trial_daily_minutes: Number(cfg.trial_daily_minutes ?? 0), alerts_daily_minutes: Number(cfg.alerts_daily_minutes ?? 0), automation_daily_minutes: Number(cfg.automation_daily_minutes ?? 0) } };
}
/** A short sample of one voice, generated once per voice and replayed from the private cache. */
export async function voicePreview(admin: any, voice: string, fetcher: typeof fetch = fetch) {
  return { audio_url: await briefingAudio(admin, VOICE_PREVIEW_LINE, voiceOrDefault(voice), fetcher) };
}
/** Signed-in member behind a bearer token, for the one raw endpoint that must survive a page unload. */
export async function userIdFromBearer(request: Request): Promise<string | null> {
  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  const url = process.env['SUPABASE_URL'], key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (!token || token.split('.').length !== 3 || !url || !key) return null;
  const { createClient } = await import('@supabase/supabase-js');
  const { data, error } = await createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).auth.getClaims(token);
  return !error && typeof data?.claims?.sub === 'string' ? data.claims.sub : null;
}
