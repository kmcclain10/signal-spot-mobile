import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { emptyTerminalData, terminalDataRequestSchema } from "@/lib/terminal-data";

/** Read-only Terminal data. Uses the owner's paper connection for market data and only ever sends GET requests. */
export const getTerminalData = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => terminalDataRequestSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date();
    // SEC EDGAR is public and keyless; filings do not require an Alpaca connection.
    if (data.kind === "fil") {
      const { createSecFetcher, databaseTerminalCache, loadTerminalFilings } = await import("@/lib/server/terminal-macro.server");
      return loadTerminalFilings(databaseTerminalCache(supabaseAdmin), createSecFetcher(), data.symbol, now);
    }
    const [{ iwmAlpaca }, { loadTerminalData }] = await Promise.all([
      import("@/lib/server/iwm-alpaca.server"), import("@/lib/server/terminal-data.server"),
    ]);
    let api: Awaited<ReturnType<typeof iwmAlpaca>>;
    try { api = await iwmAlpaca(supabaseAdmin, context.userId); }
    catch { return emptyTerminalData(data, now.toISOString(), "Connect an Alpaca paper account in Settings → Connections to load market data."); }
    return loadTerminalData((path, marketData) => api.call(path, "GET", undefined, marketData), data, now);
  });
