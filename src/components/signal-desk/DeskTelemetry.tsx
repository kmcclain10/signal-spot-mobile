import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getVoiceTelemetry } from "@/lib/voice-desk.functions";
import { Button } from "@/components/ui/button";

const usd = (v: unknown) => `$${Number(v ?? 0).toFixed(2)}`;
const length = (seconds: unknown) => { const s = Math.round(Number(seconds ?? 0)); return s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "—"; };

/** Staff-only Signal Desk usage. Costs are estimates from session length, not the provider's invoice. */
export function DeskTelemetry() {
  const fn = useServerFn(getVoiceTelemetry);
  const q = useQuery({ queryKey: ["signal-desk-telemetry"], queryFn: () => fn(), staleTime: 60_000 });
  return (
    <section className="space-y-3 rounded-lg border p-4" aria-labelledby="desk-usage-heading">
      <h2 id="desk-usage-heading" className="font-semibold">Signal Desk usage</h2>
      {q.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading usage…</p>
        : q.error ? <p role="alert" className="text-sm">Could not load usage. <Button variant="link" onClick={() => q.refetch()}>Retry</Button></p> : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted-foreground">Members</dt><dd>{q.data.config.kill_switch ? "Paused for everyone" : q.data.config.feature_enabled ? "Switched on" : "Off (staff preview)"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Estimated spend today</dt><dd className="num">{usd(q.data.config.spend_today_usd)} of {usd(q.data.config.spend_cap_usd)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Live sessions</dt><dd className="num">{q.data.config.active_sessions} of {q.data.config.max_concurrent_sessions}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Daily minutes</dt><dd className="num">Trial {q.data.config.trial_daily_minutes} · Alerts {q.data.config.alerts_daily_minutes} · Bots {q.data.config.automation_daily_minutes}</dd></div>
          </dl>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <caption className="sr-only">Signal Desk usage by day, Eastern Time</caption>
              <thead><tr className="text-left text-xs text-muted-foreground">
                <th className="py-1.5 font-medium">Day (ET)</th><th className="py-1.5 text-right font-medium">Sessions</th><th className="py-1.5 text-right font-medium">Push-to-talk min</th><th className="py-1.5 text-right font-medium">Hands-free min</th><th className="py-1.5 text-right font-medium">Text min</th>
                <th className="py-1.5 text-right font-medium">Est. cost</th><th className="py-1.5 text-right font-medium">Avg length</th><th className="py-1.5 text-right font-medium">Minute-cap hits</th><th className="py-1.5 text-right font-medium">Busy</th><th className="py-1.5 text-right font-medium">Paused</th><th className="py-1.5 text-right font-medium">Errors</th>
              </tr></thead>
              <tbody>
                {q.data.days.map((d) => (
                  <tr key={d.day} className="border-t">
                    <td className="num py-1.5">{d.day}</td><td className="num py-1.5 text-right">{d.sessions}</td><td className="num py-1.5 text-right">{d.push_to_talk_minutes}</td><td className="num py-1.5 text-right">{d.hands_free_minutes}</td><td className="num py-1.5 text-right">{d.text_minutes}</td>
                    <td className="num py-1.5 text-right">{usd(d.cost_usd)}</td><td className="num py-1.5 text-right">{length(d.avg_seconds)}</td><td className="num py-1.5 text-right">{d.quota_hits}</td><td className="num py-1.5 text-right">{d.busy_rejections}</td><td className="num py-1.5 text-right">{d.paused_rejections}</td><td className="num py-1.5 text-right">{d.errors}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">Cost is our estimate from session length. No microphone audio or transcripts are stored. Live member access needs counsel, data-vendor and privacy-policy review first.</p>
        </>
      )}
    </section>
  );
}
