import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Mic, Play, Send, Settings2, Square, Volume2, VolumeX, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getDeskState, getWelcomeBriefing, previewDeskVoice, saveDeskPrefs, voiceMarketTool, voiceSession } from "@/lib/voice-desk.functions";
import { VOICE_IDS, etTime, type ToolResult } from "@/lib/voice-desk";
import { DESK_FOOTER, DESK_NAME, FIRST_USE_NOTICE, VOICE_PAUSED_TODAY } from "@/lib/voice-desk-session";
import { DeskController, type DeskSnapshot } from "@/lib/voice-desk-controller";
import { DeskCard } from "@/components/signal-desk/DeskCards";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

type DeskState = Extract<Awaited<ReturnType<typeof getDeskState>>, { available: true }>;
type Prefs = DeskState["prefs"];
type Briefing = Extract<Awaited<ReturnType<typeof getWelcomeBriefing>>, { ok: true }>;
const STATE_KEY = ["signal-desk-state"] as const;
const GREETED_KEY = "signal-desk-greeted";
const VOICE_ORDER = ["lux", "sal", "liora", "rex", "leo", "atlas", "rigel", "ara", "eve", ...VOICE_IDS.filter((v) => !["lux", "sal", "liora", "rex", "leo", "atlas", "rigel", "ara", "eve"].includes(v))];
const ACCENTS = [["amber", "Amber"], ["cyan", "Cyan"], ["emerald", "Emerald"]] as const;
const LABELS = { idle: "Idle", connecting: "Connecting", listening: "Listening", thinking: "Thinking", speaking: "Speaking", muted: "Muted", sleeping: "Sleeping" } as const;
type OrbState = keyof typeof LABELS;
const orbState = (snap: DeskSnapshot, muted: boolean): OrbState => (muted && (snap.status === "idle" || snap.status === "speaking") ? "muted" : snap.status);
const pct = (v: unknown) => { const n = Number(v); return v == null || !Number.isFinite(n) ? "—" : `${n > 0 ? "+" : ""}${n.toFixed(2)}%`; };
const tone = (v: unknown) => (Number(v) > 0 ? "text-gain" : Number(v) < 0 ? "text-loss" : "text-muted-foreground");

/** The docked desk. Renders nothing for members who do not have the desk (the server decides). */
export function SignalDesk() {
  const stateFn = useServerFn(getDeskState);
  const desk = useQuery({ queryKey: STATE_KEY, queryFn: () => stateFn(), staleTime: 60_000, retry: 1 });
  if (!desk.data?.available) return null;
  return <DeskDock state={desk.data} />;
}

function Orb({ state, accent, level, className }: { state: OrbState; accent: string; level?: () => number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || state !== "speaking" || !level || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { el?.style.setProperty("--desk-level", "0"); return; }
    let frame = 0, smooth = 0;
    const tick = () => { smooth += (level() - smooth) * 0.25; el.style.setProperty("--desk-level", smooth.toFixed(3)); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [state, level]);
  return (
    <span ref={ref} aria-hidden className={cn("desk-orb", className)} data-state={state} data-accent={accent}>
      <span className="desk-orb-pulse" /><span className="desk-orb-pulse" /><span className="desk-orb-ring" /><span className="desk-orb-core" />
      {state === "muted" && <VolumeX className="absolute size-4 text-muted-foreground" />}
    </span>
  );
}

function DeskDock({ state }: { state: DeskState }) {
  const qc = useQueryClient();
  const sessionFn = useServerFn(voiceSession), toolFn = useServerFn(voiceMarketTool), saveFn = useServerFn(saveDeskPrefs), previewFn = useServerFn(previewDeskVoice);
  const fns = useRef({ sessionFn, toolFn }); fns.current = { sessionFn, toolFn };
  const [desk] = useState(() => new DeskController({
    start: (mode) => fns.current.sessionFn({ data: { action: "start", mode } }) as Promise<any>,
    heartbeat: (session_id) => fns.current.sessionFn({ data: { action: "heartbeat", session_id } }) as Promise<any>,
    end: (session_id, reason, text_turns) => fns.current.sessionFn({ data: { action: "end", session_id, reason, text_turns } }),
    runTool: (tool, args) => fns.current.toolFn({ data: { tool, args } }) as Promise<ToolResult>,
    onUsage: () => { void qc.invalidateQueries({ queryKey: STATE_KEY }); },
  }));
  const snap = useSyncExternalStore(desk.subscribe, desk.getSnapshot, desk.getSnapshot);
  const [open, setOpen] = useState(false), [settings, setSettings] = useState(false), [text, setText] = useState(""), [previewing, setPreviewing] = useState(false);
  const prefs = state.prefs, shown = orbState(snap, prefs.muted);
  const latched = useRef(false), pressedAt = useRef(0), logRef = useRef<HTMLDivElement>(null), preview = useRef<HTMLAudioElement | null>(null);

  useEffect(() => { desk.voice = prefs.voice_name; desk.idleSeconds = state.idle_seconds; desk.handsFreeIdleSeconds = state.hands_free_idle_seconds; desk.setMuted(prefs.muted); }, [desk, prefs.voice_name, prefs.muted, state.idle_seconds, state.hands_free_idle_seconds]);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => { desk.accessToken = data.session?.access_token ?? null; });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      desk.accessToken = session?.access_token ?? null;
      if (event === "SIGNED_OUT") { try { sessionStorage.removeItem(GREETED_KEY); } catch { /* private mode */ } void desk.end("signed_out"); }
    });
    const visibility = () => desk.onVisibility(document.hidden), unload = () => desk.endOnUnload();
    document.addEventListener("visibilitychange", visibility); window.addEventListener("pagehide", unload);
    return () => { data.subscription.unsubscribe(); document.removeEventListener("visibilitychange", visibility); window.removeEventListener("pagehide", unload); void desk.end("closed"); };
  }, [desk]);
  useEffect(() => { const el = logRef.current; if (el) el.scrollTop = el.scrollHeight; }, [snap.items, open]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  });

  const close = () => { setOpen(false); setSettings(false); latched.current = false; preview.current?.pause(); void desk.end("panel_closed"); };
  const savePrefs = (patch: Partial<Prefs>) => {
    qc.setQueryData(STATE_KEY, (old: DeskState | undefined) => (old ? { ...old, prefs: { ...old.prefs, ...patch } } : old));
    void saveFn({ data: patch as any }).catch(() => { void qc.invalidateQueries({ queryKey: STATE_KEY }); });
  };
  const playPreview = async () => {
    setPreviewing(true);
    try {
      const r = await previewFn({ data: { voice: prefs.voice_name as (typeof VOICE_IDS)[number] } });
      if (r.audio_url) { preview.current?.pause(); preview.current = new Audio(r.audio_url); await preview.current.play(); }
      else desk.note("The voice sample is not available right now.");
    } catch { desk.note("The voice sample could not be played."); } finally { setPreviewing(false); }
  };
  // Hold to talk, or tap once to keep the microphone open and tap again to send.
  const talkDown = () => { if (snap.talking && latched.current) { latched.current = false; desk.stopTalk(); return; } pressedAt.current = Date.now(); latched.current = false; void desk.startTalk(); };
  const talkUp = () => { if (latched.current || !pressedAt.current) return; if (Date.now() - pressedAt.current < 350) { latched.current = true; return; } pressedAt.current = 0; desk.stopTalk(); };
  const acknowledge = () => {
    qc.setQueryData(STATE_KEY, (old: DeskState | undefined) => (old ? { ...old, notice_acknowledged: true } : old));
    void saveFn({ data: { acknowledge_notice: true } }).catch(() => { void qc.invalidateQueries({ queryKey: STATE_KEY }); });
  };
  const submit = (e: FormEvent) => { e.preventDefault(); const q = text.trim(); if (!q) return; setText(""); void desk.sendText(q); };

  const cap = state.quota.daily_cap, used = snap.remainingMinutes != null ? Math.max(0, cap - snap.remainingMinutes) : state.quota.used_today;
  const usedShown = Math.min(cap, Math.round(used * 10) / 10);

  return (
    <>
      <DeskGreeting prefs={prefs} hidden={open} onHandsFree={() => { setOpen(true); if (state.notice_acknowledged) void desk.setHandsFree(true); }} onOpen={() => setOpen(true)} />
      {!open && (
        <button type="button" onClick={() => setOpen(true)} aria-label="Open Signal Desk voice assistant"
          className="group fixed bottom-[calc(5rem_+_env(safe-area-inset-bottom))] right-4 z-30 rounded-full outline-hidden focus-visible:ring-3 focus-visible:ring-ring lg:bottom-6 lg:right-6">
          <Orb state={shown} accent={prefs.accent} level={desk.level} className="size-14 lg:size-16" />
          <span className="pointer-events-none absolute right-full top-1/2 mr-2 -translate-y-1/2 whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            {shown === "sleeping" ? "Tap to wake" : DESK_NAME}
          </span>
        </button>
      )}
      {open && (
        <div role="dialog" aria-label={DESK_NAME} onPointerDown={desk.activity} onKeyDown={desk.activity}
          className="fixed inset-x-0 bottom-0 z-40 flex max-h-[88dvh] flex-col rounded-t-2xl border bg-popover text-popover-foreground shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:max-h-[min(44rem,calc(100dvh_-_3rem))] sm:w-[400px] sm:rounded-2xl">
          <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b px-4 py-3">
            <Orb state={shown} accent={prefs.accent} level={desk.level} className="size-11" />
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold">{DESK_NAME}{state.staff_preview && <span title="Only staff can see the desk until it is switched on for members" className="ml-2 rounded border px-1.5 py-0.5 align-middle text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Preview</span>}</h2>
              <p role="status" className="text-xs text-muted-foreground">{LABELS[shown]}{snap.handsFree ? " · Hands-free on" : ""}</p>
            </div>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="ghost" className="size-11" aria-label={prefs.muted ? "Unmute the desk" : "Mute the desk"} aria-pressed={prefs.muted} onClick={() => savePrefs({ muted: !prefs.muted })}>{prefs.muted ? <VolumeX /> : <Volume2 />}</Button>
              <Button size="icon" variant="ghost" className="size-11" aria-label="Desk settings" aria-expanded={settings} onClick={() => setSettings((s) => !s)}><Settings2 /></Button>
              <Button size="icon" variant="ghost" className="size-11" aria-label="Close Signal Desk" onClick={close}><X /></Button>
            </div>
          </header>

          {settings && (
            <div className="flex flex-col gap-3 border-b px-4 py-3 text-sm">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
                <div className="min-w-0"><Label htmlFor="desk-voice" className="mb-1 block text-xs text-muted-foreground">Voice</Label>
                  <Select value={prefs.voice_name} onValueChange={(v) => savePrefs({ voice_name: v })}>
                    <SelectTrigger id="desk-voice" className="w-full capitalize"><SelectValue /></SelectTrigger>
                    <SelectContent>{VOICE_ORDER.map((v) => <SelectItem key={v} value={v} className="capitalize">{v}{v === "lux" ? " (default)" : ""}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <Button variant="outline" disabled={previewing} onClick={playPreview}><Play />Preview</Button>
              </div>
              <div className="flex items-center justify-between gap-3"><Label htmlFor="desk-briefing">Spoken greeting at sign-in</Label><Switch id="desk-briefing" checked={prefs.briefing_enabled} onCheckedChange={(v) => savePrefs({ briefing_enabled: v })} /></div>
              <div className="flex items-center justify-between gap-3"><Label htmlFor="desk-mute">Mute the desk's voice</Label><Switch id="desk-mute" checked={prefs.muted} onCheckedChange={(v) => savePrefs({ muted: v })} /></div>
              <div className="flex items-center justify-between gap-3"><span>Accent</span>
                <div role="radiogroup" aria-label="Accent color" className="flex gap-1">{ACCENTS.map(([id, label]) => <Button key={id} role="radio" aria-checked={prefs.accent === id} size="sm" variant={prefs.accent === id ? "secondary" : "ghost"} onClick={() => savePrefs({ accent: id })}>{label}</Button>)}</div>
              </div>
              {snap.connected && <p className="text-xs text-muted-foreground">A new voice applies from the next session.</p>}
            </div>
          )}

          {!state.notice_acknowledged ? (
            <section aria-label="Before you start" className="flex flex-col gap-4 px-4 pb-[calc(1rem_+_env(safe-area-inset-bottom))] pt-4">
              <h3 className="text-sm font-semibold">Before you start</h3>
              <p className="text-sm leading-relaxed">{FIRST_USE_NOTICE}</p>
              <Button className="h-11" onClick={acknowledge}>I understand</Button>
              <p className="text-[11px] leading-snug text-muted-foreground">{DESK_FOOTER}</p>
            </section>
          ) : (<>
          <div ref={logRef} role="log" aria-live="polite" aria-label="Conversation" className="flex min-h-40 flex-1 flex-col gap-2.5 overflow-y-auto px-4 py-3">
            {!snap.items.length && <p className="my-auto text-center text-sm text-muted-foreground">Ask for the latest news, top gainers and losers, upcoming events, or implied volatility for up to five tickers.</p>}
            {snap.items.map((item) => item.kind === "card" ? <DeskCard key={item.id} result={item.result} />
              : item.kind === "note" ? <p key={item.id} className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">{item.text}</p>
              : <p key={item.id} className={cn("max-w-[88%] rounded-lg px-3 py-2 text-sm", item.kind === "user" ? "self-end bg-secondary" : "self-start border bg-card")}><span className="sr-only">{item.kind === "user" ? "You: " : "Signal Desk: "}</span>{item.text}</p>)}
          </div>

          <div className="flex flex-col gap-3 border-t px-4 pb-[calc(0.75rem_+_env(safe-area-inset-bottom))] pt-3">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground"><span>Voice today: {usedShown} of {cap} min</span>{state.quota.voice_off ? <span>Voice is paused</span> : state.quota.paused_today ? <span>{VOICE_PAUSED_TODAY}</span> : null}</div>
              <Progress value={cap > 0 ? Math.min(100, (used / cap) * 100) : 0} className="h-1" aria-label="Voice minutes used today" />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <Button type="button" aria-pressed={snap.talking} disabled={snap.handsFree || snap.micBlocked} variant={snap.talking ? "default" : "secondary"} className="h-12 touch-none select-none"
                onPointerDown={(e) => { e.preventDefault(); talkDown(); }} onPointerUp={talkUp} onPointerCancel={talkUp} onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); if (snap.talking) { latched.current = false; desk.stopTalk(); } else { latched.current = true; pressedAt.current = Date.now(); void desk.startTalk(); } } }}>
                <Mic />{snap.talking ? (latched.current ? "Tap to send" : "Release to send") : snap.status === "connecting" ? "Connecting…" : "Hold to talk"}
              </Button>
              {snap.connected ? <Button type="button" variant="outline" className="h-12" onClick={() => { latched.current = false; void desk.end("ended_by_member"); }}><Square />End</Button> : <span />}
            </div>
            <div className="flex items-center justify-between gap-3 text-sm"><Label htmlFor="desk-hands-free">Hands-free<span className="block text-xs font-normal text-muted-foreground">Listens while this tab is open and visible</span></Label><Switch id="desk-hands-free" checked={snap.handsFree} disabled={snap.micBlocked} onCheckedChange={(v) => void desk.setHandsFree(v)} /></div>
            <form onSubmit={submit} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Type a question" aria-label="Type a question for the Signal Desk" className="h-11" />
              <Button type="submit" size="icon" className="size-11" aria-label="Send question" disabled={!text.trim()}><Send /></Button>
            </form>
            <p className="text-[10px] leading-snug text-muted-foreground">{DESK_FOOTER}</p>
          </div>
          </>)}
        </div>
      )}
    </>
  );
}

/** Shown once per sign-in. The audio is a cached recording; no live voice session is opened for it. */
function DeskGreeting({ prefs, hidden, onHandsFree, onOpen }: { prefs: Prefs; hidden: boolean; onHandsFree: () => void; onOpen: () => void }) {
  const briefingFn = useServerFn(getWelcomeBriefing);
  const [briefing, setBriefing] = useState<Briefing | null>(null), [needsTap, setNeedsTap] = useState(false);
  const asked = useRef(false), mounted = useRef(false), audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; audio.current?.pause(); }; }, []);
  useEffect(() => {
    if (asked.current) return; asked.current = true;
    void (async () => {
      const { data } = await supabase.auth.getSession(); const userId = data.session?.user.id;
      try { if (!userId || sessionStorage.getItem(GREETED_KEY) === userId) return; sessionStorage.setItem(GREETED_KEY, userId); } catch { return; }
      const wantAudio = prefs.briefing_enabled && !prefs.muted;
      const result = await briefingFn({ data: { audio: wantAudio } }).catch(() => null);
      if (!mounted.current || !result?.ok) return;
      setBriefing(result);
      if (wantAudio && result.audio_url) { audio.current = new Audio(result.audio_url); audio.current.play().catch(() => setNeedsTap(true)); }
    })();
    // once per sign-in: later preference changes must not replay it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dismiss = () => { audio.current?.pause(); setBriefing(null); };
  if (!briefing || hidden) return null;
  const { tape, movers, events } = briefing.cards, gainer = movers.gainers[0], loser = movers.losers[0], macro = events.macro[0];
  return (
    <section aria-label="Signal Desk greeting" className="fixed inset-x-3 bottom-[calc(9rem_+_env(safe-area-inset-bottom))] z-30 rounded-xl border bg-popover p-4 text-popover-foreground shadow-2xl sm:inset-x-auto sm:right-6 sm:w-[360px] lg:bottom-28">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0"><p className="text-xs uppercase tracking-wider text-muted-foreground">{DESK_NAME}</p><h2 className="truncate text-base font-semibold">{briefing.greeting_text}</h2></div>
        <Button size="icon" variant="ghost" className="-mr-2 -mt-2 size-11" aria-label="Dismiss greeting" onClick={dismiss}><X /></Button>
      </div>
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        {tape.filter((t: any) => t.percent_change != null).map((t: any) => <div key={t.symbol} className="contents"><dt className="font-semibold">{t.symbol}</dt><dd><span className={cn("num", tone(t.percent_change))}>{pct(t.percent_change)}</span> <span className="text-xs text-muted-foreground">{t.basis}{briefing.stock_feed === "iex" ? " · IEX" : ""}</span></dd></div>)}
        {gainer && <div className="contents"><dt className="text-muted-foreground">Top gainer</dt><dd className="truncate">{gainer.symbol} <span className={cn("num", tone(gainer.percent_change))}>{pct(gainer.percent_change)}</span></dd></div>}
        {loser && <div className="contents"><dt className="text-muted-foreground">Top loser</dt><dd className="truncate">{loser.symbol} <span className={cn("num", tone(loser.percent_change))}>{pct(loser.percent_change)}</span></dd></div>}
        <div className="contents"><dt className="text-muted-foreground">Next event</dt><dd className="truncate">{macro ? `${macro.title} · ${macro.event_date}` : "Calendar data not available yet."}</dd></div>
      </dl>
      <p className="mt-3 text-sm">How can I assist you?</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {needsTap && <Button size="sm" onClick={() => { setNeedsTap(false); audio.current?.play().catch(() => setNeedsTap(true)); }}><Play />Play briefing</Button>}
        <Button size="sm" variant="secondary" onClick={() => { dismiss(); onOpen(); }}>Ask the desk</Button>
        <Button size="sm" variant="outline" onClick={() => { dismiss(); onHandsFree(); }}>Enable hands-free for this session</Button>
      </div>
      <p className="mt-3 text-[11px] leading-snug text-muted-foreground">As of {etTime(briefing.as_of)}. {briefing.data_note}</p>
    </section>
  );
}
