import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Read-only bot control-center data: settings, state, run history and errors for the signed-in owner. */
export const getBotsOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase;
    const [settings, state, runs, errors, engineSettings, engineOrders, admin] = await Promise.all([
      db.from("iwm_strategy_settings").select("*").eq("user_id", context.userId).maybeSingle(),
      db.from("iwm_strategy_state").select("*").eq("user_id", context.userId).maybeSingle(),
      db.from("bot_runs").select("ok,duration_ms,started_at,finished_at,error").eq("user_id", context.userId).order("started_at", { ascending: false }).limit(50),
      db.from("bot_errors").select("created_at,where,message").eq("user_id", context.userId).order("created_at", { ascending: false }).limit(20),
      db.from("bot_settings").select("mode,live_confirm,is_enabled,kill_switch_active").eq("user_id", context.userId).maybeSingle(),
      // Every engine trade, winners and losers alike, newest first; never filtered by result.
      db.from("bot_orders").select("id,mode,trade_date,symbol,option_symbol,direction,qty,fill_price,exit_price,status,exit_reason,pnl_usd,pnl_pct,opened_at,closed_at").eq("user_id", context.userId).order("trade_date", { ascending: false }).order("opened_at", { ascending: false, nullsFirst: false }).order("id").limit(200),
      db.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    ]);
    if (settings.error || state.error || runs.error || errors.error || engineSettings.error || engineOrders.error) throw new Error("Could not read bot status");
    return { settings: settings.data, state: state.data, runs: runs.data ?? [], errors: errors.data ?? [], engineSettings: engineSettings.data, engineOrders: engineOrders.data ?? [], isAdmin: !admin.error && admin.data === true };
  });
