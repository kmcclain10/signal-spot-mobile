import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Radar, TrendingUp } from "lucide-react";

export const Route = createFileRoute("/_authenticated/scanner")({
  staticData: { sitemap: false },
  head: () => ({ meta: [{ title: "Scanner | The Signal Spot" }, { name: "description", content: "Market scanners that find setups across the largest US stocks." }, { name: "robots", content: "noindex" }] }),
  component: ScannerPage,
});

const SCANS = [
  { id: "ema-cross", title: "EMA Crossover Scan", body: "Finds large US stocks where the 9 EMA is about to cross, or just crossed, the 20 EMA on the timeframe you pick.", status: "Coming next" },
];

function ScannerPage() {
  return <div className="space-y-7">
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <div className="min-w-0"><h1 className="flex items-center gap-2 text-3xl font-semibold"><Radar className="size-7 shrink-0 text-primary" />Scanner</h1><p className="mt-2 text-sm text-muted-foreground">Scan the market for setups before they become alerts.</p></div>
      <Link to="/signals" className="flex shrink-0 items-center gap-1 text-sm text-primary">Alerts<ArrowRight className="size-4" /></Link>
    </header>
    <section aria-label="Scans" className="space-y-3">
      {SCANS.map(s => <article key={s.id} className="rounded-xl border bg-card p-5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3"><h2 className="flex min-w-0 items-center gap-2 font-semibold"><TrendingUp className="size-4 shrink-0 text-primary" /><span className="truncate">{s.title}</span></h2><span className="shrink-0 rounded-md bg-secondary px-2 py-0.5 text-xs text-muted-foreground">{s.status}</span></div>
        <p className="mt-3 text-sm text-muted-foreground">{s.body}</p>
      </article>)}
    </section>
    <p className="text-xs text-muted-foreground">Scanner results are educational information, not recommendations.</p>
  </div>;
}
