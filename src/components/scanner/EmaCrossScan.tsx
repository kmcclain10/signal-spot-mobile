import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Play, Settings2, TrendingUp } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getScannerSettings, runEmaCrossScan } from "@/lib/scanner.functions";
import { QUICK_FILTERS, SCAN_TIMEFRAMES, STATUS_LABEL, ema, isBullish, matchesFilters, nextBarClose, toCsv, type EmaScanSettings, type QuickFilter, type ScanStatus } from "@/lib/ema-cross-scan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const QUICK_LABEL: Record<QuickFilter, string> = { all: "All setups", "bull-cross": "Fresh bullish cross", "bear-cross": "Fresh bearish cross", coiling: "Coiling / near cross" };
type Row = { symbol: string; name: string; price: number; fast: number; slow: number; gapPct: number; status: ScanStatus; barsSinceCross: number | null; lastBar: string; chart: { t: string; c: number }[] };

export function EmaCrossScan() {
  const { data: saved } = useSuspenseQuery({ queryKey: ["scanner-settings"], queryFn: () => getScannerSettings() });
  const [s, setS] = useState<EmaScanSettings>(saved.settings);
  const [custom, setCustom] = useState(saved.settings.customSymbols.join(", "));
  const search = useSearch({ strict: false }) as { filter?: string };
  const quick: QuickFilter = (QUICK_FILTERS as readonly string[]).includes(search.filter ?? "") ? search.filter as QuickFilter : "all";
  const navigate = useNavigate();
  const run = useServerFn(runEmaCrossScan);
  const scan = useMutation({ mutationFn: (settings: EmaScanSettings) => run({ data: settings }) });
  const [open, setOpen] = useState<Row | null>(null);
  const set = <K extends keyof EmaScanSettings>(k: K, v: EmaScanSettings[K]) => setS(p => ({ ...p, [k]: v }));
  const problem = s.fast >= s.slow ? "Fast EMA must be shorter than slow EMA." : s.universe === "custom" && !parsedCustom(custom).length ? "Enter at least one ticker." : null;
  const current = () => ({ ...s, customSymbols: parsedCustom(custom) });
  const start = () => { if (!problem) scan.mutate(current()); };

  // Auto-refresh shortly after each bar closes.
  const latest = useRef(start); latest.current = start;
  useEffect(() => {
    if (!s.autoRefresh || !scan.data) return;
    const wait = nextBarClose(s.timeframe, new Date()) - Date.now() + 20000;
    const id = setTimeout(() => latest.current(), wait);
    return () => clearTimeout(id);
  }, [s.autoRefresh, s.timeframe, scan.data]);

  const rows = useMemo(() => ((scan.data?.rows ?? []) as Row[]).filter(r => matchesFilters(r.status, s.direction, quick)), [scan.data, s.direction, quick]);
  const exportCsv = () => {
    const blob = new Blob([toCsv(rows, s.timeframe)], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `ema-cross-${s.timeframe}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  if (!saved.allowed) return <section className="rounded-xl border bg-card p-5"><h2 className="flex items-center gap-2 font-semibold"><TrendingUp className="size-4 text-primary" />EMA Crossover Scan</h2><p className="mt-2 text-sm text-muted-foreground">The scanner is included with the Alerts and AI Bots plans.</p><Button asChild className="mt-4"><Link to="/plans">See plans</Link></Button></section>;

  return <section aria-label="EMA Crossover Scan" className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
    <div className="min-w-0"><h2 className="flex items-center gap-2 font-semibold"><TrendingUp className="size-4 shrink-0 text-primary" />EMA Crossover Scan</h2>
      <p className="mt-1 text-sm text-muted-foreground">Large US stocks where the {s.fast} EMA is about to cross, or just crossed, the {s.slow} EMA.</p>
      <p className="mt-2 text-xs text-muted-foreground">Run anytime—even overnight, before the open, or on weekends. Closed-market scans use the latest available completed bars. Select “Include extended hours” to include available premarket and after-hours bars.</p></div>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Field label="Timeframe"><Select value={s.timeframe} onValueChange={v => set("timeframe", v as EmaScanSettings["timeframe"])}><SelectTrigger aria-label="Timeframe"><SelectValue /></SelectTrigger><SelectContent>{Object.keys(SCAN_TIMEFRAMES).map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select></Field>
      <Field label="Fast EMA"><Input type="number" inputMode="numeric" value={s.fast} onChange={e => set("fast", Number(e.target.value) || 0)} /></Field>
      <Field label="Slow EMA"><Input type="number" inputMode="numeric" value={s.slow} onChange={e => set("slow", Number(e.target.value) || 0)} /></Field>
      <Field label="Stocks"><Select value={s.universe} onValueChange={v => set("universe", v as EmaScanSettings["universe"])}><SelectTrigger aria-label="Stocks"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="top100">Top 100 by market cap</SelectItem><SelectItem value="custom">My ticker list</SelectItem></SelectContent></Select></Field>
    </div>
    {s.universe === "custom" && <Field label="Tickers (comma separated)"><Input value={custom} autoCapitalize="characters" onChange={e => setCustom(e.target.value.toUpperCase())} placeholder="AAPL, NVDA, SPY" /></Field>}
    <Collapsible>
      <CollapsibleTrigger asChild><Button variant="ghost" size="sm" className="px-0"><Settings2 className="size-4" />More settings</Button></CollapsibleTrigger>
      <CollapsibleContent className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Near gap (% of price)"><Input type="number" step="0.05" value={s.gapPct} onChange={e => set("gapPct", Number(e.target.value) || 0)} /></Field>
        <Field label="Converging bars"><Input type="number" value={s.converging} onChange={e => set("converging", Number(e.target.value) || 0)} /></Field>
        <Field label="Just crossed within (bars)"><Input type="number" value={s.recent} onChange={e => set("recent", Number(e.target.value) || 0)} /></Field>
        <Field label="Direction"><Select value={s.direction} onValueChange={v => set("direction", v as EmaScanSettings["direction"])}><SelectTrigger aria-label="Direction"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="bullish">Bullish</SelectItem><SelectItem value="bearish">Bearish</SelectItem></SelectContent></Select></Field>
        <Field label="Session"><Select value={s.session} onValueChange={v => set("session", v as EmaScanSettings["session"])}><SelectTrigger aria-label="Session"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="rth">Regular hours only</SelectItem><SelectItem value="extended">Include extended hours</SelectItem></SelectContent></Select></Field>
        <Field label="Bar alignment"><Select value={s.alignment} onValueChange={v => set("alignment", v as EmaScanSettings["alignment"])}><SelectTrigger aria-label="Bar alignment"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="open">Market open 9:30 ET (TradingView-style)</SelectItem><SelectItem value="clock">Clock hour</SelectItem></SelectContent></Select></Field>
        <Toggle label="Include forming bar" checked={s.includeLiveBar} onChange={v => set("includeLiveBar", v)} />
        <Toggle label="Auto-refresh each bar" checked={s.autoRefresh} onChange={v => set("autoRefresh", v)} />
      </CollapsibleContent>
    </Collapsible>
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <p className="min-w-0 text-sm text-destructive">{problem}</p>
      <Button onClick={start} disabled={!!problem || scan.isPending}><Play className="size-4" />{scan.isPending ? "Scanning…" : "Run scan"}</Button>
    </div>

    <div role="tablist" aria-label="Quick filters" className="flex gap-2 overflow-x-auto pb-1">
      {QUICK_FILTERS.map(f => <button key={f} role="tab" aria-selected={quick === f} onClick={() => navigate({ to: "/scanner", search: f === "all" ? {} : { filter: f }, replace: true })}
        className={cn("shrink-0 rounded-full border px-3 py-1 text-xs", quick === f ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground")}>{QUICK_LABEL[f]}</button>)}
    </div>

    {scan.error && <p className="text-sm text-destructive">{scan.error instanceof Error ? scan.error.message : "Scan failed"}</p>}
    {scan.data?.error && <p className="text-sm text-destructive">{scan.data.error}</p>}
    {scan.data && !scan.data.error && <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><div className="min-w-0"><p className="text-sm text-muted-foreground">{rows.length} setups from {scan.data.scanned} stocks · {s.timeframe}</p>
        {scan.data.latestBar && <p className="mt-1 text-xs text-muted-foreground">Latest completed bar: {scan.data.latestBar} ET</p>}</div>
        <Button variant="outline" size="sm" onClick={exportCsv} disabled={!rows.length}><Download className="size-4" />CSV</Button></div>
      {rows.length ? <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[640px] text-sm">
        <thead className="bg-secondary/50 text-left text-xs text-muted-foreground"><tr>{["Ticker", "Price", `${s.fast} EMA`, `${s.slow} EMA`, "Gap %", "Status", "Bars since", "Last bar (ET)", ""].map(h => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.symbol} className="cursor-pointer border-t hover:bg-secondary/30" onClick={() => setOpen(r)}>
          <td className="px-3 py-2"><div className="font-semibold">{r.symbol}</div><div className="max-w-[140px] truncate text-xs text-muted-foreground">{r.name}</div></td>
          <td className="px-3 py-2 tabular-nums">{r.price.toFixed(2)}</td><td className="px-3 py-2 tabular-nums">{r.fast.toFixed(2)}</td><td className="px-3 py-2 tabular-nums">{r.slow.toFixed(2)}</td>
          <td className="px-3 py-2 tabular-nums">{r.gapPct.toFixed(2)}%</td>
          <td className={cn("px-3 py-2 font-medium", isBullish(r.status) ? "text-primary" : "text-destructive")}>{STATUS_LABEL[r.status]}</td>
          <td className="px-3 py-2 tabular-nums">{r.barsSinceCross ?? "—"}</td><td className="px-3 py-2 text-xs text-muted-foreground">{r.lastBar}</td>
          <td className="px-3 py-2" onClick={e => e.stopPropagation()}><Button asChild size="sm" variant="secondary"><Link to="/trade" search={{ symbol: r.symbol, option: isBullish(r.status) ? "CALL" : "PUT" }}>Trade</Link></Button></td>
        </tr>)}</tbody></table></div>
        : <p className="rounded-lg border p-4 text-sm text-muted-foreground">No stocks match these settings right now.</p>}
    </>}

    <Sheet open={!!open} onOpenChange={o => !o && setOpen(null)}>
      <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto">
        {open && <><SheetHeader><SheetTitle>{open.symbol} · {STATUS_LABEL[open.status]}</SheetTitle><SheetDescription>{open.name} · {s.timeframe} closes with {s.fast} and {s.slow} EMA</SheetDescription></SheetHeader>
          <ScanChart row={open} fast={s.fast} slow={s.slow} />
          <Button asChild className="mt-4 w-full"><Link to="/trade" search={{ symbol: open.symbol, option: isBullish(open.status) ? "CALL" : "PUT" }}>Trade {open.symbol}</Link></Button></>}
      </SheetContent>
    </Sheet>
  </section>;
}

function ScanChart({ row, fast, slow }: { row: Row; fast: number; slow: number }) {
  // Chart EMAs are recomputed from the returned closes, so the opening bars are less settled than the scan values.
  const closes = row.chart.map(p => p.c), f = ema(closes, fast), sl = ema(closes, slow);
  const data = row.chart.map((p, i) => ({ t: new Date(p.t).toLocaleString("en-US", { timeZone: "America/New_York", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }), close: p.c, fast: f[i], slow: sl[i] })).slice(slow);
  return <div className="mt-4 h-64 w-full"><ResponsiveContainer><LineChart data={data}>
    <XAxis dataKey="t" hide /><YAxis domain={["auto", "auto"]} width={48} tick={{ fontSize: 11 }} />
    <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)" }} />
    <Line dataKey="close" name="Close" dot={false} stroke="var(--muted-foreground)" strokeWidth={1} />
    <Line dataKey="fast" name={`${fast} EMA`} dot={false} stroke="var(--primary)" strokeWidth={2} />
    <Line dataKey="slow" name={`${slow} EMA`} dot={false} stroke="var(--accent-foreground)" strokeWidth={2} />
  </LineChart></ResponsiveContainer></div>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0 space-y-1"><Label className="text-xs text-muted-foreground">{label}</Label>{children}</div>;
}
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex items-center gap-2 text-sm"><Switch checked={checked} onCheckedChange={onChange} />{label}</label>;
}
function parsedCustom(text: string) { return [...new Set(text.split(/[\s,]+/).map(t => t.trim().toUpperCase()).filter(t => /^[A-Z][A-Z.]{0,9}$/.test(t)))].slice(0, 100); }
