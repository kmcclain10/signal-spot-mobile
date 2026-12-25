import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Bot, Library, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getBotsOverview } from "@/lib/bots.functions";
import { saveIwmSettings, acknowledgeIwmReview } from "@/lib/iwm.functions";
import { allocationSummary, botHealth, ledgerSummary, runStats } from "@/lib/bots-rules";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { useAccountConfirmation } from "@/components/AccountSecurity";
import { sensitiveIwmChange } from "@/lib/account-rules";
import { SeparateBots, separateBotsOptions } from "@/components/SeparateBots";
import { ModeBadge, SimulationBanner } from "@/components/common";

const options = queryOptions({ queryKey: ["bots-overview"], queryFn: () => getBotsOverview(), refetchInterval: 30000 });
export const Route = createFileRoute("/_authenticated/bots")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Bots | The Signal Spot" },
      { name: "description", content: "Bot controls with clearly labeled paper and live accounts: allocation, health, run history and safety switches." },
      { property: "og:title", content: "Bots | The Signal Spot" },
      { property: "og:description", content: "Bot allocation, controls and run health, labeled paper or live." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => { await Promise.all([context.queryClient.ensureQueryData(options),context.queryClient.ensureQueryData(separateBotsOptions)]); },
  component: BotsPage,
});

const cash = (v: unknown) => Number(v ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
const time = (v: string) => new Date(v).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET";
const HEALTH_TONE: Record<string, string> = { running: "text-gain", paused: "text-warning", offline: "text-destructive", disabled: "text-muted-foreground" };
type EngineOrder = { id: string; mode: string; trade_date: string; symbol: string; direction: string; qty: number; fill_price: number | null; exit_price: number | null; status: string; exit_reason: string | null; pnl_usd: number | null; pnl_pct: number | null; opened_at: string | null };

function EngineLedger({ orders, settings }: { orders: EngineOrder[]; settings: { mode: string; live_confirm: boolean; is_enabled: boolean } | null }) {
  const active: "paper" | "live" = settings?.mode === "live" && settings.live_confirm ? "live" : "paper";
  const [view, setView] = useState<"paper" | "live">(active);
  const rows = orders.filter((o) => o.mode === view);
  const s = ledgerSummary(orders, view);
  const kpis: [string, string, string][] = [
    ["Wins", String(s.wins), "text-gain"], ["Losses", String(s.losses), "text-loss"],
    ["Total gains", cash(s.grossWinUsd), "text-gain"], ["Total losses", cash(s.grossLossUsd), "text-loss"],
    ["Net result", cash(s.netUsd), s.netUsd > 0 ? "text-gain" : s.netUsd < 0 ? "text-loss" : ""], ["Closed / open", `${s.closed} / ${s.open}`, ""],
  ];
  return (
    <section aria-labelledby="engine-heading" className="space-y-4 rounded-lg border bg-card p-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="engine-heading" className="font-semibold">Rule-filtered options engine</h2>
          <ModeBadge mode={view} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          We scan SPY, QQQ and large-cap stocks against our published strategy rules. A rule-based pre-trade filter and regime classifier (xAI Grok) can only skip or reduce a qualifying setup; it cannot raise the risk caps. It is not personalized investment advice.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{settings?.is_enabled ? "Engine on" : "Engine off"} • currently set to the {active} account</p>
      </div>
      <div role="group" aria-label="Account shown" className="inline-flex rounded-md border p-0.5">
        {(["paper", "live"] as const).map((m) => (
          <Button key={m} size="sm" variant={view === m ? "secondary" : "ghost"} aria-pressed={view === m} onClick={() => setView(m)}>{m === "paper" ? "Paper" : "Live"}</Button>
        ))}
      </div>
      <div>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-medium">Results — all closed trades<ModeBadge mode={view} /></h3>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
          {kpis.map(([label, value, tone]) => (
            <div key={label} data-testid="ledger-kpi" className="min-w-0 rounded-md border p-2.5"><p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">{label}<ModeBadge mode={view} /></p><p className={cn("num mt-1 font-semibold", tone)}>{value}</p></div>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Every closed trade is counted, losing trades included. {s.breakeven > 0 && `${s.breakeven} closed at breakeven. `}Past results do not guarantee future outcomes.</p>
      </div>
      <div>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-medium">Trade ledger<ModeBadge mode={view} /></h3>
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">No {view} trades recorded yet.</p> : (
          <ul className="max-h-96 overflow-y-auto">
            {rows.map((o) => {
              const pnl = o.pnl_usd == null ? null : Number(o.pnl_usd);
              return (
                <li key={o.id} data-testid="ledger-row" className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 border-b py-2 text-xs">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 font-medium"><ModeBadge mode={view} />{o.symbol} {o.direction} × {o.qty}</p>
                    <p className="mt-0.5 break-words text-muted-foreground">{o.opened_at ? time(o.opened_at) : o.trade_date} • {o.status}{o.exit_reason ? ` • ${o.exit_reason.replace(/_/g, " ")}` : ""}</p>
                    {o.fill_price != null && <p className="num text-muted-foreground">In {cash(o.fill_price)}{o.exit_price != null && <> • Out {cash(o.exit_price)}</>}</p>}
                  </div>
                  <p className={cn("num shrink-0 text-right font-semibold", pnl == null ? "text-muted-foreground" : pnl > 0 ? "text-gain" : pnl < 0 ? "text-loss" : "")}>
                    {pnl == null ? "—" : cash(pnl)}{pnl != null && o.pnl_pct != null && <span className="block font-normal">{Number(o.pnl_pct).toFixed(1)}%</span>}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function BotsPage() {
  const confirmation = useAccountConfirmation();
  const { data } = useSuspenseQuery(options);
  const qc = useQueryClient();
  const user = Route.useRouteContext().user;
  const save = useServerFn(saveIwmSettings);
  const acknowledge = useServerFn(acknowledgeIwmReview);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(new Date());
  const settings = data.settings ?? { enabled: false, kill_switch: false, max_daily_loss: 100, starting_bankroll: 200, bank_trigger: 25200 };
  const [lossDraft, setLossDraft] = useState(String(settings.max_daily_loss ?? 100));
  useEffect(() => { setLossDraft(String(settings.max_daily_loss ?? 100)); }, [settings.max_daily_loss]);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 10000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const ch = supabase.channel(`bots-${user.id}`);
    for (const table of ["iwm_strategy_state", "bot_runs"]) ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `user_id=eq.${user.id}` }, () => { qc.invalidateQueries({ queryKey: options.queryKey }); });
    ch.subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user.id, qc]);

  async function persist(values: Record<string, unknown>) {
    if (sensitiveIwmChange(settings, values) && !await confirmation()) return;
    setBusy(true);
    try { await save({ data: values }); await qc.invalidateQueries({ queryKey: options.queryKey }); toast.success("Bot settings saved"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not save settings"); }
    finally { setBusy(false); }
  }

  const health = botHealth(now, settings, data.state);
  const alloc = allocationSummary(settings, data.state);
  const stats = runStats(data.runs);
  const mode = data.settings?.trading_env === "live" ? "live" : "paper";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <SimulationBanner />
      <header>
        <h1 className="text-2xl font-semibold">Bots</h1>
        <p className="mt-1 text-sm text-muted-foreground">We run each bot on its published rules in the Alpaca account you select. Every figure below is labeled paper or live; the two are never combined.</p>
      </header>

      <section className="space-y-5 rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 rounded-md bg-primary/15 p-2 text-primary"><Bot className="size-5" /></span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold">IWM 9/20 Momentum</h2>
                <ModeBadge mode={mode} />
              </div>
              <p className={cn("mt-1 text-sm font-medium", HEALTH_TONE[health.status])}>{health.detail}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="bot-enabled">Enabled</Label>
            <Switch id="bot-enabled" checked={!!settings.enabled} disabled={busy} onCheckedChange={(enabled) => persist({ enabled })} />
          </div>
        </div>

        {data.state?.needs_review && (
          <div className="space-y-2 border-l-2 border-destructive bg-destructive/10 p-3 text-sm text-destructive">
            <p><strong>New trades paused:</strong> {data.state.needs_review}. Check your Alpaca positions, then confirm.</p>
            <Button size="sm" variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { await acknowledge(); await qc.invalidateQueries({ queryKey: options.queryKey }); toast.success("Review confirmed; entries resumed"); } finally { setBusy(false); } }}>Confirm positions and resume</Button>
          </div>
        )}

        <div>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-medium">Allocation<ModeBadge mode={mode} /></h3>
          <div className="grid grid-cols-3 gap-2 text-sm">
            <div className="min-w-0 rounded-md border p-2.5"><p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">Bankroll<ModeBadge mode={mode} /></p><p className="num mt-1 font-semibold">{cash(alloc.allocated)}</p></div>
            <div className="min-w-0 rounded-md border p-2.5"><p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">Balance<ModeBadge mode={mode} /></p><p className="num mt-1 font-semibold">{cash(alloc.balance)}</p></div>
            <div className="min-w-0 rounded-md border p-2.5"><p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">Banked<ModeBadge mode={mode} /></p><p className="num mt-1 font-semibold text-banked">{cash(alloc.banked)}</p></div>
          </div>
          <Progress aria-label="Progress to bank trigger" className="mt-3" value={alloc.progressPct} />
          <p className="mt-1 text-xs text-muted-foreground">Journal banking threshold: {cash(alloc.trigger)}</p>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3 border-t pt-4">
          <div className="space-y-1">
            <Label htmlFor="bot-loss">Daily loss limit ($)</Label>
            <div className="flex gap-2">
              <Input id="bot-loss" type="number" inputMode="decimal" className="w-28" value={lossDraft} onChange={(e) => setLossDraft(e.target.value)} />
              <Button size="sm" variant="outline" disabled={busy || !(Number(lossDraft) > 0)} onClick={() => persist({ max_daily_loss: Number(lossDraft) })}>Save</Button>
            </div>
          </div>
          {settings.kill_switch
            ? <p className="text-sm font-medium text-destructive">Kill switch on — turn Enabled back on to resume</p>
            : <Button variant="destructive" size="sm" disabled={busy} onClick={() => { if (confirm("Stop the bot now? We cancel its working order, request a sale of its open position and turn the bot off.")) persist({ kill_switch: true }); }}>Kill switch</Button>}
        </div>

        <div className="border-t pt-4">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-medium">Run health<ModeBadge mode={mode} /></h3>
          <p className="text-sm text-muted-foreground">
            {stats.total ? `${(stats.successRate * 100).toFixed(1)}% of the last ${stats.total} checks succeeded • average ${(stats.avgDurationMs / 1000).toFixed(1)}s per check` : "No checks recorded yet"}
            {data.state?.last_success_at && <> • last success {time(data.state.last_success_at)}</>}
          </p>
          {stats.failures > 0 && (
            <div className="mt-3 max-h-40 overflow-y-auto">
              {data.runs.filter((r) => !r.ok).slice(0, 5).map((r) => (
                <p key={r.started_at} className="flex items-start gap-2 border-b py-2 text-xs text-destructive"><ModeBadge mode={mode} /><span className="min-w-0 break-words">{time(r.started_at)} — {r.error}</span></p>
              ))}
            </div>
          )}
          {data.errors.length > 0 && (
            <div className="mt-3">
              <h4 className="mb-1 text-xs font-semibold text-muted-foreground">Recent errors</h4>
              <div className="max-h-40 overflow-y-auto">
                {data.errors.slice(0, 5).map((e) => (
                  <p key={e.created_at + e.where} className="flex items-start gap-2 border-b py-2 text-xs text-muted-foreground"><ModeBadge mode={mode} /><span className="min-w-0 break-words">{time(e.created_at)} • {e.where} — {e.message}</span></p>
                ))}
              </div>
            </div>
          )}
        </div>

        <Button asChild variant="outline" className="w-full justify-between">
          <Link to="/iwm">Open full bot screen<ChevronRight /></Link>
        </Button>
      </section>

      <EngineLedger orders={data.engineOrders} settings={data.engineSettings} />

      <SeparateBots userId={user.id} />
      <Button asChild variant="ghost" className="h-auto w-full justify-start gap-3 border py-4">
        <Link to="/strategies">
          <Library className="size-5 text-primary" />
          <span className="min-w-0 whitespace-normal text-left">Strategy playbook<span className="mt-0.5 block text-xs font-normal text-muted-foreground">11 rule-based strategies — published entry and exit rules</span></span>
        </Link>
      </Button>
      {data.isAdmin && (
        <aside data-testid="counsel-gate-note" aria-label="Staff notice" className="flex flex-wrap items-start gap-2 rounded-md border border-dashed p-3 text-xs text-muted-foreground">
          <span className="num shrink-0 rounded-sm border px-1.5 py-0.5 text-[10px] font-bold leading-none tracking-widest">STAFF ONLY</span>
          <span className="min-w-0">Pre-launch gate: live customer-facing auto-trading and AI trade rationales need securities counsel sign-off before we open paid live-automation signups to external subscribers.</span>
        </aside>
      )}
      <footer aria-label="Risk and brokerage disclosures" className="space-y-2 border-t pt-4 text-xs leading-relaxed text-muted-foreground">
        <ul className="list-disc space-y-1.5 pl-4">
          <li>Options trading involves substantial risk of loss and is not suitable for every investor.</li>
          <li>Single-leg long calls and puts require Alpaca Options Level 2 or higher approval. Accounts under $25,000 are subject to FINRA Pattern Day Trader (PDT) limits on margin accounts, whereas cash accounts settle options T+1 without PDT restrictions.</li>
          <li>Automated execution runs strictly against published rule parameters and user-configured risk caps; The Signal Spot does not provide personalized investment advice.</li>
        </ul>
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          <Link to="/terms" className="text-primary underline">Terms</Link>
          <Link to="/privacy" className="text-primary underline">Privacy</Link>
          <Link to="/risk" className="text-primary underline">Risk disclosure</Link>
        </p>
      </footer>
    </div>
  );
}
