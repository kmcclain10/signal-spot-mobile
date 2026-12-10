import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { emaScanSettingsSchema, parseSavedSettings } from "./ema-cross-scan";
import { canReceiveStrategyAlerts } from "./strategy-platform";

export const getScannerSettings = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const [prefs, tier] = await Promise.all([
    context.supabase.from("scanner_preferences").select("ema_cross").eq("user_id", context.userId).maybeSingle(),
    context.supabase.rpc("plan_tier", { _user_id: context.userId }),
  ]);
  if (prefs.error || tier.error) throw new Error("Could not load scanner settings");
  return { settings: parseSavedSettings(prefs.data?.ema_cross), allowed: canReceiveStrategyAlerts(tier.data) };
});

/** Read-only market scan: downloads bars only and never submits broker orders. */
export const runEmaCrossScan = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => emaScanSettingsSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const tier = await db.rpc("plan_tier", { _user_id: context.userId });
    if (tier.error || !canReceiveStrategyAlerts(tier.data)) throw new Error("An Alerts or AI Bots plan is required");
    await db.from("scanner_preferences").upsert({ user_id: context.userId, ema_cross: data, updated_at: new Date().toISOString() });
    const [{ iwmAlpaca }, { runEmaScan }] = await Promise.all([import("./server/iwm-alpaca.server"), import("./server/ema-scan.server")]);
    const settings = await db.from("iwm_strategy_settings").select("trading_env").eq("user_id", context.userId).maybeSingle();
    let api;
    try { api = await iwmAlpaca(db, context.userId, undefined, settings.data?.trading_env === "live" ? "live" : "paper"); }
    catch { return { rows: [], scanned: 0, error: "Connect an Alpaca account in Settings → Connections to run scans." }; }
    try { return { ...(await runEmaScan(api, data, new Date())), error: null }; }
    catch (e) { console.error("ema scan failed", e instanceof Error ? e.message : e); return { rows: [], scanned: 0, error: "Market data is unavailable right now. Try again in a minute." }; }
  });
