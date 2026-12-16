import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { emptyTerminalData, terminalDataRequestSchema } from "@/lib/terminal-data";

/** Read-only Terminal data. Uses the owner's paper connection for market data and only ever sends GET requests. */
export const getTerminalData = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => terminalDataRequestSchema.parse(input))
  .handler(async ({ data, context }) => {
    const [{ supabaseAdmin }, { iwmAlpaca }, { loadTerminalData }] = await Promise.all([
      import("@/integrations/supabase/client.server"), import("@/lib/server/iwm-alpaca.server"), import("@/lib/server/terminal-data.server"),
    ]);
    const now = new Date();
    let api: Awaited<ReturnType<typeof iwmAlpaca>>;
    try { api = await iwmAlpaca(supabaseAdmin, context.userId); }
    catch { return emptyTerminalData(data, now.toISOString(), "Connect an Alpaca paper account in Settings → Connections to load market data."); }
    return loadTerminalData((path, marketData) => api.call(path, "GET", undefined, marketData), data, now);
  });
