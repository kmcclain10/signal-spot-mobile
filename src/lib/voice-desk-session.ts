// Signal Desk persona, realtime session settings, tool schemas and tool-call sequencing.
// Pure and shared: the voice session sends these instructions, and any text fallback uses the same constant.
// The desk has exactly four read-only market tools; it has no web search and no way to place an order.
import { DEFAULT_VOICE, VOICE_MODEL, VOICE_TOOLS, voiceOrDefault, type ToolResult, type VoiceTool } from "@/lib/voice-desk";

export const DESK_NAME = "Signal Desk";
export const REALTIME_URL = `wss://api.x.ai/v1/realtime?model=${VOICE_MODEL}`;
/** Browsers cannot set WebSocket headers, so the short-lived token travels as a subprotocol. */
export const realtimeProtocols = (token: string) => [`xai-client-secret.${token}`];
export const ADVICE_REDIRECT = "I can't advise on specific trades. I can share the latest data, news, scheduled events, or implied volatility for the tickers you're watching. What would you like to review?";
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
    deps.send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output: JSON.stringify(result) } });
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
