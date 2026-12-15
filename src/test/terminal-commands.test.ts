import { describe, expect, it } from "vitest";
import {
  parseTerminalCommand,
  TERMINAL_BACKTEST_RULES,
  TERMINAL_HELP,
  terminalPanelForCommand,
  type TerminalExecutableCommand,
} from "@/lib/terminal-commands";

describe("Terminal command parser", () => {
  it("parses case-insensitive chart commands and optional GO markers", () => {
    expect(parseTerminalCommand(" nvda gp 1w 5y <GO> ")).toEqual({
      kind: "gp", symbol: "NVDA", args: { timeframe: "1W", range: "5Y" },
    });
    expect(parseTerminalCommand("AAPL Q GO")).toEqual({ kind: "q", symbol: "AAPL", args: {} });
  });

  it("defaults a bare symbol to daily bars over one year", () => {
    expect(parseTerminalCommand("nvda")).toEqual({
      kind: "gp", symbol: "NVDA", args: { timeframe: "1D", range: "1Y" },
    });
    expect(parseTerminalCommand("BRK.B")).toMatchObject({ kind: "gp", symbol: "BRK.B" });
  });

  it("accepts crypto pairs for charts", () => {
    expect(parseTerminalCommand("btc/usd gp 1h 2y")).toEqual({
      kind: "gp", symbol: "BTC/USD", args: { timeframe: "1H", range: "2Y" },
    });
  });

  it("parses symbol quote, description, news, and filings", () => {
    expect(parseTerminalCommand("AAPL Q")).toEqual({ kind: "q", symbol: "AAPL", args: {} });
    expect(parseTerminalCommand("MSFT DES")).toEqual({ kind: "des", symbol: "MSFT", args: {} });
    expect(parseTerminalCommand("TSLA N")).toEqual({ kind: "n", symbol: "TSLA", args: {} });
    expect(parseTerminalCommand("AAPL FIL")).toEqual({ kind: "fil", symbol: "AAPL", args: {} });
  });

  it("parses market news and global commands", () => {
    expect(parseTerminalCommand("N")).toEqual({ kind: "n", args: {} });
    expect(parseTerminalCommand("WEI")).toEqual({ kind: "wei", args: {} });
    expect(parseTerminalCommand("MOST")).toEqual({ kind: "most", args: {} });
    expect(parseTerminalCommand("CRYPTO")).toEqual({ kind: "crypto", args: {} });
    expect(parseTerminalCommand("HELP")).toEqual({ kind: "help", args: {} });
  });

  it("parses the macro dashboard and one validated FRED series", () => {
    expect(parseTerminalCommand("ECO")).toEqual({ kind: "eco", args: {} });
    expect(parseTerminalCommand("eco dgs10 go")).toEqual({ kind: "eco", args: { series: "DGS10" } });
    expect(parseTerminalCommand("ECO DGS10 EXTRA")).toMatchObject({ kind: "error" });
    expect(parseTerminalCommand("ECO BAD-SERIES")).toMatchObject({ kind: "error" });
  });

  it.each(TERMINAL_BACKTEST_RULES)("parses the %s backtest rule", rule => {
    expect(parseTerminalCommand(`NVDA BT ${rule} 7`)).toEqual({
      kind: "bt", symbol: "NVDA", args: { rule, years: 7 },
    });
  });

  it("defaults backtests to ten years and rejects missing or invalid rules", () => {
    expect(parseTerminalCommand("SPY BT EMA9_20")).toEqual({
      kind: "bt", symbol: "SPY", args: { rule: "EMA9_20", years: 10 },
    });
    expect(parseTerminalCommand("SPY BT")).toMatchObject({ kind: "error" });
    expect(parseTerminalCommand("SPY BT MADE_UP 10")).toMatchObject({ kind: "error" });
  });

  it.each(["0", "11", "2.5", "TEN"])("rejects an invalid backtest year count: %s", years => {
    expect(parseTerminalCommand(`SPY BT EMA9_20 ${years}`)).toMatchObject({ kind: "error" });
  });

  it.each(["1M", "6M", "1Y", "2Y"])("allows 1H charts over %s", range => {
    expect(parseTerminalCommand(`SPY GP 1H ${range}`)).toMatchObject({ kind: "gp", args: { range } });
  });

  it.each(["5Y", "10Y"])("rejects 1H charts over %s", range => {
    const result = parseTerminalCommand(`SPY GP 1H ${range}`);
    expect(result).toMatchObject({ kind: "error" });
    expect(result.kind === "error" && result.message).toContain("up to 2Y");
  });

  it.each(["15M", "5M"])("limits %s charts to one month", timeframe => {
    expect(parseTerminalCommand(`SPY GP ${timeframe} 1M`)).toMatchObject({ kind: "gp" });
    const result = parseTerminalCommand(`SPY GP ${timeframe} 6M`);
    expect(result).toMatchObject({ kind: "error" });
    expect(result.kind === "error" && result.message).toContain("only the 1M range");
  });

  it("suggests the closest valid symbol command for unknown input", () => {
    const result = parseTerminalCommand("NVDA XYZ");
    expect(result).toMatchObject({ kind: "error" });
    expect(result.kind === "error" && result.message).toContain("Did you mean GP?");
    expect(result.kind === "error" && result.message).toContain("NVDA GP");
  });

  it("returns clear errors for empty, malformed, and extra input", () => {
    expect(parseTerminalCommand("")).toMatchObject({ kind: "error" });
    expect(parseTerminalCommand("NOT-A-SYMBOL GP")).toMatchObject({ kind: "error" });
    expect(parseTerminalCommand("WEI NOW")).toMatchObject({ kind: "error" });
    expect(parseTerminalCommand("AAPL Q EXTRA")).toMatchObject({ kind: "error" });
    expect(parseTerminalCommand("NVDA GP 3M 1Y")).toMatchObject({ kind: "error" });
    expect(parseTerminalCommand("NVDA GP 1D 3Y")).toMatchObject({ kind: "error" });
  });

  it("lists every executable command with an example", () => {
    const kinds = TERMINAL_HELP.map(item => item.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(kinds.sort()).toEqual(["bt", "crypto", "des", "eco", "fil", "gp", "help", "most", "n", "q", "wei"].sort());
    for (const item of TERMINAL_HELP) expect(item.example.length).toBeGreaterThan(0);
  });

  it("routes each command to its specified panel", () => {
    const expectations: Array<[string, ReturnType<typeof terminalPanelForCommand>]> = [
      ["NVDA GP", "chart"], ["TSLA N", "news"], ["N", "news"],
      ["WEI", "markets"], ["MOST", "markets"], ["ECO", "markets"], ["CRYPTO", "markets"],
      ["AAPL Q", "output"], ["MSFT DES", "output"], ["AAPL FIL", "output"],
      ["HELP", "output"], ["NVDA BT EMA9_20 10", "output"],
    ];
    for (const [input, panel] of expectations) {
      const command = parseTerminalCommand(input);
      expect(command.kind).not.toBe("error");
      expect(terminalPanelForCommand(command as TerminalExecutableCommand)).toBe(panel);
    }
  });
});
