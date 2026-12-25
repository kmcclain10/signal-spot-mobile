import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { VOICE_IDS, VOICE_TOOLS } from "@/lib/voice-desk";

const NOT_AVAILABLE = "The Signal Desk is not available on this account yet.";

/** The four read-only market tools. Each returns card data, a short spoken summary, an as-of time and a data note. */
export const voiceMarketTool = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ tool: z.enum(VOICE_TOOLS), args: z.record(z.string(), z.unknown()).default({}) }).parse(input))
  .handler(async ({ data, context }) => {
    const { deskAccess, runVoiceTool } = await import("@/lib/server/voice-desk.server");
    if (!await deskAccess(context.supabase, context.userId)) return { ok: false as const, error: NOT_AVAILABLE };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try { return await runVoiceTool(data.tool, data.args, { db: context.supabase, settingsDb: supabaseAdmin, userId: context.userId }); }
    catch { return { ok: false as const, error: "Market data is unavailable right now. Try again in a minute." }; }
  });

const sessionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), mode: z.enum(["push_to_talk", "hands_free", "text"]) }),
  z.object({ action: z.literal("heartbeat"), session_id: z.string().uuid() }),
  z.object({ action: z.literal("end"), session_id: z.string().uuid(), reason: z.string().max(60).default("closed"), text_turns: z.number().int().min(0).max(500).default(0) }),
]);
/** Starts, keeps alive or ends the signed-in member's own voice session. Only a short-lived browser token is ever returned. */
export const voiceSession = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => sessionInput.parse(input))
  .handler(async ({ data, context }) => {
    const [{ supabaseAdmin }, desk] = await Promise.all([import("@/integrations/supabase/client.server"), import("@/lib/server/voice-desk.server")]);
    if (data.action === "start") return desk.startVoiceSession(supabaseAdmin, context.userId, data.mode);
    if (data.action === "heartbeat") return desk.touchVoiceSession(supabaseAdmin, context.userId, data.session_id);
    return desk.endVoiceSession(supabaseAdmin, context.userId, data.session_id, data.reason, data.text_turns);
  });

/** Greeting text, briefing cards and (when allowed) a 10-minute link to the cached greeting audio. */
export const getWelcomeBriefing = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ audio: z.boolean().default(true) }).parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const [{ supabaseAdmin }, desk] = await Promise.all([import("@/integrations/supabase/client.server"), import("@/lib/server/voice-desk.server")]);
    if (!await desk.deskAccess(context.supabase, context.userId)) return { ok: false as const, error: NOT_AVAILABLE };
    return { ok: true as const, ...(await desk.welcomeBriefing({ db: supabaseAdmin, userDb: context.supabase, userId: context.userId, audio: data.audio })) };
  });

/** Whether this member can see the desk, plus their preferences and today's voice minutes. */
export const getDeskState = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [{ supabaseAdmin }, desk] = await Promise.all([import("@/integrations/supabase/client.server"), import("@/lib/server/voice-desk.server")]);
    return desk.deskState(supabaseAdmin, context.supabase, context.userId);
  });

const prefsInput = z.object({ voice_name: z.enum(VOICE_IDS).optional(), briefing_enabled: z.boolean().optional(), muted: z.boolean().optional(), accent: z.enum(["amber", "cyan", "emerald"]).optional(), acknowledge_notice: z.literal(true).optional() });
export const saveDeskPrefs = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => prefsInput.parse(input))
  .handler(async ({ data, context }) => {
    const desk = await import("@/lib/server/voice-desk.server");
    if (!await desk.deskAccess(context.supabase, context.userId)) return { ok: false as const };
    return desk.saveVoicePrefs(context.supabase, context.userId, data);
  });

/** A cached sample of one built-in voice, so the owner can audition them. */
export const previewDeskVoice = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ voice: z.enum(VOICE_IDS) }).parse(input))
  .handler(async ({ data, context }) => {
    const [{ supabaseAdmin }, desk] = await Promise.all([import("@/integrations/supabase/client.server"), import("@/lib/server/voice-desk.server")]);
    if (!await desk.deskAccess(context.supabase, context.userId)) return { audio_url: null };
    return desk.voicePreview(supabaseAdmin, data.voice);
  });

/** Staff only: daily Signal Desk usage, estimated cost, refusals and errors. */
export const getVoiceTelemetry = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (role.error || role.data !== true) throw new Error("Staff access required");
    const [{ supabaseAdmin }, desk] = await Promise.all([import("@/integrations/supabase/client.server"), import("@/lib/server/voice-desk.server")]);
    return desk.voiceTelemetry(supabaseAdmin);
  });
