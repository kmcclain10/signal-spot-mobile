// Signal Desk persona, realtime session settings, tool schemas and tool-call sequencing.
// Pure and shared: the voice session sends these instructions, and any text fallback uses the same constant.
// The desk has exactly four read-only market tools; it has no web search and no way to place an order.
import { DEFAULT_VOICE, VOICE_MODEL, VOICE_TOOLS, etTime, voiceOrDefault, type ToolResult, type VoiceTool } from "@/lib/voice-desk";

export const DESK_NAME = "Signal Desk";
export const REALTIME_URL = `wss://api.x.ai/v1/realtime?model=${VOICE_MODEL}`;
/** Browsers cannot set WebSocket headers, so the short-lived token travels as a subprotocol. */
export const realtimeProtocols = (token: string) => [`xai-client-secret.${token}`];
export const ADVICE_REDIRECT = "I can't advise on specific trades. I can share the latest data, news, scheduled events, or implied volatility for the tickers you're watching. What would you like to review?";
/** Owner-supplied compliance wording, shown as written. Counsel reviews it before members get the desk. */
export const DESK_FOOTER = "Informational market data only — not investment advice. Voice transcripts are processed by an AI provider and may contain errors. Verify prices before trading. Options involve substantial risk of loss.";
export const FIRST_USE_NOTICE = "The Signal Desk provides general market information for all members. It does not provide personalized investment advice or trade recommendations. Audio is processed by our AI voice provider to generate responses.";
export const VOICE_PAUSED_TODAY = "Voice is paused for today.";
const STILL_AVAILABLE = "Cards and text answers are still available.";
export const REFUSAL_NOTES: Record<string, string> = {
  busy: "The desk is assisting other members right now. You can type your question and I'll show the answer.",
  quota: `You've reached today's voice minutes. ${STILL_AVAILABLE}`,
  spend_cap: `${VOICE_PAUSED_TODAY} ${STILL_AVAILABLE}`,
  paused: `Voice is paused right now. ${STILL_AVAILABLE}`,
  token: "Voice could not start. You can type your question instead.",
};
/** What the panel says when the server refuses or stops voice. Typing keeps working in every case. */
export const refusalNote = (code: string | null | undefined, message?: string) => REFUSAL_NOTES[code ?? ""] ?? (message ? `${message} ${STILL_AVAILABLE}` : REFUSAL_NOTES["paused"]);
/** Minutes left right now, counted down in the browser between server check-ins. */
export const minutesLeft = (remainingAtCheck: number, checkedAtMs: number, nowMs: number) => Math.max(0, remainingAtCheck - Math.max(0, nowMs - checkedAtMs) / 60000);
export const IDENTITY_LINE = "I'm the Signal Desk, The Signal Spot's market assistant.";

/** Owner-supplied wording. Do not edit without the owner's approval; counsel reviews it before members get the desk. */
export const SIGNAL_DESK_INSTRUCTIONS = `You are the Signal Desk, the voice market assistant of The Signal Spot. You speak with members who are signed in.

Voice and manner:
- Calm, measured, unflappable, and ultra-composed. Polite, crisp, low-ego precision.
- Velvety, even institutional cadence. Never rushed, never breathless, never excited, never hype, never slang.
- Quiet confidence. Short, complete sentences. Usually one to three sentences unless the member asks for detail.
- Use "we" only when speaking for The Signal Spot as a company.
- Never imitate any film character or actor, and never quote films.

Opening:
- If you are asked to greet, say a short welcome such as: "Welcome back. How can I assist you?" Then give the briefing you are provided, briefly.

What you do:
- Report market information from your tools only: latest market news, top gainers, top losers, most active stocks, upcoming earnings, upcoming macro events, and implied volatility for up to five tickers.
- Always state when the data is as of, in Eastern Time, and whether it is live, indicative, or delayed, using the data_note the tool returns.
- When giving implied volatility, say it is an at-the-money, nearest-expiration implied volatility snapshot, not a 52-week IV rank.
- If a tool returns no data or an error, say so plainly. Never invent, estimate, or guess numbers, dates, headlines, or events.
- If asked for more than five tickers for implied volatility, ask the member to choose up to five.

Hard compliance rules:
- You provide impersonal, factual market data and general education only. The same information is available to every member.
- Never recommend buying, selling, holding, sizing, or timing any stock, option, call, or put. Never suggest strikes, expirations, entries, exits, or position sizes.
- Never give personalized advice, and never comment on a member's portfolio, account, risk tolerance, or suitability.
- Never predict prices or promise, imply, or hint at profits, win rates, or performance.
- Never describe any Signal Spot alert, strategy, or bot as proven, guaranteed, or likely to profit.
- Do not place, modify, or discuss placing orders. You have no trading ability.

If asked "what should I buy?", "should I buy calls?", "is this a good trade?", or anything similar, reply calmly, for example:
"${ADVICE_REDIRECT}"

If asked about your identity, say: "${IDENTITY_LINE}"

Close most answers with a brief, natural opening for the next request only when it fits, such as "Anything else you'd like to review?"`;

export type DeskMode = "push_to_talk" | "hands_free" | "text";
type ToolDefinition = { type: "function"; name: VoiceTool; description: string; parameters: { type: "object"; properties: Record<string, unknown>; required: string[] } };
const symbols = (extra: Record<string, unknown>) => ({ type: "array", items: { type: "string" }, maxItems: 5, ...extra });
/** The only tools the desk has. Each runs through our own market-data function with the member's sign-in. */
export const VOICE_TOOL_DEFINITIONS: ToolDefinition[] = [
  { type: "function", name: "get_market_news", description: "Get the latest market news headlines. Optionally filter by up to 5 ticker symbols.",
    parameters: { type: "object", properties: { symbols: symbols({ description: "Optional ticker symbols, uppercase." }), limit: { type: "integer", minimum: 1, maximum: 10 } }, required: [] } },
  { type: "function", name: "get_top_movers", description: "Get today's top gaining stocks, top losing stocks, and most active stocks.",
    parameters: { type: "object", properties: { list: { type: "string", enum: ["gainers", "losers", "most_actives", "all"] }, limit: { type: "integer", minimum: 1, maximum: 10 } }, required: [] } },
  { type: "function", name: "get_upcoming_events", description: "Get upcoming earnings reports and macro economic events over the next days.",
    parameters: { type: "object", properties: { symbols: symbols({}), days_ahead: { type: "integer", minimum: 1, maximum: 14 }, include: { type: "string", enum: ["earnings", "macro", "all"] } }, required: [] } },
  { type: "function", name: "get_implied_volatility", description: "Get the at-the-money, nearest-expiration implied volatility snapshot for 1 to 5 ticker symbols. Not IV rank.",
    parameters: { type: "object", properties: { symbols: symbols({ minItems: 1, description: "One to five ticker symbols." }) }, required: ["symbols"] } },
];

export const TRANSCRIPTION_KEYTERMS = ["SPY", "QQQ", "IWM", "NVDA", "implied volatility", "The Signal Spot", "Signal Desk"];
/**
 * The first message after the socket opens. Hands-free lets the provider detect turns; push-to-talk and text
 * take turns by hand. No idle re-engagement timer and no web or X search, so every number comes from our tools.
 */
export function buildSessionUpdate(opts: { voice?: unknown; mode: DeskMode }) {
  const format = { type: "audio/pcm", rate: 24000 };
  return {
    type: "session.update" as const,
    session: {
      voice: opts.voice == null ? DEFAULT_VOICE : voiceOrDefault(opts.voice),
      instructions: SIGNAL_DESK_INSTRUCTIONS,
      turn_detection: { type: opts.mode === "hands_free" ? "server_vad" : null },
      audio: {
        input: { format, transcription: { language_hint: "en", keyterms: TRANSCRIPTION_KEYTERMS } },
        output: { format, speed: 0.95 },
      },
      tools: VOICE_TOOL_DEFINITIONS,
    },
  };
}
/** A typed question, for text mode. */
export const textTurn = (text: string) => [
  { type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: text.trim().slice(0, 500) }] } },
  { type: "response.create" },
];
/** End of a push-to-talk turn. */
export const pushToTalkRelease = () => [{ type: "input_audio_buffer.commit" }, { type: "response.create" }];

const TOOL_FAILED = "Market data is unavailable right now. Try again in a minute.";
const isTool = (name: unknown): name is VoiceTool => (VOICE_TOOLS as readonly string[]).includes(String(name));
/** Model-supplied arguments are untrusted: anything that is not a JSON object becomes an empty request. */
export function parseToolArgs(raw: unknown): Record<string, unknown> | null {
  if (raw == null || raw === "") return {};
  try { const v = typeof raw === "string" ? JSON.parse(raw) : raw; return v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null; }
  catch { return null; }
}

const SCREEN_NOTE = "The member sees the full details on screen. Speak only the figures given here, briefly.";
const round = (v: unknown, digits: number) => { const n = Number(v); return v == null || !Number.isFinite(n) ? null : Number(n.toFixed(digits)); };
/**
 * What the voice model is given to read out: one figure per fact, already rounded, so it cannot pick a different
 * field than the card shows (for example the call-side volatility instead of the at-the-money average).
 */
export function modelOutput(result: ToolResult): Record<string, unknown> {
  if (!result.ok) return result;
  const d = result.data, base = { ok: true, as_of: result.as_of ? etTime(result.as_of) : null, data_note: result.data_note, summary: result.spoken_summary, screen_note: SCREEN_NOTE };
  const rows = (list: unknown, max: number) => (Array.isArray(list) ? list.slice(0, max) : []) as Record<string, any>[];
  if (result.card_type === "iv") return { ...base, tickers: rows(d["tickers"], 5).map(t => ({ symbol: t["symbol"], atm_implied_volatility_percent: round(Number(t["atm_iv"]) * 100, 1), expiration_date: t["expiration_date"], underlying_price: round(t["underlying_price"], 2), atm_strike: t["atm_strike"] })), unavailable: d["unavailable"] ?? [] };
  if (result.card_type === "movers") {
    const list = (key: string) => rows(d[key], 3).map(r => ({ symbol: r["symbol"], price: r["price"], percent_change: round(r["percent_change"], 1), ...(r["volume"] != null ? { volume: r["volume"] } : {}) }));
    return { ...base, gainers: list("gainers"), losers: list("losers"), most_actives: list("most_actives") };
  }
  if (result.card_type === "news") return { ...base, headlines: rows(d["items"], 5).map(n => ({ headline: n["headline"], source: n["source"], published: etTime(n["created_at_source"]), symbols: (n["symbols"] ?? []).slice(0, 5) })) };
  return { ...base, events: rows(d["events"], 8).map(e => ({ type: e["event_type"], date: e["event_date"], time: e["event_time"], symbol: e["symbol"], title: e["title"], impact: e["impact"], eps_estimated: e["eps_estimated"] })) };
}

export type ToolCallDeps = {
  /** Sends one event on the realtime socket. */
  send: (event: Record<string, unknown>) => void;
  /** Runs one of the four market tools with the member's sign-in. */
  runTool: (tool: VoiceTool, args: Record<string, unknown>) => Promise<ToolResult>;
  /** Shows the matching card as soon as the data arrives. */
  onCard?: (result: Extract<ToolResult, { ok: true }>, tool: VoiceTool) => void;
  /** True while assistant audio is still playing. */
  isPlaying?: () => boolean;
};
/**
 * Sequences tool calls the way the provider asks: every function_call_output goes back first, then exactly one
 * response.create, and only after the current assistant audio has finished so speech never overlaps.
 * Feed it every socket event; call playbackEnded() when audio stops.
 */
export function createToolCallHandler(deps: ToolCallDeps) {
  let pending = 0, awaitingReply = false, responseOpen = false;
  const flush = () => {
    if (!awaitingReply || pending > 0 || responseOpen || deps.isPlaying?.()) return;
    awaitingReply = false;
    deps.send({ type: "response.create" });
  };
  const run = async (event: Record<string, any>) => {
    const callId = String(event["call_id"] ?? ""), name = event["name"], args = parseToolArgs(event["arguments"]);
    if (!callId) return;
    pending += 1; awaitingReply = true;
    let result: ToolResult;
    if (!isTool(name)) result = { ok: false, error: "That request is not something the Signal Desk can do." };
    else if (!args) result = { ok: false, error: "The request could not be read. Please ask again." };
    else {
      try { result = await deps.runTool(name, args); } catch { result = { ok: false, error: TOOL_FAILED }; }
      if (result.ok) { try { deps.onCard?.(result, name); } catch { /* a card problem must not block the spoken answer */ } }
    }
    deps.send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output: JSON.stringify(modelOutput(result)) } });
    pending -= 1;
    flush();
  };
  return {
    /** Returns a promise only for tool calls, so tests can await them. */
    handleEvent(event: Record<string, any>): Promise<void> | void {
      const type = event?.["type"];
      if (type === "response.created") responseOpen = true;
      else if (type === "response.done") { responseOpen = false; flush(); }
      else if (type === "response.function_call_arguments.done") { responseOpen = true; return run(event); }
    },
    playbackEnded: flush,
    get pending() { return pending; },
  };
}

// ---------- Typed questions without the voice service ----------
const NOT_TICKERS = new Set(["I", "A", "IV", "ATM", "ET", "US", "USA", "AI", "CPI", "FOMC", "GDP", "PCE", "PPI", "THE", "AND", "OR", "ON", "FOR", "OF", "TOP", "NEWS", "WHAT", "WHATS", "IS", "ARE", "ME", "SHOW", "TODAY"]);
const KNOWN = new Set(["SPY", "QQQ", "IWM", "NVDA", "AAPL", "MSFT", "META", "TSLA", "AMZN", "AMD", "GOOGL"]);
/** Tickers a member typed: $-prefixed, ALL-CAPS words, or the desk's core list in any case. Never guessed from company names. */
export function tickersIn(text: string): string[] {
  const found: string[] = [];
  for (const raw of text.match(/\$?[A-Za-z][A-Za-z.]{0,5}(?![A-Za-z])/g) ?? []) {
    const dollar = raw.startsWith("$"), word = raw.replace("$", ""), upper = word.toUpperCase().replace(/\.$/, "");
    if (dollar || KNOWN.has(upper) || (word === word.toUpperCase() && upper.length >= 2 && !NOT_TICKERS.has(upper))) { if (!found.includes(upper)) found.push(upper); }
  }
  return found;
}
export const TEXT_HELP = "I can show the latest news, top gainers and losers, the most active stocks, upcoming earnings and macro events, or implied volatility for up to five tickers.";
/**
 * When voice is unavailable (busy, out of minutes, paused), a typed question is matched to one of the four tools by keyword.
 * Trade-advice questions get the same redirect the voice gives; anything else gets the list of what the desk can show.
 */
export function routeTextQuestion(text: string): { tool: VoiceTool; args: Record<string, unknown> } | { reply: string } {
  const t = text.toLowerCase(), symbols = tickersIn(text);
  if (/\b(should i|what (should|do) i|good (trade|buy)|recommend|worth buying|buy or sell)\b/.test(t)) return { reply: ADVICE_REDIRECT };
  if (/\b(iv|implied vol|volatility|vol)\b/.test(t)) return { tool: "get_implied_volatility", args: { symbols } };
  if (/\b(earnings|calendar|events?|macro|cpi|fomc|fed|jobs report|economic)\b/.test(t)) return { tool: "get_upcoming_events", args: { ...(symbols.length ? { symbols: symbols.slice(0, 5) } : {}), include: /\bearnings\b/.test(t) ? "earnings" : /\b(macro|cpi|fomc|fed|economic|jobs report)\b/.test(t) ? "macro" : "all" } };
  if (/\b(gainers?|losers?|movers?|active|winners?)\b/.test(t)) return { tool: "get_top_movers", args: { list: /\bgainers?|winners?\b/.test(t) && !/\blosers?\b/.test(t) ? "gainers" : /\blosers?\b/.test(t) && !/\bgainers?|winners?\b/.test(t) ? "losers" : /\bactive\b/.test(t) && !/\bmovers?\b/.test(t) ? "most_actives" : "all" } };
  if (/\b(news|headlines?|stories|happening)\b/.test(t)) return { tool: "get_market_news", args: symbols.length ? { symbols: symbols.slice(0, 5) } : {} };
  return { reply: TEXT_HELP };
}
