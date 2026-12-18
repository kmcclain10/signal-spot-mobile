import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { createRouter } from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TerminalWorkspace } from "@/components/terminal/TerminalWorkspace";
import { runBacktest } from "@/lib/terminal-backtest";
import { emptyTerminalData, type TerminalData, type TerminalDataRequest } from "@/lib/terminal-data";
import { routeTree } from "@/routeTree.gen";

// The equity chart draws on a canvas, which the test browser does not provide.
vi.mock("@/components/terminal/BacktestChart", () => ({ default: ({ splitTime }: { splitTime: string }) => <div data-testid="equity-curve">{splitTime}</div> }));

const pending = () => new Promise<never>(() => {});
function renderTerminal(props: Partial<ComponentProps<typeof TerminalWorkspace>> = {}) {
  const loadData = props.loadData ?? vi.fn(pending);
  const onPanelChange = props.onPanelChange ?? vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><TerminalWorkspace {...props} loadData={loadData} onPanelChange={onPanelChange} /></QueryClientProvider>);
  return { loadData, onPanelChange };
}

afterEach(() => { cleanup(); localStorage.clear(); });

describe("Terminal layout", () => {
  it.each(["AAPL Q", "MSFT DES", "TSLA N", "N", "WEI", "MOST", "CRYPTO", "NVDA GP", "NVDA BT EMA9_20 10"])("shows the connect message without invented values for %s", async command => {
    const message = "Connect an Alpaca paper account in Settings → Connections to load market data.";
    renderTerminal({ loadData: async request => emptyTerminalData(request, "2026-12-18T00:00:00Z", message) });
    const input = screen.getByRole("textbox", { name: "Terminal command" });
    fireEvent.change(input, { target: { value: command } });
    fireEvent.submit(input.closest("form")!);
    expect((await screen.findAllByText(message)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it.each(["ECO", "ECO DGS10"])("labels disconnected macro data unavailable for %s without requesting a source", command => {
    const { loadData } = renderTerminal();
    const input = screen.getByRole("textbox", { name: "Terminal command" });
    fireEvent.change(input, { target: { value: command } });
    fireEvent.submit(input.closest("form")!);
    expect(screen.getByText("MACRO DATA UNAVAILABLE")).toBeInTheDocument();
    expect(loadData).not.toHaveBeenCalled();
  });

  it("matches the Terminal under the authenticated layout", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/terminal").map(match => match.routeId)).toContain("/_authenticated/terminal");
  });

  it("runs function keys directly and requests WEI data for Markets", () => {
    const { onPanelChange, loadData } = renderTerminal();
    fireEvent.click(screen.getByRole("button", { name: "F2 WEI" }));
    expect(onPanelChange).toHaveBeenCalledWith("markets");
    expect(screen.getByRole("textbox", { name: "Terminal command" })).toHaveValue("");
    expect(within(screen.getByRole("region", { name: "MARKETS" })).getByText("LOADING…")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("COMMAND ACCEPTED: WEI");
    expect(loadData).toHaveBeenCalledWith({ kind: "wei" });
  });

  it("uses the active symbol for chart and backtest function keys", () => {
    const { onPanelChange } = renderTerminal();
    const input = screen.getByRole("textbox", { name: "Terminal command" });
    fireEvent.change(input, { target: { value: "NVDA Q" } });
    fireEvent.submit(input.closest("form")!);
    fireEvent.click(screen.getByRole("button", { name: "F3 GP" }));
    expect(screen.getByRole("status")).toHaveTextContent("COMMAND ACCEPTED: NVDA GP");
    fireEvent.click(screen.getByRole("button", { name: "F6 BT" }));
    expect(screen.getByRole("status")).toHaveTextContent("COMMAND ACCEPTED: NVDA BT SMA50_200 10");
    expect(onPanelChange).toHaveBeenLastCalledWith("output");
  });

  it("lists every command from HELP", () => {
    const { loadData } = renderTerminal();
    fireEvent.click(screen.getByRole("button", { name: "F1 HELP" }));
    const output = screen.getByRole("region", { name: "OUTPUT / BACKTEST" });
    expect(within(output).getByText("TERMINAL COMMANDS")).toBeInTheDocument();
    expect(within(output).getAllByText(/^EXAMPLE:/)).toHaveLength(11);
  });

  it("shows malformed commands in Output with a suggestion", () => {
    const { onPanelChange } = renderTerminal();
    const input = screen.getByRole("textbox", { name: "Terminal command" });
    fireEvent.change(input, { target: { value: "NVDA XYZ" } });
    fireEvent.submit(input.closest("form")!);
    expect(onPanelChange).toHaveBeenCalledWith("output");
    expect(screen.getByRole("status")).toHaveTextContent("Did you mean GP?");
    expect(within(screen.getByRole("region", { name: "OUTPUT / BACKTEST" })).getByText("COMMAND ERROR")).toBeInTheDocument();
  });

  it("recalls submitted commands and requests chart bars and SEC filings", () => {
    const { loadData } = renderTerminal();
    const input = screen.getByRole("textbox", { name: "Terminal command" });
    fireEvent.change(input, { target: { value: "NVDA GP" } });
    fireEvent.submit(input.closest("form")!);
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveValue("NVDA GP");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveValue("");
    expect(JSON.parse(localStorage.getItem("signalspot:terminal:commands")!)).toEqual(["NVDA GP"]);
    const chart = screen.getByRole("region", { name: "CHART" });
    expect(within(chart).getByRole("progressbar", { name: "Loading chart" })).toBeInTheDocument();
    expect(loadData).toHaveBeenCalledTimes(1);
    expect(loadData).toHaveBeenCalledWith({ kind: "gp", symbol: "NVDA", timeframe: "1D", range: "1Y" });
    fireEvent.change(input, { target: { value: "NVDA FIL" } });
    fireEvent.submit(input.closest("form")!);
    expect(within(screen.getByRole("region", { name: "OUTPUT / BACKTEST" })).getByText("LOADING…")).toBeInTheDocument();
    expect(loadData).toHaveBeenCalledTimes(2);
    expect(loadData).toHaveBeenLastCalledWith({ kind: "fil", symbol: "NVDA" });
    fireEvent.change(input, { target: { value: "ECO" } });
    fireEvent.submit(input.closest("form")!);
    expect(within(screen.getByRole("region", { name: "MARKETS" })).getByText("FRED economic data is not connected. No request has been sent.")).toBeInTheDocument();
    expect(loadData).toHaveBeenCalledTimes(2);
  });

  it("offers only the ranges a timeframe supports and re-runs the chart from a chip", () => {
    const { loadData } = renderTerminal();
    const input = screen.getByRole("textbox", { name: "Terminal command" });
    fireEvent.change(input, { target: { value: "NVDA GP 1D 5Y" } });
    fireEvent.submit(input.closest("form")!);
    const chart = screen.getByRole("region", { name: "CHART" });
    expect(within(within(chart).getByRole("group", { name: "Range" })).getAllByRole("button").map(button => button.textContent)).toEqual(["1M", "6M", "1Y", "2Y", "5Y", "10Y"]);
    fireEvent.click(within(within(chart).getByRole("group", { name: "Timeframe" })).getByRole("button", { name: "1H" }));
    expect(screen.getByRole("status")).toHaveTextContent("COMMAND ACCEPTED: NVDA GP 1H 2Y");
    expect(within(within(chart).getByRole("group", { name: "Range" })).getAllByRole("button").map(button => button.textContent)).toEqual(["1M", "6M", "1Y", "2Y"]);
    fireEvent.click(within(within(chart).getByRole("group", { name: "Timeframe" })).getByRole("button", { name: "5M" }));
    expect(loadData).toHaveBeenLastCalledWith({ kind: "gp", symbol: "NVDA", timeframe: "5M", range: "1M" });
    expect(within(within(chart).getByRole("group", { name: "Range" })).getAllByRole("button")).toHaveLength(1);
  });

  it("says a chart is unavailable instead of drawing an empty one", async () => {
    renderTerminal({ loadData: vi.fn(async () => ({ kind: "gp" as const, symbol: "ZZZZ", timeframe: "1D" as const, range: "1Y" as const, bars: [], crosses: [], truncated: false, partial: false, feed: "iex" as const, asOf: "2026-12-15T21:00:00Z", error: "ZZZZ was not found." })) });
    const input = screen.getByRole("textbox", { name: "Terminal command" });
    fireEvent.change(input, { target: { value: "ZZZZ GP" } });
    fireEvent.submit(input.closest("form")!);
    const chart = screen.getByRole("region", { name: "CHART" });
    expect(await within(chart).findByText("UNAVAILABLE")).toBeInTheDocument();
    expect(within(chart).getByText("ZZZZ was not found.")).toBeInTheDocument();
    expect(within(chart).queryByRole("img")).toBeNull();
  });

  it("renders a quote, keeps other panels, and opens a quote from a Markets row", async () => {
    const quote = { symbol: "SPY", label: null, group: null, price: 601.25, change: 1.25, percent: 0.2083, at: "2026-12-15T20:59:58Z", bid: 601.2, ask: 601.3, bidSize: 2, askSize: 3, spread: 0.1, open: 600, high: 602, low: 599, previous: 600, volume: 1234567 };
    const loadData = vi.fn(async (request: TerminalDataRequest): Promise<TerminalData> => request.kind === "wei"
      ? { kind: "wei", rows: [{ symbol: "SPY", label: "S&P 500", group: "US", price: 601.25, change: 1.25, percent: 0.2083, at: null }], asOf: "2026-12-15T21:00:00Z", error: null }
      : { kind: "q", symbol: "SPY", quote, asOf: "2026-12-15T21:00:00Z", error: null });
    renderTerminal({ loadData });
    fireEvent.click(screen.getByRole("button", { name: "F2 WEI" }));
    fireEvent.click(await screen.findByRole("button", { name: "Quote SPY" }));
    const output = screen.getByRole("region", { name: "OUTPUT / BACKTEST" });
    expect(await within(output).findByText("601.25")).toBeInTheDocument();
    expect(within(output).getByText("+1.25 (+0.21%)")).toBeInTheDocument();
    expect(within(output).getByText("1,234,567")).toBeInTheDocument();
    expect(loadData).toHaveBeenLastCalledWith({ kind: "q", symbol: "SPY" });
    expect(within(screen.getByRole("region", { name: "MARKETS" })).getByText("S&P 500")).toBeInTheDocument();
  });

  it("renders official SEC filing links and a no-filings message", async () => {
    const loadData = vi.fn(async (request: TerminalDataRequest): Promise<TerminalData> => request.kind === "fil" && request.symbol === "AAPL"
      ? { kind: "fil", symbol: "AAPL", cik: "0000320193", message: null, items: [{ accession: "0000320193-26-000001", date: "2026-12-01", form: "10-K", description: "Annual report", url: "https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/0000320193-26-000001-index.htm" }], asOf: "2026-12-17T21:00:00Z", error: null }
      : { kind: "fil", symbol: "SPY", cik: null, message: "NO SEC FILINGS FOR THIS SYMBOL", items: [], asOf: "2026-12-17T21:00:00Z", error: null });
    renderTerminal({ loadData });
    const input = screen.getByRole("textbox", { name: "Terminal command" });
    fireEvent.change(input, { target: { value: "AAPL FIL" } });
    fireEvent.submit(input.closest("form")!);
    const output = screen.getByRole("region", { name: "OUTPUT / BACKTEST" });
    expect(await within(output).findByRole("link", { name: "10-K filing dated 2026-12-01 on SEC EDGAR" })).toHaveAttribute("href", "https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/0000320193-26-000001-index.htm");
    fireEvent.change(input, { target: { value: "SPY FIL" } });
    fireEvent.submit(input.closest("form")!);
    expect(await within(output).findByText("NO SEC FILINGS FOR THIS SYMBOL")).toBeInTheDocument();
  });

  it("shows backtest results with out-of-sample highlighted, warnings, the disclaimer and adjustable costs", async () => {
    const bars = Array.from({ length: 160 }, (_, i) => { const c = 100 + Math.sin(i / 5) * 20 + i * 0.1; return { t: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), o: c, h: c + 1, l: c - 1, c }; });
    const loadData = vi.fn(async (request: TerminalDataRequest): Promise<TerminalData> => {
      if (request.kind !== "bt") throw new Error("unexpected request");
      return { ...request, result: runBacktest(bars, request.rule, request), truncated: false, feed: "sip", asOf: "2026-12-17T21:00:00Z", error: null };
    });
    renderTerminal({ loadData });
    const input = screen.getByRole("textbox", { name: "Terminal command" });
    fireEvent.change(input, { target: { value: "NVDA BT EMA9_20 5" } });
    fireEvent.submit(input.closest("form")!);
    const output = screen.getByRole("region", { name: "OUTPUT / BACKTEST" });
    expect(await within(output).findByText("OUT-OF-SAMPLE — THE RESULT THAT MATTERS")).toBeInTheDocument();
    expect(within(output).getAllByRole("table")).toHaveLength(3);
    expect(within(output).getByText(/too few trades to trust/)).toBeInTheDocument();
    expect(within(output).getByText("Hypothetical results on historical data, including assumed costs. Not a prediction or investment advice.")).toBeInTheDocument();
    expect(await within(screen.getByRole("region", { name: "CHART" })).findByTestId("equity-curve")).toBeInTheDocument();
    expect(loadData).toHaveBeenCalledTimes(1); // Output and Chart share one request
    expect(loadData).toHaveBeenCalledWith({ kind: "bt", symbol: "NVDA", rule: "EMA9_20", years: 5, feePct: 0.05, slippagePct: 0.05 });
    fireEvent.change(within(output).getByLabelText("FEE % PER SIDE"), { target: { value: "9" } });
    expect(within(output).getByRole("button", { name: "RE-RUN" })).toBeDisabled();
    fireEvent.change(within(output).getByLabelText("FEE % PER SIDE"), { target: { value: "0.2" } });
    fireEvent.click(within(output).getByRole("button", { name: "RE-RUN" }));
    expect(loadData).toHaveBeenLastCalledWith({ kind: "bt", symbol: "NVDA", rule: "EMA9_20", years: 5, feePct: 0.2, slippagePct: 0.05 });
    expect(await within(output).findByText("Charged on every entry and exit: 0.25% per side in this run.")).toBeInTheDocument();
  });

  it("shows a data-source message instead of invented values", async () => {
    renderTerminal({ loadData: vi.fn(async () => ({ kind: "q" as const, symbol: "ZZZZ", quote: null, asOf: "2026-12-15T21:00:00Z", error: "ZZZZ was not found." })) });
    const input = screen.getByRole("textbox", { name: "Terminal command" });
    fireEvent.change(input, { target: { value: "ZZZZ Q" } });
    fireEvent.submit(input.closest("form")!);
    const output = screen.getByRole("region", { name: "OUTPUT / BACKTEST" });
    expect(await within(output).findByText("NO DATA")).toBeInTheDocument();
    expect(within(output).getByText("ZZZZ was not found.")).toBeInTheDocument();
  });
});
