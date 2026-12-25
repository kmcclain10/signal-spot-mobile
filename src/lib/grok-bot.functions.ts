import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Kill switch / emergency flatten for the signed-in member's Grok-gated engine. Closes only that engine's positions. */
export const flattenGrokBot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { flattenGrokEngine } = await import("@/lib/server/grok-engine.server");
    const outcome = await flattenGrokEngine(context.userId);
    return { killSwitch: outcome.killSwitch, mode: outcome.mode, marketOpen: outcome.marketOpen, closed: outcome.closed, stillOpen: outcome.stillOpen, error: outcome.error ? "Some positions could not be closed; the kill switch is on." : null };
  });
