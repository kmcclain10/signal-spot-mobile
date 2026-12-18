import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { TERMINAL_HELP, type TerminalCommand } from "@/lib/terminal-commands";
import { terminalDataRequest, type TerminalData, type TerminalDataRequest, type TerminalQuote, type TerminalRow } from "@/lib/terminal-data";
import type { BacktestCosts } from "@/lib/terminal-backtest";
import { cn } from "@/lib/utils";
import { BacktestCurve, BacktestTable } from "./BacktestPanel";
import { ChartPanel } from "./ChartPanel";

export type TerminalRun = { command: TerminalCommand; run: number };
export type TerminalLoader = (request: TerminalDataRequest) => Promise<TerminalData>;
type Props = { id: string; label: string; area: string; visible: boolean; activeSymbol: string; entry: TerminalRun | undefined; loadData: TerminalLoader; onCommand: (command: string) => void; tradeLink?: (symbol: string) => ReactNode; costs: BacktestCosts; onCosts: (costs: BacktestCosts) => void };

const etTime = (iso: string | null, withDate = false) => {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", second: withDate ? undefined : "2-digit", hour12: false, ...(withDate ? { month: "short", day: "numeric" } : {}) }).format(date);
};
const price = (value: number | null) => value === null ? "—" : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: value < 1 ? 4 : 2 });
const whole = (value: number | null) => value === null ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: 0 });
const signedPrice = (value: number | null) => value === null ? "—" : `${value >= 0 ? "+" : "-"}${price(Math.abs(value))}`;
const signedPercent = (value: number | null) => value === null ? "—" : `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
const tone = (value: number | null) => value === null || value === 0 ? "text-muted-foreground" : value > 0 ? "text-gain" : "text-loss";

function Message({ title, detail, error = false, tall }: { title: string; detail: string; error?: boolean; tall: boolean }) {
  return <div className={cn("flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center", tall ? "min-h-96 lg:min-h-[30rem]" : "min-h-64 lg:min-h-56")}>
    <span aria-hidden="true" className="text-2xl text-muted-foreground">&gt;_</span>
    <p className={cn("text-xs tracking-[0.15em]", error && "text-loss")}>{title}</p>
    <p className="max-w-prose break-words text-[10px] leading-relaxed text-muted-foreground">{detail}</p>
  </div>;
}

function Rows({ title, rows, onCommand }: { title: string | null; rows: TerminalRow[]; onCommand: (command: string) => void }) {
  if (!rows.length) return null;
  return <div>
    {title && <h3 className="border-b bg-card px-3 py-1.5 text-[10px] tracking-wider text-primary">{title}</h3>}
    <ul>
      {rows.map(row => <li key={row.symbol} className="border-b border-border last:border-0">
        <button type="button" onClick={() => onCommand(`${row.symbol} Q`)} aria-label={`Quote ${row.symbol}`} className="grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-3 py-1.5 text-left text-[11px] transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
          <span className="min-w-0"><span className="block truncate text-foreground">{row.symbol}</span>{row.label && <span className="block truncate text-[10px] text-muted-foreground">{row.label}</span>}</span>
          <span className="num text-right">{price(row.price)}</span>
          <span className={cn("num w-16 text-right", tone(row.percent))}>{signedPercent(row.percent)}</span>
        </button>
      </li>)}
    </ul>
  </div>;
}

function Stat({ label, value, className }: { label: string; value: string; className?: string }) {
  return <div className="min-w-0 border-b border-r border-border px-3 py-2"><dt className="text-[10px] text-muted-foreground">{label}</dt><dd className={cn("num mt-1 truncate text-xs", className)}>{value}</dd></div>;
}

function Quote({ quote }: { quote: TerminalQuote }) {
  const crypto = quote.symbol.includes("/");
  return <div>
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b px-3 py-3">
      <span className="text-sm text-primary">{quote.symbol}</span>
      <span className="num text-2xl text-foreground">{price(quote.price)}</span>
      <span className={cn("num text-xs", tone(quote.change))}>{signedPrice(quote.change)} ({signedPercent(quote.percent)})</span>
    </div>
    <dl className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6">
      <Stat label="BID" value={quote.bid === null ? "—" : `${price(quote.bid)}${!crypto && quote.bidSize !== null ? ` × ${whole(quote.bidSize)}` : ""}`} />
      <Stat label="ASK" value={quote.ask === null ? "—" : `${price(quote.ask)}${!crypto && quote.askSize !== null ? ` × ${whole(quote.askSize)}` : ""}`} />
      <Stat label="SPREAD" value={price(quote.spread)} />
      <Stat label="OPEN" value={price(quote.open)} />
      <Stat label="HIGH" value={price(quote.high)} />
      <Stat label="LOW" value={price(quote.low)} />
      <Stat label="PREV CLOSE" value={price(quote.previous)} />
      <Stat label={crypto ? "VOLUME (ALPACA)" : "VOLUME (IEX)"} value={crypto ? price(quote.volume) : whole(quote.volume)} />
      <Stat label="LAST TRADE" value={`${etTime(quote.at, true)} ET`} />
    </dl>
    <p className="px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">{crypto ? "Alpaca crypto feed; change is measured against the prior UTC day's close." : "IEX feed: one exchange, so prices and volume can differ from the full consolidated tape. Change is measured against the prior close."}</p>
  </div>;
}

function DataView({ data, onCommand, onCosts }: { data: TerminalData; onCommand: (command: string) => void; onCosts: (costs: BacktestCosts) => void }) {
  switch (data.kind) {
    case "q": return data.quote ? <Quote quote={data.quote} /> : null;
    case "des": {
      const asset = data.asset;
      if (!asset) return null;
      const yes = (flag: boolean) => flag ? "YES" : "NO";
      return <div>
        <div className="border-b px-3 py-3"><p className="text-sm text-primary">{asset.symbol}</p><p className="mt-1 break-words text-sm text-foreground">{asset.name}</p></div>
        <dl className="grid grid-cols-2 sm:grid-cols-4">
          <Stat label="EXCHANGE" value={asset.exchange || "—"} />
          <Stat label="ASSET CLASS" value={asset.assetClass.replace(/_/g, " ").toUpperCase() || "—"} />
          <Stat label="STATUS" value={asset.status.toUpperCase() || "—"} />
          <Stat label="TRADABLE AT ALPACA" value={yes(asset.tradable)} />
          <Stat label="OPTIONS LISTED" value={yes(asset.optionable)} />
          <Stat label="MARGINABLE" value={yes(asset.marginable)} />
          <Stat label="SHORTABLE" value={yes(asset.shortable)} />
          <Stat label="FRACTIONAL" value={yes(asset.fractionable)} />
        </dl>
        <p className="px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">Listing details from Alpaca. Sector and a business summary are not part of this source.</p>
      </div>;
    }
    case "fil": return <div>
      {data.cik && <p className="border-b px-3 py-2 text-[10px] text-muted-foreground">{data.symbol} · SEC CIK {data.cik} · LATEST {data.items.length} FILINGS</p>}
      {data.message ? <p className="px-3 py-6 text-center text-[10px] text-muted-foreground">{data.message}</p> : data.items.length ? <ul>
        {data.items.map(item => {
          const periodic = ["10-K", "10-Q", "8-K"].some(prefix => item.form.startsWith(prefix));
          const insider = /^4(?:\/A)?$/.test(item.form);
          return <li key={item.accession} className="border-b border-border px-3 py-2.5 last:border-0">
            <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[10px]">
              <time className="num text-muted-foreground">{item.date}</time>
              <span className={cn("font-semibold", !periodic && !insider && "text-muted-foreground")} style={insider ? { color: "var(--terminal-slow-average)" } : periodic ? { color: "var(--foreground)" } : undefined}>{item.form}</span>
            </div>
            <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`${item.form} filing dated ${item.date} on SEC EDGAR`} className="mt-1 block break-words text-[11px] leading-snug text-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring">{item.description}</a>
          </li>;
        })}
      </ul> : <p className="px-3 py-6 text-center text-[10px] text-muted-foreground">No recent SEC filings were returned.</p>}
      <p className="border-t px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">Official SEC EDGAR filing-index pages. Dates are the SEC filing dates.</p>
    </div>;
    case "n": return data.items.length ? <ul>
      {data.items.map(item => <li key={item.id} className="border-b border-border px-3 py-2.5 last:border-0">
        <p className="text-[10px] text-muted-foreground"><span className="num">{etTime(item.at, true)} ET</span>{item.source && ` · ${item.source.toUpperCase()}`}</p>
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-1 block break-words text-[11px] leading-snug text-foreground underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring">{item.title}</a>
        {item.symbols.length > 0 && <p className="mt-1 truncate text-[10px] text-primary">{item.symbols.join(" ")}</p>}
      </li>)}
    </ul> : <p className="px-3 py-6 text-center text-[10px] text-muted-foreground">No recent headlines{data.symbol ? ` for ${data.symbol}` : ""}.</p>;
    case "wei": {
      const groups = [...new Set(data.rows.map(row => row.group ?? ""))];
      return <div>{groups.map(group => <Rows key={group} title={group} rows={data.rows.filter(row => (row.group ?? "") === group)} onCommand={onCommand} />)}
        <p className="px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">US-listed ETF proxies on the IEX feed, not the indexes themselves. Tap a row for its quote.</p></div>;
    }
    case "crypto": return <div><Rows title="CRYPTO / USD" rows={data.rows} onCommand={onCommand} />
      <p className="px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">Change vs. the prior UTC day's close. Tap a row for its quote.</p></div>;
    case "gp": return null; // drawn by ChartPanel
    case "bt": return <BacktestTable data={data} onCosts={onCosts} />;
    case "most": return <div>
      <Rows title="TOP GAINERS" rows={data.gainers} onCommand={onCommand} />
      <Rows title="TOP LOSERS" rows={data.losers} onCommand={onCommand} />
      {data.active.length > 0 && <div>
        <h3 className="border-b bg-card px-3 py-1.5 text-[10px] tracking-wider text-primary">MOST ACTIVE BY VOLUME</h3>
        <ul>{data.active.map(row => <li key={row.symbol} className="border-b border-border last:border-0">
          <button type="button" onClick={() => onCommand(`${row.symbol} Q`)} aria-label={`Quote ${row.symbol}`} className="grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-1.5 text-left text-[11px] transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
            <span className="truncate text-foreground">{row.symbol}</span><span className="num text-right">{whole(row.volume)}</span>
          </button></li>)}</ul>
      </div>}
      {!data.gainers.length && !data.losers.length && !data.active.length && <p className="px-3 py-6 text-center text-[10px] text-muted-foreground">The screener returned no rows.</p>}
      <p className="px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">Market-wide screener{data.listAt ? `, updated ${etTime(data.listAt, true)} ET` : ""}. Tap a row for its quote.</p>
    </div>;
  }
}

export function TerminalPanel({ id, label, area, visible, activeSymbol, entry, loadData, onCommand, tradeLink, costs, onCosts }: Props) {
  const command = entry?.command;
  const request = command && command.kind !== "error" ? terminalDataRequest(command, costs) : null;
  const query = useQuery({ queryKey: ["terminal-data", request, entry?.run ?? 0], queryFn: () => loadData(request!), enabled: !!request, staleTime: Infinity, gcTime: 0, retry: false, refetchOnWindowFocus: false });
  const data = request ? query.data : undefined;
  const subject = request ? ("symbol" in request && request.symbol ? request.symbol : request.kind === "n" ? "MARKET" : request.kind.toUpperCase()) : activeSymbol;
  const tall = id !== "output";

  let body;
  if (!command) body = <Message tall={tall} title="AWAITING COMMAND" detail="No data loaded" />;
  else if (command.kind === "error") body = <Message tall={tall} error title="COMMAND ERROR" detail={command.message} />;
  else if (command.kind === "help") body = <div className="max-h-[32rem] flex-1 overflow-auto px-3 py-3">
    <h3 className="mb-3 text-xs text-primary">TERMINAL COMMANDS</h3>
    <ul className="space-y-3">
      {TERMINAL_HELP.map(help => <li key={help.kind} className="border-b border-border pb-3 last:border-0">
        <p className="break-words text-[11px] text-foreground">{help.syntax}</p>
        <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{help.description}</p>
        <p className="mt-1 text-[10px] text-primary">EXAMPLE: {help.example}</p>
      </li>)}
    </ul>
  </div>;
  else if (command.kind === "gp") body = <ChartPanel command={command} data={data} failed={query.isError} onCommand={onCommand} tradeLink={tradeLink} />;
  else if (command.kind === "bt" && id === "chart") body = <BacktestCurve data={data} failed={query.isError} />;
  else if (!request) body = <Message tall={tall} title="MACRO DATA UNAVAILABLE" detail="FRED economic data is not connected. No request has been sent." />;
  else if (query.isError) body = <Message tall={tall} error title="REQUEST FAILED" detail="The request could not be completed. Check your connection and run the command again." />;
  else if (!data) body = <Message tall={tall} title="LOADING…" detail={request.kind === "fil" ? "Requesting official SEC EDGAR filings." : request.kind === "bt" ? "Running a hypothetical backtest on daily bars." : "Requesting read-only market data."} />;
  else if (data.error) body = <Message tall={tall} error title="NO DATA" detail={data.error} />;
  else body = <div className={cn("flex-1 overflow-auto", tall ? "max-h-[36rem] min-h-96 lg:min-h-[30rem]" : "min-h-64 lg:min-h-56")}><DataView data={data} onCommand={onCommand} onCosts={onCosts} /></div>;

  return <section id={`terminal-panel-${id}`} aria-label={label} aria-busy={!!request && query.isFetching} className={cn("min-w-0 flex-col border border-border bg-background", area, visible ? "flex" : "hidden lg:flex")}>
    <header className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b bg-card px-3 py-2 text-[10px]">
      <h2 className="font-semibold tracking-wider">{label}</h2>
      <span className="text-muted-foreground">{subject} · AS OF {data && !data.error ? `${etTime(data.asOf)} ET` : "—"}</span>
    </header>
    {body}
  </section>;
}
