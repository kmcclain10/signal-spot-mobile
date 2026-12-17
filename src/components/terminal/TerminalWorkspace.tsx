import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { SquareTerminal } from "lucide-react";
import { marketStatus } from "@/lib/market-hours";
import {
  parseTerminalCommand,
  terminalPanelForCommand,
  type TerminalCommand,
  type TerminalPanel,
} from "@/lib/terminal-commands";
import { BACKTEST_DEFAULT_COSTS, type BacktestCosts } from "@/lib/terminal-backtest";
import { cn } from "@/lib/utils";
import { TerminalPanel as PanelView, type TerminalLoader, type TerminalRun } from "./TerminalPanel";

const PANELS = [
  { id: "markets", label: "MARKETS", short: "MKT", area: "lg:col-span-3" },
  { id: "chart", label: "CHART", short: "CHART", area: "lg:col-span-6" },
  { id: "news", label: "NEWS", short: "NEWS", area: "lg:col-span-3" },
  { id: "output", label: "OUTPUT / BACKTEST", short: "OUT", area: "lg:col-span-12" },
] as const;
const KEYS = ["HELP", "WEI", "GP", "N", "ECO", "BT"] as const;
const HISTORY_KEY = "signalspot:terminal:commands";

function activePanel(command: TerminalCommand | null): TerminalPanel | null {
  if (!command) return null;
  return command.kind === "error" ? "output" : terminalPanelForCommand(command);
}

export function TerminalWorkspace({ panel = "chart", onPanelChange, loadData, tradeLink }: { panel?: TerminalPanel; onPanelChange: (panel: TerminalPanel) => void; loadData: TerminalLoader; tradeLink?: (symbol: string) => ReactNode }) {
  const [command, setCommand] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [cursor, setCursor] = useState(0);
  const [submitted, setSubmitted] = useState("");
  const [parsed, setParsed] = useState<TerminalCommand | null>(null);
  const [runs, setRuns] = useState<Partial<Record<TerminalPanel, TerminalRun>>>({});
  const [activeSymbol, setActiveSymbol] = useState("SPY");
  const [clock, setClock] = useState<{ time: string; status: ReturnType<typeof marketStatus> } | null>(null);
  const [costs, setCosts] = useState<BacktestCosts>(BACKTEST_DEFAULT_COSTS);
  const runCount = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
      if (Array.isArray(saved)) {
        const commands = saved.filter((item): item is string => typeof item === "string").slice(-20);
        setHistory(commands);
        setCursor(commands.length);
      }
    } catch { /* Storage is optional, including in private browsing. */ }
    const update = () => {
      const now = new Date();
      setClock({ time: new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(now), status: marketStatus(now) });
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, []);

  function execute(raw: string) {
    const next = raw.trim();
    if (!next) return;
    const result = parseTerminalCommand(next);
    const commands = [...history, next].slice(-20);
    setHistory(commands);
    setCursor(commands.length);
    setSubmitted(next);
    setParsed(result);
    setCommand("");
    if (result.kind !== "error" && "symbol" in result && result.symbol) setActiveSymbol(result.symbol);
    const target = result.kind === "error" ? "output" : terminalPanelForCommand(result);
    // Each panel keeps its own last command, so a quote in Output leaves Markets and News in place.
    // A backtest also fills Chart with its equity curve; the shared run number makes both panels use one request.
    const entry = { command: result, run: ++runCount.current };
    setRuns(current => ({ ...current, [target]: entry, ...(result.kind === "bt" ? { chart: entry } : {}) }));
    onPanelChange(target);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(commands)); } catch { /* No storage needed to use the page. */ }
  }

  function runFunctionKey(key: (typeof KEYS)[number]) {
    if (key === "GP") execute(`${activeSymbol} GP`);
    else if (key === "BT") execute(`${activeSymbol} BT SMA50_200 10`);
    else execute(key);
    input.current?.focus();
  }

  function recall(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const next = Math.max(0, Math.min(history.length, cursor + (event.key === "ArrowUp" ? -1 : 1)));
    setCursor(next);
    setCommand(history[next] ?? "");
  }

  const commandPanel = activePanel(parsed);

  return <section className="terminal-theme min-w-0" aria-label="Terminal workspace">
    <div className="mb-5 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><SquareTerminal className="size-5 shrink-0 text-primary" />SIGNAL SPOT TERMINAL</h1>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Command-driven research workspace / read-only</p>
      </div>
      <span className="shrink-0 border border-input px-2 py-1 text-[10px] text-primary">READ-ONLY</span>
    </div>

    <div className="sticky top-[6.5rem] z-10 border border-input bg-background lg:top-16">
      <form className="grid min-w-0 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_auto]" onSubmit={event => { event.preventDefault(); execute(command); }}>
        <div className="flex min-w-0 items-center gap-2 px-3 py-3">
          <span aria-hidden="true" className="text-primary">&gt;</span>
          <input ref={input} autoFocus aria-label="Terminal command" autoComplete="off" spellCheck={false} value={command} onChange={event => { setCommand(event.target.value); setCursor(history.length); }} onKeyDown={recall} placeholder="TYPE A COMMAND — e.g. NVDA GP, WEI, HELP" className="w-full min-w-0 bg-background text-base text-foreground outline-hidden placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" />
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-3 py-2 text-[10px] lg:justify-end lg:border-l lg:border-t-0">
          <span className="num whitespace-nowrap">{clock?.time ?? "--:--:--"} ET</span>
          <span className={cn("whitespace-nowrap", clock?.status.phase === "open" ? "text-gain" : "text-muted-foreground")}>{clock?.status.label.toUpperCase() ?? "MARKET CLOCK"}</span>
        </div>
      </form>
      <div aria-label="Function keys" className="grid grid-cols-3 border-t sm:grid-cols-6">
        {KEYS.map((key, i) => <button key={key} type="button" onClick={() => runFunctionKey(key)} className="min-h-11 border-r px-2 text-xs transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"><span className="text-muted-foreground">F{i + 1}</span> {key}</button>)}
      </div>
      <div role="tablist" aria-label="Terminal panels" className="grid grid-cols-4 border-t lg:hidden">
        {PANELS.map(item => <button key={item.id} id={`terminal-tab-${item.id}`} role="tab" type="button" aria-selected={panel === item.id} aria-controls={`terminal-panel-${item.id}`} onClick={() => onPanelChange(item.id)} className={cn("min-h-11 border-b-2 text-xs focus-visible:outline-2 focus-visible:outline-ring", panel === item.id ? "border-primary bg-accent text-primary" : "border-transparent text-muted-foreground")}>{item.short}</button>)}
      </div>
    </div>

    <p role="status" aria-live="polite" className={cn("py-3 text-[10px] leading-relaxed", parsed?.kind === "error" ? "text-loss" : "text-muted-foreground")}>
      {parsed?.kind === "error" ? parsed.message : parsed ? `COMMAND ACCEPTED: ${submitted.toUpperCase()} — ${commandPanel?.toUpperCase()} PANEL.` : "ENTER HELP FOR EVERY COMMAND · GP, Q, DES, N, WEI, MOST, CRYPTO, FIL AND BT USE READ-ONLY DATA."}
    </p>
    <div className="grid min-w-0 gap-3 lg:grid-cols-12">
      {PANELS.map(item => <PanelView key={item.id} id={item.id} label={item.label} area={item.area} visible={panel === item.id} activeSymbol={activeSymbol} entry={runs[item.id]} loadData={loadData} onCommand={execute} tradeLink={tradeLink} costs={costs} onCosts={setCosts} />)}
    </div>
    <p className="mt-4 border-t py-3 text-[10px] leading-relaxed text-muted-foreground">DATA: ALPACA · FRED · SEC EDGAR — READ-ONLY, NO ORDERS ARE PLACED FROM THIS PAGE</p>
    <p className="text-[10px] text-muted-foreground">Charts, quotes, listings, news, movers and crypto come from Alpaca market data. FIL loads official SEC EDGAR filings. BT runs hypothetical backtests on daily bars; they are never saved or shown in Performance or Signals. FRED economic data is not connected.</p>
  </section>;
}
