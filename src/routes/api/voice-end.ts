import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const body = z.object({ session_id: z.string().uuid(), reason: z.string().max(60).default("closed"), text_turns: z.number().int().min(0).max(500).default(0) });
/** Ends the caller's own voice session when the page is closing, where a normal call would be cut off. */
export const Route = createFileRoute("/api/voice-end")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({ request }) => {
    const desk = await import("@/lib/server/voice-desk.server");
    const userId = await desk.userIdFromBearer(request);
    if (!userId) return new Response("Unauthorized", { status: 401 });
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response("Bad request", { status: 400 });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await desk.endVoiceSession(supabaseAdmin, userId, parsed.data.session_id, parsed.data.reason, parsed.data.text_turns);
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } } },
});
