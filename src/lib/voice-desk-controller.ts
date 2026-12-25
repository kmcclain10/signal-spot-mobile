// Signal Desk session controller: one realtime voice session at a time, opened only when the member starts talking
// or typing, closed on idle, hidden tab, sign-out, page close or when minutes run out. Browser-only; no React.
import type { ToolResult, VoiceTool } from "@/lib/voice-desk";
import { REALTIME_URL, REFUSAL_NOTES, TEXT_HELP, minutesLeft, refusalNote, buildSessionUpdate, createToolCallHandler, pushToTalkRelease, realtimeProtocols, routeTextQuestion, textTurn, type DeskMode } from "@/lib/voice-desk-session";
import { createMic, createPlayer, type DeskMic, type DeskPlayer } from "@/lib/voice-desk-audio";

export type DeskStatus = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "sleeping";
export type CardResult = Extract<ToolResult, { ok: true }>;
export type DeskItem = { id: number; kind: "user" | "assistant" | "note"; text: string } | { id: number; kind: "card"; result: CardResult };
export type DeskSnapshot = { status: DeskStatus; connected: boolean; talking: boolean; handsFree: boolean; items: DeskItem[]; remainingMinutes: number | null; micBlocked: boolean };
type StartResult = { ok: true; token: string; session_id: string; voice: string; remaining_minutes_today: number } | { ok: false; code: string; message: string };
export type DeskDeps = {
  start: (mode: DeskMode) => Promise<StartResult>;
  heartbeat: (sessionId: string) => Promise<{ ok: boolean; code: string | null; remaining_minutes_today: number }>;
  end: (sessionId: string, reason: string, textTurns: number) => Promise<unknown>;
  runTool: (tool: VoiceTool, args: Record<string, unknown>) => Promise<ToolResult>;
  /** Called after a session ends, so the minutes shown can refresh. */
  onUsage?: () => void;
};
export const DESK_MESSAGES = {
  busy: REFUSAL_NOTES["busy"], quota: REFUSAL_NOTES["quota"],
  mic: "Microphone access is off, so the desk is in text mode. Type your question below.",
  slept: "Session ended to save minutes.",
  failed: "Voice could not start. You can type your question instead.",
};
const HEARTBEAT_MS = 15000, HIDDEN_END_MS = 30000, MIN_TALK_MS = 250, MAX_ITEMS = 60;

export class DeskController {
  private snap: DeskSnapshot = { status: "idle", connected: false, talking: false, handsFree: false, items: [], remainingMinutes: null, micBlocked: false };
  private listeners = new Set<() => void>();
  private ws: WebSocket | null = null; private sessionId: string | null = null; private mic: DeskMic | null = null; private player: DeskPlayer | null = null;
  private tools: ReturnType<typeof createToolCallHandler> | null = null;
  private connecting: Promise<boolean> | null = null;
  private seq = 0; private assistantId: number | null = null; private textTurns = 0; private talkMs = 0; private sendMic = false; private wantTalk = false; private responseActive = false;
  private lastActivity = 0; private timers: ReturnType<typeof setInterval>[] = []; private hiddenTimer: ReturnType<typeof setTimeout> | null = null;
  /** Voice refused for a reason that typing can work around (busy, minutes used, paused). Cleared when the member tries voice again. */
  private voiceBlocked = false;
  /** Event names only (never audio or transcripts), switched on from the browser console for troubleshooting. */
  debug = typeof localStorage !== "undefined" && localStorage.getItem("signal-desk-debug") === "1";
  voice = "lux"; muted = false; idleSeconds = 75; handsFreeIdleSeconds = 60; accessToken: string | null = null;

  constructor(private deps: DeskDeps) {}
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.snap;
  level = () => (this.muted ? 0 : this.player?.level() ?? 0);
  private set(patch: Partial<DeskSnapshot>) { this.snap = { ...this.snap, ...patch }; for (const fn of this.listeners) fn(); }
  private push(item: { kind: "user" | "assistant" | "note"; text: string } | { kind: "card"; result: CardResult }) {
    const id = ++this.seq; this.set({ items: [...this.snap.items, { id, ...item } as DeskItem].slice(-MAX_ITEMS) }); return id;
  }
  /** Gainers and losers asked for together arrive as two answers; they are shown as one card. */
  private showCard(result: CardResult) {
    const last = this.snap.items.at(-1);
    if (result.card_type === "movers" && last?.kind === "card" && last.result.card_type === "movers") {
      const pick = (key: string) => ((result.data[key] ?? []).length ? result.data[key] : last.result.data[key] ?? []);
      const merged: CardResult = { ...result, data: { gainers: pick("gainers"), losers: pick("losers"), most_actives: pick("most_actives") } };
      this.set({ items: this.snap.items.map(i => (i.id === last.id ? { ...last, result: merged } : i)) }); return;
    }
    this.push({ kind: "card", result });
  }
  note(text: string) { const last = this.snap.items.at(-1); if (!(last?.kind === "note" && last.text === text)) this.push({ kind: "note", text }); }
  private touch() { this.lastActivity = Date.now(); }
  private send(event: Record<string, unknown>) { if (this.ws?.readyState === WebSocket.OPEN) { if (this.debug && event["type"] !== "input_audio_buffer.append") console.debug("[signal-desk] sent", event["type"]); this.ws.send(JSON.stringify(event)); } }
  setMuted(muted: boolean) { this.muted = muted; this.player?.setMuted(muted); if (muted) this.stopSpeech(); }
  /** With voice unavailable, a short answer can still be read aloud by the browser's own speech, unless the desk is muted. */
  private speak(text: string) {
    if (this.muted || typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return;
    try { window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text.slice(0, 600)); u.lang = "en-US"; u.rate = 0.95; window.speechSynthesis.speak(u); } catch { /* the text answer is already on screen */ }
  }
  stopSpeech() { try { if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel(); } catch { /* nothing to stop */ } }
  /** Any tap or keystroke in the panel counts as activity for the idle timer. */
  activity = () => this.touch();

  private settle() {
    if (!this.ws) return;
    const status: DeskStatus = this.player?.isPlaying() ? "speaking" : this.responseActive || (this.tools?.pending ?? 0) > 0 ? "thinking" : this.sendMic ? "listening" : "idle";
    if (status !== this.snap.status) this.set({ status });
  }
  private async ensureMic(): Promise<boolean> {
    if (this.mic) return true;
    try {
      this.mic = await createMic((chunk, ms) => {
        if (!this.sendMic || document.hidden) return; // nothing leaves the device unless the member is talking to the desk in a visible tab
        this.send({ type: "input_audio_buffer.append", audio: chunk }); this.talkMs += ms;
        if (this.snap.talking) this.touch();
      });
      if (!this.ws && !this.connecting) { this.mic.stop(); this.mic = null; return false; }
      return true;
    } catch { this.set({ micBlocked: true }); this.note(DESK_MESSAGES.mic); return false; }
  }

  private connect(mode: DeskMode): Promise<boolean> {
    if (this.ws?.readyState === WebSocket.OPEN) return Promise.resolve(true);
    if (this.connecting) return this.connecting;
    // Created inside the tap, before any waiting, so the browser allows sound.
    this.player ??= createPlayer(() => { this.tools?.playbackEnded(); this.touch(); this.settle(); });
    this.player.setMuted(this.muted);
    this.set({ status: "connecting" });
    this.connecting = (async () => {
      let started: StartResult;
      try { started = await this.deps.start(mode); } catch { started = { ok: false, code: "token", message: DESK_MESSAGES.failed }; }
      if (!started.ok) {
        this.voiceBlocked = true;
        this.note(refusalNote(started.code, started.message));
        this.teardown("idle"); return false;
      }
      this.sessionId = started.session_id; this.textTurns = 0; this.voiceBlocked = false;
      this.setRemaining(started.remaining_minutes_today);
      const opened = await new Promise<boolean>((resolve) => {
        let done = false; const finish = (ok: boolean) => { if (!done) { done = true; clearTimeout(timer); resolve(ok); } };
        const timer = setTimeout(() => finish(false), 12000);
        let ws: WebSocket;
        try { ws = new WebSocket(REALTIME_URL, realtimeProtocols(started.token)); } catch { finish(false); return; }
        this.ws = ws;
        ws.onopen = () => ws.send(JSON.stringify(buildSessionUpdate({ voice: this.voice || started.voice, mode })));
        ws.onmessage = (m) => { let e: any; try { e = JSON.parse(String(m.data)); } catch { return; } if (e?.type === "session.updated") finish(true); this.onEvent(e); };
        ws.onerror = () => finish(false);
        ws.onclose = () => { const wasOpen = this.snap.connected; finish(false); if (this.ws === ws && wasOpen) void this.end("socket_closed", "idle", "The voice connection closed. Tap to talk to start again."); };
      });
      if (!opened) { this.note(DESK_MESSAGES.failed); this.voiceBlocked = true; await this.end("connect_failed", "idle"); return false; }
      this.tools = createToolCallHandler({ send: (e) => { if (e["type"] === "response.create") this.expectReply(); this.send(e); }, runTool: this.deps.runTool, onCard: (result) => this.showCard(result), isPlaying: () => this.player?.isPlaying() ?? false });
      this.touch();
      this.timers.push(setInterval(() => void this.beat(), HEARTBEAT_MS), setInterval(() => this.checkIdle(), 1000));
      this.set({ connected: true }); this.settle();
      return true;
    })().finally(() => { this.connecting = null; });
    return this.connecting;
  }
  private async beat() {
    const id = this.sessionId; if (!id) return;
    try {
      const r = await this.deps.heartbeat(id);
      if (this.sessionId !== id) return;
      if (r.ok) this.setRemaining(r.remaining_minutes_today);
      else { this.voiceBlocked = true; await this.end(r.code ?? "ended", "idle", refusalNote(r.code)); }
    } catch { /* one missed check-in is fine; the server ends sessions that stay silent */ }
  }
  private remainingAt = { minutes: 0, ms: 0 };
  private setRemaining(minutes: number) { this.remainingAt = { minutes, ms: Date.now() }; this.set({ remainingMinutes: minutes }); }
  private checkIdle() {
    if (!this.ws) return;
    // The server enforces the caps at every check-in; between check-ins the browser ends the session the moment minutes run out.
    if (minutesLeft(this.remainingAt.minutes, this.remainingAt.ms, Date.now()) <= 0) { this.voiceBlocked = true; this.set({ remainingMinutes: 0 }); void this.end("quota", "idle", DESK_MESSAGES.quota); return; }
    if (this.replyDue && Date.now() > this.replyDue) { this.replyDue = 0; this.responseActive = false; this.note("The desk did not answer. Please ask again."); this.settle(); }
    if (this.player?.isPlaying() || this.snap.talking) return;
    const limit = (this.snap.handsFree ? this.handsFreeIdleSeconds : this.idleSeconds) * 1000;
    if (Date.now() - this.lastActivity > limit) void this.end("idle", "sleeping", DESK_MESSAGES.slept);
  }
  private onEvent(e: any) {
    const type = e?.type;
    if (this.debug && typeof type === "string" && !type.endsWith(".delta")) console.debug("[signal-desk] event", type, e?.response?.status ?? e?.error?.code ?? e?.name ?? "");
    if (type !== "ping") this.touch();
    if (type === "response.created") { this.responseActive = true; this.replyDue = 0; this.assistantId = null; }
    else if (type === "response.output_audio_transcript.delta" && typeof e.delta === "string") {
      if (this.assistantId == null) this.assistantId = this.push({ kind: "assistant", text: e.delta });
      else this.set({ items: this.snap.items.map(i => i.id === this.assistantId && i.kind === "assistant" ? { ...i, text: i.text + e.delta } : i) });
    }
    else if (type === "response.output_audio.delta" && typeof e.delta === "string") { this.player?.enqueue(e.delta); this.touch(); }
    else if (type === "input_audio_buffer.speech_started") { this.player?.stop(); this.touch(); if (this.snap.status !== "listening") this.set({ status: "listening" }); return; }
    else if (type === "input_audio_buffer.speech_stopped") { this.touch(); this.set({ status: "thinking" }); return; }
    else if (type === "conversation.item.input_audio_transcription.completed" && typeof e.transcript === "string" && e.transcript.trim()) this.push({ kind: "user", text: e.transcript.trim() });
    else if (type === "error") { this.responseActive = false; this.replyDue = 0; this.responseEnded?.(); console.warn("[signal-desk] voice service reported a problem:", e?.error?.code ?? e?.error?.type ?? "unknown"); }
    void this.tools?.handleEvent(e);
    if (type === "response.done") { this.responseActive = false; this.assistantId = null; this.responseEnded?.(); }
    this.settle();
  }
  private responseEnded: (() => void) | null = null;
  /** Stops the current answer and waits for the service to confirm, so the next turn is not cancelled along with it. */
  private async interrupt() {
    this.player?.stop();
    if (!this.responseActive) return;
    this.send({ type: "response.cancel" });
    await new Promise<void>((resolve) => { const done = () => { clearTimeout(timer); this.responseEnded = null; resolve(); }; const timer = setTimeout(done, 1500); this.responseEnded = done; });
    this.player?.stop();
  }
  /** A turn was sent; if the service never starts answering, stop waiting instead of showing "Thinking" forever. */
  private expectReply() {
    this.responseActive = true; this.replyDue = Date.now() + 10000;
  }
  private replyDue = 0;
  private teardown(status: DeskStatus) {
    for (const t of this.timers) clearInterval(t); this.timers = [];
    if (this.hiddenTimer) { clearTimeout(this.hiddenTimer); this.hiddenTimer = null; }
    const ws = this.ws; this.ws = null;
    if (ws) { ws.onclose = null; ws.onmessage = null; ws.onerror = null; try { ws.close(); } catch { /* already closed */ } }
    this.mic?.stop(); this.mic = null; this.player?.close(); this.player = null; this.tools = null;
    this.sendMic = false; this.wantTalk = false; this.responseActive = false; this.assistantId = null;
    this.set({ status, connected: false, talking: false, handsFree: false });
  }
  /** Closes the socket, stops the microphone and records the minutes. Safe to call when nothing is open. */
  async end(reason: string, status: DeskStatus = "idle", note?: string) {
    const id = this.sessionId, turns = this.textTurns; this.sessionId = null;
    this.stopSpeech();
    this.teardown(status);
    if (note) this.note(note);
    if (id) { try { await this.deps.end(id, reason, turns); } catch { /* the server expires it within 90 seconds */ } this.deps.onUsage?.(); }
  }
  /** Page is closing: a normal call would be cut off, so a keepalive request ends the session instead. */
  endOnUnload() {
    const id = this.sessionId; if (!id || !this.accessToken) return;
    this.sessionId = null;
    try { void fetch("/api/voice-end", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.accessToken}` }, body: JSON.stringify({ session_id: id, reason: "page_closed", text_turns: this.textTurns }) }); } catch { /* the server expires it */ }
    this.teardown("idle");
  }
  onVisibility(hidden: boolean) {
    if (this.hiddenTimer) { clearTimeout(this.hiddenTimer); this.hiddenTimer = null; }
    if (hidden && this.ws) { if (this.snap.talking) this.stopTalk(); this.hiddenTimer = setTimeout(() => void this.end("hidden", "sleeping", DESK_MESSAGES.slept), HIDDEN_END_MS); }
    else if (!hidden) this.touch();
  }

  /** Push-to-talk: microphone audio is sent only between startTalk and stopTalk. */
  async startTalk() {
    if (this.snap.talking || this.snap.handsFree) return;
    this.wantTalk = true; this.voiceBlocked = false; this.touch();
    const micReady = this.ensureMicSoon();
    const ok = (await this.connect("push_to_talk")) && (await micReady);
    if (!ok || !this.wantTalk || !this.ws) { if (!this.ws && this.mic) { this.mic.stop(); this.mic = null; } return; }
    await this.interrupt();
    if (!this.wantTalk || !this.ws) return;
    this.send({ type: "input_audio_buffer.clear" });
    this.talkMs = 0; this.sendMic = true; this.touch();
    this.set({ talking: true, status: "listening" });
  }
  stopTalk() {
    this.wantTalk = false;
    if (!this.snap.talking) return;
    this.sendMic = false; this.touch();
    if (this.talkMs < MIN_TALK_MS) { this.send({ type: "input_audio_buffer.clear" }); this.set({ talking: false }); this.settle(); return; }
    for (const e of pushToTalkRelease()) this.send(e);
    this.expectReply();
    this.set({ talking: false, status: "thinking" });
  }
  /** Hands-free is opt-in per session and only works while the tab is open and visible. */
  async setHandsFree(on: boolean) {
    this.touch();
    if (!on) {
      if (!this.snap.handsFree) return;
      this.sendMic = false; this.send(buildSessionUpdate({ voice: this.voice, mode: "push_to_talk" })); this.send({ type: "input_audio_buffer.clear" });
      this.set({ handsFree: false }); this.settle(); return;
    }
    this.voiceBlocked = false;
    const micReady = this.ensureMicSoon(), wasOpen = this.ws?.readyState === WebSocket.OPEN;
    const ok = (await this.connect("hands_free")) && (await micReady);
    if (!ok || !this.ws) { if (!this.ws && this.mic) { this.mic.stop(); this.mic = null; } return; }
    if (wasOpen) this.send(buildSessionUpdate({ voice: this.voice, mode: "hands_free" }));
    this.sendMic = true; this.touch();
    this.set({ handsFree: true, talking: false }); this.settle();
  }
  private ensureMicSoon(): Promise<boolean> { const p = this.ensureMic(); p.catch(() => {}); return p; }
  /** A typed question. With voice unavailable it is answered straight from the market tools, as cards without audio. */
  async sendText(raw: string) {
    const text = raw.trim().slice(0, 500); if (!text) return;
    this.push({ kind: "user", text }); this.touch();
    if (!this.voiceBlocked && (await this.connect("text"))) {
      await this.interrupt(); this.textTurns += 1; this.expectReply();
      for (const e of textTurn(text)) this.send(e);
      this.set({ status: "thinking" }); return;
    }
    const route = routeTextQuestion(text);
    if ("reply" in route) { this.push({ kind: "assistant", text: route.reply }); return; }
    this.set({ status: "thinking" });
    try {
      const result = await this.deps.runTool(route.tool, route.args);
      if (result.ok) { this.push({ kind: "card", result }); this.push({ kind: "assistant", text: result.spoken_summary }); this.speak(result.spoken_summary); }
      else this.push({ kind: "assistant", text: result.error });
    } catch { this.push({ kind: "assistant", text: `Market data is unavailable right now. ${TEXT_HELP}` }); }
    if (!this.ws) this.set({ status: "idle" });
  }
}
