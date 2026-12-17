import { Suspense, lazy, useState, type FormEvent } from "react";
import { BACKTEST_MAX_COST_PCT, BACKTEST_RULE_TEXT, type BacktestCosts, type BacktestMetrics, type BacktestPeriodKey } from "@/lib/terminal-backtest";
import type { TerminalData } from "@/lib/terminal-data";
import { cn } from "@/lib/utils";

// The charting library needs a browser canvas, so it loads only once a curve is shown.
const BacktestChart = lazy(() => import("./BacktestChart"));

type BacktestData = Extract<TerminalData, { kind: "bt" }>;
const FRAME = "h-80 sm:h-96 lg:h-[26rem]";
export const BACKTEST_DISCLAIMER = "Hypothetical results on historical data, including assumed costs. Not a prediction or investment advice.";

const percent = (value: number | null, signed = false) => value === null ? "—" : `${signed && value > 0 ? "+" : ""}${(value * 100).toFixed(1)}%`;
const tone = (value: number | null) => value === null || value === 0 ? "" : value > 0 ? "text-gain" : "text-loss";
const ROWS: { label: string; value: (m: BacktestMetrics) => string; tone?: (m: BacktestMetrics) => string }[] = [
  { label: "TOTAL RETURN", value: m => percent(m.totalReturn, true), tone: m => tone(m.totalReturn) },
  { label: "CAGR", value: m => percent(m.cagr, true), tone: m => tone(m.cagr) },
  { label: "MAX DRAWDOWN", value: m => percent(m.maxDrawdown === 0 ? 0 : -m.maxDrawdown) },
  { label: "VOLATILITY (ANN.)", value: m => percent(m.volatility) },
  { label: "SHARPE", value: m => m.sharpe === null ? "—" : m.sharpe.toFixed(2) },
  { label: "TRADES", value: m => String(m.trades) },
  { label: "WIN RATE", value: m => percent(m.winRate) },
  { label: "AVG TRADE", value: m => percent(m.avgTrade, true), tone: m => tone(m.avgTrade) },
  { label: "TIME IN MARKET", value: m => percent(m.timeInMarket) },
];
const PERIODS: { key: BacktestPeriodKey; label: string }[] = [
  { key: "inSample", label: "IN-SAMPLE" }, { key: "outOfSample", label: "OUT-OF-SAMPLE" }, { key: "full", label: "FULL PERIOD" },
];

function Costs({ data, onCosts }: { data: BacktestData; onCosts: (costs: BacktestCosts) => void }) {
  const [fee, setFee] = useState(String(data.feePct));
  const [slippage, setSlippage] = useState(String(data.slippagePct));
  const parse = (value: string) => { const n = Number(value); return value.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= BACKTEST_MAX_COST_PCT ? n : null; };
  const next = { feePct: parse(fee), slippagePct: parse(slippage) };
  const valid = next.feePct !== null && next.slippagePct !== null;
  const submit = (event: FormEvent) => { event.preventDefault(); if (valid) onCosts({ feePct: next.feePct!, slippagePct: next.slippagePct! }); };
  const field = "mt-1 block min-h-11 w-24 border border-input bg-background px-2 text-base text-foreground focus-visible:outline-2 focus-visible:outline-ring";
  return <form onSubmit={submit} aria-label="Backtest costs" className="flex min-w-0 flex-wrap items-end gap-3 border-b px-3 py-2 text-[10px]">
    <label className="text-muted-foreground">FEE % PER SIDE<input inputMode="decimal" value={fee} onChange={event => setFee(event.target.value)} aria-invalid={next.feePct === null} className={field} /></label>
    <label className="text-muted-foreground">SLIPPAGE % PER SIDE<input inputMode="decimal" value={slippage} onChange={event => setSlippage(event.target.value)} aria-invalid={next.slippagePct === null} className={field} /></label>
    <button type="submit" disabled={!valid} className="min-h-11 border border-input px-3 text-[11px] text-primary transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:text-muted-foreground">RE-RUN</button>
    <p className={cn("basis-full leading-relaxed", valid ? "text-muted-foreground" : "text-loss")}>{valid ? `Charged on every entry and exit: ${(data.feePct + data.slippagePct).toFixed(2)}% per side in this run.` : `Enter costs from 0 to ${BACKTEST_MAX_COST_PCT} percent.`}</p>
  </form>;
}

export function BacktestTable({ data, onCosts }: { data: BacktestData; onCosts: (costs: BacktestCosts) => void }) {
  const result = data.result;
  if (!result) return null;
  const full = result.periods.full;
  return <div>
    <div className="border-b px-3 py-3">
      <p className="text-sm text-primary">{data.symbol} · {data.rule}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-foreground">{BACKTEST_RULE_TEXT[data.rule]}. Long-only, fully invested or in cash; signals use the close and fill at the next day's open.</p>
      <p className="num mt-1 text-[10px] text-muted-foreground">{full.from} → {full.to} · {full.bars.toLocaleString("en-US")} DAILY BARS</p>
    </div>
    <Costs data={data} onCosts={onCosts} />
    {result.warnings.length > 0 && <ul aria-label="Backtest warnings" className="border-b">
      {result.warnings.map(warning => <li key={warning} className="border-l-2 border-foreground px-3 py-2 text-[11px] leading-relaxed text-foreground">⚠ {warning}</li>)}
    </ul>}
    <div className="grid min-w-0 lg:grid-cols-3">
      {PERIODS.map(({ key, label }) => {
        const period = result.periods[key], focus = key === "outOfSample";
        return <table key={key} className={cn("w-full min-w-0 border-b text-[11px] lg:border-r", focus && "bg-accent outline outline-1 -outline-offset-1 outline-primary")}>
          <caption className={cn("border-b px-3 py-2 text-left text-[10px] tracking-wider", focus ? "font-semibold text-primary" : "text-muted-foreground")}>
            {label}{focus && " — THE RESULT THAT MATTERS"}<span className="num block font-normal text-muted-foreground">{period.from} → {period.to} · {period.bars.toLocaleString("en-US")} BARS</span>
          </caption>
          <thead><tr className="text-[10px] text-muted-foreground"><th scope="col" className="px-3 py-1.5 text-left font-normal">METRIC</th><th scope="col" className="px-3 py-1.5 text-right font-normal">STRATEGY</th><th scope="col" className="px-3 py-1.5 text-right font-normal" style={{ color: "var(--terminal-slow-average)" }}>BUY &amp; HOLD</th></tr></thead>
          <tbody>{ROWS.map(row => <tr key={row.label} className="border-t border-border">
            <th scope="row" className="px-3 py-1.5 text-left font-normal text-muted-foreground">{row.label}</th>
            <td className={cn("num px-3 py-1.5 text-right", row.tone?.(period.strategy))}>{row.value(period.strategy)}</td>
            <td className={cn("num px-3 py-1.5 text-right", row.tone?.(period.buyHold))}>{row.value(period.buyHold)}</td>
          </tr>)}</tbody>
        </table>;
      })}
    </div>
    <p className="px-3 py-2 text-[10px] leading-relaxed text-muted-foreground lg:hidden">Equity curve and fills: open the CHART tab.</p>
    <p className="px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
      {data.feed === "crypto" ? "Alpaca crypto daily bars (UTC days)." : data.feed === "sip" ? "Daily bars from the consolidated tape, adjusted for splits and dividends." : "IEX daily bars, adjusted for splits and dividends."} Each period starts in cash and is run on its own. Buy &amp; hold buys once at the period's first close with the same entry cost. A position still open at the end is valued at the last close. CAGR is shown only for periods of a year or more.
      {result.partial ? ` Available history is shorter than ${data.years} year${data.years === 1 ? "" : "s"}, so this ran on what exists.` : ""}{data.truncated ? " Part of this history could not be loaded." : ""}
    </p>
    <p className="border-t px-3 py-2 text-[10px] leading-relaxed text-foreground">{BACKTEST_DISCLAIMER}</p>
  </div>;
}

export function BacktestCurve({ data, failed }: { data: TerminalData | undefined; failed: boolean }) {
  const bt = data && data.kind === "bt" ? data : null;
  const result = bt && !bt.error ? bt.result : null;
  return <div className="flex min-w-0 flex-1 flex-col">
    <p className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 border-b px-3 py-2 text-[10px]">
      <span className="text-foreground">━ STRATEGY</span>
      <span style={{ color: "var(--terminal-slow-average)" }}>━ BUY &amp; HOLD</span>
      <span className="text-muted-foreground">GROWTH OF 100 · LOWER PANE: PRICE WITH ▲ BUY / ▼ SELL FILLS</span>
    </p>
    {failed || bt?.error ? <div className={cn("flex flex-col items-center justify-center gap-3 px-4 text-center", FRAME)}>
      <p className="text-xs tracking-[0.15em] text-loss">UNAVAILABLE</p>
      <p className="max-w-prose break-words text-[10px] leading-relaxed text-muted-foreground">{bt?.error ?? "The request could not be completed. Check your connection and run the command again."}</p>
    </div> : !bt || !result ? <div role="progressbar" aria-label="Loading backtest" className={cn("flex items-center justify-center text-xs tracking-[0.15em] motion-safe:animate-pulse", FRAME)}>LOADING…</div>
      : <Suspense fallback={<div className={FRAME} />}><BacktestChart symbol={bt.symbol} points={result.points} trades={result.trades} splitTime={result.splitTime} /></Suspense>}
    <p className="border-t px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">The dashed line marks where out-of-sample begins. {BACKTEST_DISCLAIMER}</p>
  </div>;
}
