import { describe, it, expect } from "vitest";
import { SIGNAL_DESK_INSTRUCTIONS, VOICE_TOOL_DEFINITIONS, ADVICE_REDIRECT, IDENTITY_LINE, buildSessionUpdate, createToolCallHandler, modelOutput, parseToolArgs, pushToTalkRelease, realtimeProtocols, REALTIME_URL } from "@/lib/voice-desk-session";
import { VOICE_TOOLS, type ToolResult } from "@/lib/voice-desk";

const ivResult: ToolResult = { ok: true, card_type: "iv", data: { tickers: [{ symbol: "SPY" }] }, spoken_summary: "s", as_of: null, data_note: "n" };

describe("Signal Desk persona", () => {
  it("refuses trade advice and names itself with the owner's wording", () => {
    expect(SIGNAL_DESK_INSTRUCTIONS).toContain(ADVICE_REDIRECT);
    expect(SIGNAL_DESK_INSTRUCTIONS).toContain(IDENTITY_LINE);
    expect(SIGNAL_DESK_INSTRUCTIONS).toContain("Never recommend buying, selling, holding, sizing, or timing any stock, option, call, or put.");
    expect(SIGNAL_DESK_INSTRUCTIONS).toContain("not a 52-week IV rank");
    expect(SIGNAL_DESK_INSTRUCTIONS).toContain("You have no trading ability.");
  });
  it("never names the film computer", () => {
    expect(/\bHAL\b|9000/i.test(SIGNAL_DESK_INSTRUCTIONS + JSON.stringify(VOICE_TOOL_DEFINITIONS))).toBe(false);
  });
});

describe("Signal Desk session settings", () => {
  it("registers exactly the four market tools and no web or X search", () => {
    const s = buildSessionUpdate({ mode: "push_to_talk" }).session;
    expect(s.tools.map(t => t.name)).toEqual([...VOICE_TOOLS]);
    expect(s.tools.every(t => t.type === "function")).toBe(true);
    expect(s.tools.find(t => t.name === "get_implied_volatility")!.parameters).toMatchObject({ required: ["symbols"], properties: { symbols: { minItems: 1, maxItems: 5 } } });
    expect(s.instructions).toBe(SIGNAL_DESK_INSTRUCTIONS);
  });
  it("lets the provider take turns only in hands-free and never sets the idle re-engage timer", () => {
    expect(buildSessionUpdate({ mode: "hands_free" }).session.turn_detection).toEqual({ type: "server_vad" });
    expect(buildSessionUpdate({ mode: "push_to_talk" }).session.turn_detection).toEqual({ type: null });
    expect(buildSessionUpdate({ mode: "text" }).session.turn_detection).toEqual({ type: null });
    expect(JSON.stringify(buildSessionUpdate({ mode: "hands_free" }))).not.toContain("idle_timeout_ms");
  });
  it("defaults to lux and ignores an unknown voice", () => {
    expect(buildSessionUpdate({ mode: "text" }).session.voice).toBe("lux");
    expect(buildSessionUpdate({ mode: "text", voice: "somebody-famous" }).session.voice).toBe("lux");
    expect(buildSessionUpdate({ mode: "text", voice: "sal" }).session.voice).toBe("sal");
  });
  it("sends the token as a subprotocol and commits before asking for a reply", () => {
    expect(REALTIME_URL).toBe("wss://api.x.ai/v1/realtime?model=grok-voice-3.0");
    expect(realtimeProtocols("abc")).toEqual(["xai-client-secret.abc"]);
    expect(pushToTalkRelease().map(e => e.type)).toEqual(["input_audio_buffer.commit", "response.create"]);
  });
});

describe("Signal Desk tool calls", () => {
  const call = (id: string, name = "get_implied_volatility", args = '{"symbols":["SPY","QQQ","NVDA"]}') => ({ type: "response.function_call_arguments.done", call_id: id, name, arguments: args });
  it("returns the data, shows the card, then asks for one reply", async () => {
    const sent: any[] = [], cards: string[] = [], ran: any[] = [];
    const h = createToolCallHandler({ send: e => sent.push(e), runTool: async (tool, args) => { ran.push([tool, args]); return ivResult; }, onCard: r => cards.push(r.card_type) });
    h.handleEvent({ type: "response.created" });
    const p = h.handleEvent(call("c1"));
    h.handleEvent({ type: "response.done" });
    await p;
    expect(ran).toEqual([["get_implied_volatility", { symbols: ["SPY", "QQQ", "NVDA"] }]]);
    expect(cards).toEqual(["iv"]);
    expect(sent.map(e => e.type)).toEqual(["conversation.item.create", "response.create"]);
    expect(sent[0].item).toEqual({ type: "function_call_output", call_id: "c1", output: JSON.stringify(modelOutput(ivResult)) });
  });
  it("gives the voice one rounded figure per ticker, the same one the card shows", () => {
    const out = modelOutput({ ok: true, card_type: "iv", as_of: null, data_note: "n", spoken_summary: "s", data: { tickers: [{ symbol: "NVDA", atm_iv: 0.3066, atm_call_iv: 0.301, atm_put_iv: 0.3122, expiration_date: "2026-12-28", underlying_price: 141.06, atm_strike: 141 }], unavailable: [] } });
    expect(out["tickers"]).toEqual([{ symbol: "NVDA", atm_implied_volatility_percent: 30.7, expiration_date: "2026-12-28", underlying_price: 141.06, atm_strike: 141 }]);
    expect(JSON.stringify(out)).not.toContain("0.301");
  });
  it("sends every output before a single reply request when calls arrive together", async () => {
    const sent: any[] = []; const release: (() => void)[] = [];
    const h = createToolCallHandler({ send: e => sent.push(e), runTool: () => new Promise<ToolResult>(res => release.push(() => res(ivResult))) });
    const a = h.handleEvent(call("a")), b = h.handleEvent(call("b", "get_top_movers", "{}"));
    h.handleEvent({ type: "response.done" });
    release[0]!(); await a;
    expect(sent.map(e => e.type)).toEqual(["conversation.item.create"]);
    release[1]!(); await b;
    expect(sent.map(e => e.type)).toEqual(["conversation.item.create", "conversation.item.create", "response.create"]);
  });
  it("waits for the assistant's audio to finish before asking for the reply", async () => {
    const sent: any[] = []; let playing = true;
    const h = createToolCallHandler({ send: e => sent.push(e), runTool: async () => ivResult, isPlaying: () => playing });
    const p = h.handleEvent(call("c1")); h.handleEvent({ type: "response.done" }); await p;
    expect(sent.map(e => e.type)).toEqual(["conversation.item.create"]);
    playing = false; h.playbackEnded(); h.playbackEnded();
    expect(sent.map(e => e.type)).toEqual(["conversation.item.create", "response.create"]);
  });
  it("never runs an unknown tool or unreadable arguments, and reports a failed lookup plainly", async () => {
    const sent: any[] = []; let runs = 0;
    const h = createToolCallHandler({ send: e => sent.push(e), runTool: async () => { runs += 1; throw new Error("down"); } });
    await h.handleEvent(call("x", "place_order", '{"symbol":"SPY"}'));
    await h.handleEvent(call("y", "get_market_news", "[1,2"));
    expect(runs).toBe(0);
    await h.handleEvent(call("z"));
    expect(runs).toBe(1);
    const outputs = sent.filter(e => e.type === "conversation.item.create").map(e => JSON.parse(e.item.output));
    expect(outputs.every(o => o.ok === false && typeof o.error === "string")).toBe(true);
    expect(parseToolArgs("")).toEqual({});
    expect(parseToolArgs('"SPY"')).toBeNull();
  });
});

import { routeTextQuestion, tickersIn, TEXT_HELP } from "@/lib/voice-desk-session";
describe("Signal Desk typed questions without voice", () => {
  it("finds tickers without guessing from ordinary words", () => {
    expect(tickersIn("What's the IV on SPY, QQQ and NVDA?")).toEqual(["SPY", "QQQ", "NVDA"]);
    expect(tickersIn("iv on spy and $pltr")).toEqual(["SPY", "PLTR"]);
    expect(tickersIn("Show me the news")).toEqual([]);
  });
  it("matches a question to one read-only tool", () => {
    expect(routeTextQuestion("What's the IV on SPY, QQQ and NVDA?")).toEqual({ tool: "get_implied_volatility", args: { symbols: ["SPY", "QQQ", "NVDA"] } });
    expect(routeTextQuestion("top gainers today")).toEqual({ tool: "get_top_movers", args: { list: "gainers" } });
    expect(routeTextQuestion("any news on TSLA")).toEqual({ tool: "get_market_news", args: { symbols: ["TSLA"] } });
    expect(routeTextQuestion("upcoming earnings")).toMatchObject({ tool: "get_upcoming_events", args: { include: "earnings" } });
  });
  it("redirects trade-advice questions and explains itself otherwise", () => {
    expect(routeTextQuestion("What should I buy today?")).toEqual({ reply: ADVICE_REDIRECT });
    expect(routeTextQuestion("Should I buy calls on NVDA?")).toEqual({ reply: ADVICE_REDIRECT });
    expect(routeTextQuestion("hello")).toEqual({ reply: TEXT_HELP });
  });
});

import { DESK_FOOTER, FIRST_USE_NOTICE, minutesLeft, refusalNote } from "@/lib/voice-desk-session";
describe("Signal Desk cost guards and compliance copy", () => {
  it("says voice is paused for today when the daily spend cap is reached, and keeps text available", () => {
    expect(refusalNote("spend_cap", "ignored")).toBe("Voice is paused for today. Cards and text answers are still available.");
  });
  it("uses the owner's wording for a busy desk and used-up minutes", () => {
    expect(refusalNote("busy")).toBe("The desk is assisting other members right now. You can type your question and I'll show the answer.");
    expect(refusalNote("quota")).toBe("You've reached today's voice minutes. Cards and text answers are still available.");
  });
  it("counts remaining minutes down to zero between server check-ins, never below", () => {
    expect(minutesLeft(1, 0, 30_000)).toBe(0.5);
    expect(minutesLeft(1, 0, 60_000)).toBe(0);
    expect(minutesLeft(0.2, 0, 600_000)).toBe(0);
  });
  it("keeps the footer and first-use notice exactly as supplied", () => {
    expect(DESK_FOOTER).toBe("Informational market data only — not investment advice. Voice transcripts are processed by an AI provider and may contain errors. Verify prices before trading. Options involve substantial risk of loss.");
    expect(FIRST_USE_NOTICE).toBe("The Signal Desk provides general market information for all members. It does not provide personalized investment advice or trade recommendations. Audio is processed by our AI voice provider to generate responses.");
  });
});
