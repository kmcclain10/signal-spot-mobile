import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { SquareTerminal } from "lucide-react";
import { marketStatus } from "@/lib/market-hours";
import {
  parseTerminalCommand,
  TERMINAL_HELP,
  terminalPanelForCommand,
  type TerminalCommand,
  type TerminalPanel,
} from "@/lib/terminal-commands";
import { cn } from "@/lib/utils";

const PANELS = [
  { id: "markets", label: "MARKETS", short: "MKT", area: "lg:col-span-3" },
  { id: "chart", label: "CHART", short: "CHART", area: "lg:col-span-6" },
  { id: "news", label: "NEWS", short: "NEWS", area: "lg:col-span-3" },
  { id: "output", label: "OUTPUT / BACKTEST", short: "OUT", area: "lg:col-span-12" },
] as const;
const KEYS = ["HELP", "WEI", "GP", "N", "ECO", "BT"] as const;
const HISTORY_KEY = "signalspot:terminal:commands";
const DATA_STAGE: Partial<Record<TerminalCommand["kind"], number>> = {
  q: 3, des: 3, n: 3, wei: 3, most: 3, crypto: 3, gp: 4, eco: 5, fil: 5, bt: 6,
};

function activePanel(command: TerminalCommand | null): TerminalPanel | null {
  if (!command) return null;
  return command.kind === "error" ? "output" : terminalPanelForCommand(command);
}

export function TerminalWorkspace({ panel = "chart", onPanelChange }: { panel?: TerminalPanel; onPanelChange: (panel: TerminalPanel) => void }) {
  const [command, setCommand] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [cursor, setCursor] = useState(0);
  const [submitted, setSubmitted] = useState("");
  const [parsed, setParsed] = useState<TerminalCommand | null>(null);
  const [activeSymbol, setActiveSymbol] = useState("SPY");
  const [clock, setClock] = useState<{ time: string; status: ReturnType<typeof marketStatus> } | null>(null);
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
    onPanelChange(result.kind === "error" ? "output" : terminalPanelForCommand(result));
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
      {parsed?.kind === "error" ? parsed.message : parsed ? `COMMAND ACCEPTED: ${submitted.toUpperCase()} — ${commandPanel?.toUpperCase()} PANEL.` : "STAGE 2 PARSER READY · ENTER HELP FOR EVERY COMMAND · NO MARKET DATA IS CONNECTED YET."}
    </p>
    <div className="grid min-w-0 gap-3 lg:grid-cols-12">
      {PANELS.map(item => {
        const isCommandTarget = commandPanel === item.id;
        return <section key={item.id} id={`terminal-panel-${item.id}`} aria-label={item.label} className={cn("min-w-0 flex-col border border-border bg-background", item.area, panel === item.id ? "flex" : "hidden lg:flex")}>
          <header className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b bg-card px-3 py-2 text-[10px]">
            <h2 className="font-semibold tracking-wider">{item.label}</h2>
            <span className="text-muted-foreground">{activeSymbol} · AS OF —</span>
          </header>
          {isCommandTarget && parsed?.kind === "help" ? <div className="max-h-[32rem] flex-1 overflow-auto px-3 py-3">
            <h3 className="mb-3 text-xs text-primary">TERMINAL COMMANDS</h3>
            <ul className="space-y-3">
              {TERMINAL_HELP.map(help => <li key={help.kind} className="border-b border-border pb-3 last:border-0">
                <p className="break-words text-[11px] text-foreground">{help.syntax}</p>
                <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{help.description}</p>
                <p className="mt-1 text-[10px] text-primary">EXAMPLE: {help.example}</p>
              </li>)}
            </ul>
          </div> : <div className={cn("flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center", item.id === "output" ? "min-h-64 lg:min-h-56" : "min-h-96 lg:min-h-[30rem]")}>
            <span aria-hidden="true" className="text-2xl text-muted-foreground">&gt;_</span>
            {isCommandTarget && parsed ? <>
              <p className={cn("text-xs tracking-[0.15em]", parsed.kind === "error" && "text-loss")}>{parsed.kind === "error" ? "COMMAND ERROR" : "LOADING…"}</p>
              <p className="max-w-prose break-words text-[10px] leading-relaxed text-muted-foreground">{parsed.kind === "error" ? parsed.message : `Data connection arrives in Stage ${DATA_STAGE[parsed.kind] ?? 3}. No request has been sent.`}</p>
            </> : <>
              <p className="text-xs tracking-[0.15em]">AWAITING COMMAND</p>
              <p className="text-[10px] text-muted-foreground">No data loaded</p>
            </>}
          </div>}
        </section>;
      })}
    </div>
    <p className="mt-4 border-t py-3 text-[10px] leading-relaxed text-muted-foreground">DATA: ALPACA · FRED · SEC EDGAR — READ-ONLY, NO ORDERS ARE PLACED FROM THIS PAGE</p>
    <p className="text-[10px] text-muted-foreground">Commands are parsed locally. Planned data sources are not connected in Stage 2.</p>
  </section>;
}
