import { Suspense, lazy, useMemo, useState, type ReactNode } from "react";
import { TERMINAL_TIMEFRAMES, type TerminalCommand, type TerminalRange, type TerminalTimeframe } from "@/lib/terminal-commands";
import { chartRanges, isCryptoPair, type TerminalData } from "@/lib/terminal-data";
import { cn } from "@/lib/utils";

// The charting library needs a browser canvas, so it loads only once a chart is shown.
const PriceChart = lazy(() => import("./PriceChart"));

type ChartCommand = Extract<TerminalCommand, { kind: "gp" }>;
type ChartData = Extract<TerminalData, { kind: "gp" }>;
type Props = { command: ChartCommand; data: TerminalData | undefined; failed: boolean; onCommand: (command: string) => void; tradeLink?: (symbol: string) => ReactNode };

const price = (value: number | null | undefined) => value == null ? "—" : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: value < 1 ? 4 : 2 });
const FRAME = "h-80 sm:h-96 lg:h-[26rem]";

function Chips<T extends string>({ label, options, active, onPick }: { label: string; options: readonly T[]; active: T; onPick: (option: T) => void }) {
  return <div role="group" aria-label={label} className="flex min-w-0 flex-wrap">
    {options.map(option => <button key={option} type="button" aria-pressed={option === active} onClick={() => onPick(option)} className={cn("min-h-11 min-w-11 border-r border-border px-2 text-[11px] transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring", option === active ? "bg-accent text-primary" : "text-muted-foreground")}>{option}</button>)}
  </div>;
}

function Skeleton() {
  return <div role="progressbar" aria-label="Loading chart" className={cn("flex items-end gap-1 px-3 pb-6 pt-10 motion-safe:animate-pulse", FRAME)}>
    {[40, 55, 48, 62, 70, 58, 66, 80, 72, 85, 78, 90, 60, 74, 68, 82].map((height, i) => <span key={i} aria-hidden="true" className="flex-1 bg-muted" style={{ height: `${height}%` }} />)}
    <span className="sr-only">LOADING…</span>
  </div>;
}

export function ChartPanel({ command, data, failed, onCommand, tradeLink }: Props) {
  const { symbol, args: { timeframe, range } } = command;
  const [hovered, setHovered] = useState<string | null>(null);
  const chart: ChartData | null = data && data.kind === "gp" && !data.error ? data : null;
  const byTime = useMemo(() => new Map((chart?.bars ?? []).map(bar => [String(bar.time), bar])), [chart]);
  const ranges = chartRanges(timeframe);
  const last = chart?.bars[chart.bars.length - 1], prior = chart?.bars[chart.bars.length - 2];
  const change = last && prior ? last.close - prior.close : null;
  const percent = change !== null && prior ? (change / prior.close) * 100 : null;
  const legend = (hovered ? byTime.get(hovered) : undefined) ?? last;

  const pickTimeframe = (next: TerminalTimeframe) => {
    const allowed = chartRanges(next);
    // Keep the range when the new timeframe supports it; otherwise use its longest one.
    onCommand(`${symbol} GP ${next} ${allowed.includes(range) ? range : allowed[allowed.length - 1]}`);
  };

  return <div className="flex min-w-0 flex-1 flex-col">
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 border-b px-3 py-2">
      <span className="text-sm text-primary">{symbol}</span>
      <span className="text-[10px] text-muted-foreground">{timeframe} · {range}</span>
      <span className="num text-base text-foreground">{price(last?.close)}</span>
      {change !== null && percent !== null && <span className={cn("num text-[11px]", change > 0 ? "text-gain" : change < 0 ? "text-loss" : "text-muted-foreground")} title="Change from the prior bar's close">{change >= 0 ? "+" : "-"}{price(Math.abs(change))} ({percent >= 0 ? "+" : ""}{percent.toFixed(2)}%)</span>}
      {!isCryptoPair(symbol) && tradeLink && <span className="ml-auto">{tradeLink(symbol)}</span>}
    </div>
    <p aria-label="Moving averages" className="num flex min-w-0 flex-wrap gap-x-4 gap-y-1 border-b px-3 py-1.5 text-[10px]">
      <span>SMA50 {price(legend?.sma50)}</span>
      <span style={{ color: "var(--terminal-slow-average)" }}>SMA200 {price(legend?.sma200)}</span>
    </p>
    <div className="flex min-w-0 flex-wrap justify-between gap-x-4 border-b">
      <Chips label="Timeframe" options={TERMINAL_TIMEFRAMES} active={timeframe} onPick={pickTimeframe} />
      <Chips<TerminalRange> label="Range" options={ranges} active={range} onPick={next => onCommand(`${symbol} GP ${timeframe} ${next}`)} />
    </div>
    {failed || data?.error ? <div className={cn("flex flex-col items-center justify-center gap-3 px-4 text-center", FRAME)}>
      <p className="text-xs tracking-[0.15em] text-loss">UNAVAILABLE</p>
      <p className="max-w-prose break-words text-[10px] leading-relaxed text-muted-foreground">{data?.error ?? "The request could not be completed. Check your connection and run the command again."}</p>
    </div> : !chart ? <Skeleton /> : <Suspense fallback={<Skeleton />}>
      <PriceChart symbol={symbol} bars={chart.bars} crosses={chart.crosses} onHover={setHovered} />
    </Suspense>}
    <p className="border-t px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
      {isCryptoPair(symbol) ? "Alpaca crypto bars; days run on UTC." : chart?.feed === "sip" ? "Consolidated tape, split-adjusted, 15 minutes behind." : "IEX feed, split-adjusted: one exchange, so volume is lower than the full consolidated tape. Times in ET."} Change is from the prior bar's close. GC / DC mark SMA50 crossing above / below SMA200.{chart?.truncated ? " Part of this history could not be loaded." : ""}{chart?.partial ? ` Available history is shorter than ${range}.` : ""}
    </p>
  </div>;
}
