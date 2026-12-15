/** Pure Terminal command grammar. This module deliberately performs no I/O. */
export const TERMINAL_TIMEFRAMES = ["1D", "1W", "1H", "15M", "5M"] as const;
export const TERMINAL_RANGES = ["1M", "6M", "1Y", "2Y", "5Y", "10Y"] as const;
export const TERMINAL_BACKTEST_RULES = ["SMA50_200", "EMA9_20", "RSI30_70", "PRICE_SMA200"] as const;

export type TerminalTimeframe = (typeof TERMINAL_TIMEFRAMES)[number];
export type TerminalRange = (typeof TERMINAL_RANGES)[number];
export type TerminalBacktestRule = (typeof TERMINAL_BACKTEST_RULES)[number];
export type TerminalPanel = "markets" | "chart" | "news" | "output";
type EmptyArgs = Record<string, never>;

export type TerminalCommand =
  | { kind: "gp"; symbol: string; args: { timeframe: TerminalTimeframe; range: TerminalRange } }
  | { kind: "q" | "des" | "fil"; symbol: string; args: EmptyArgs }
  | { kind: "n"; symbol?: string; args: EmptyArgs }
  | { kind: "wei" | "most" | "crypto" | "help"; args: EmptyArgs }
  | { kind: "eco"; args: { series?: string } }
  | { kind: "bt"; symbol: string; args: { rule: TerminalBacktestRule; years: number } }
  | { kind: "error"; message: string; args: EmptyArgs };

export type TerminalExecutableCommand = Exclude<TerminalCommand, { kind: "error" }>;
export type TerminalCommandKind = TerminalCommand["kind"];

export const TERMINAL_HELP: ReadonlyArray<{
  kind: Exclude<TerminalCommandKind, "error">;
  syntax: string;
  example: string;
  description: string;
}> = [
  { kind: "gp", syntax: "<SYM> GP [1D|1W|1H|15M|5M] [1M|6M|1Y|2Y|5Y|10Y]", example: "NVDA GP 1D 1Y", description: "Price chart; defaults to daily bars over one year." },
  { kind: "q", syntax: "<SYM> Q", example: "AAPL Q", description: "Quote snapshot." },
  { kind: "des", syntax: "<SYM> DES", example: "MSFT DES", description: "Company description." },
  { kind: "n", syntax: "N | <SYM> N", example: "TSLA N", description: "Market news, or news for one symbol." },
  { kind: "wei", syntax: "WEI", example: "WEI", description: "World markets overview." },
  { kind: "most", syntax: "MOST", example: "MOST", description: "Most active and top gaining/losing stocks." },
  { kind: "fil", syntax: "<SYM> FIL", example: "AAPL FIL", description: "Latest SEC filings." },
  { kind: "eco", syntax: "ECO [FRED_SERIES_ID]", example: "ECO DGS10", description: "Macro dashboard or one FRED series." },
  { kind: "crypto", syntax: "CRYPTO", example: "CRYPTO", description: "Crypto overview; pairs also work with GP." },
  { kind: "bt", syntax: "<SYM> BT <RULE> [YEARS]", example: "NVDA BT EMA9_20 10", description: "Backtest SMA50_200, EMA9_20, RSI30_70, or PRICE_SMA200; 10 years maximum." },
  { kind: "help", syntax: "HELP", example: "HELP", description: "List every Terminal command." },
];

const PANEL_BY_KIND: Record<TerminalExecutableCommand["kind"], TerminalPanel> = {
  gp: "chart",
  n: "news",
  wei: "markets",
  most: "markets",
  eco: "markets",
  crypto: "markets",
  q: "output",
  des: "output",
  fil: "output",
  help: "output",
  bt: "output",
};

export function terminalPanelForCommand(command: TerminalExecutableCommand): TerminalPanel {
  return PANEL_BY_KIND[command.kind];
}

const SYMBOL_PATTERN = /^(?:[A-Z]{1,6}(?:\.[A-Z]{1,6})?|[A-Z]{1,6}\/[A-Z]{1,6})$/;
const SERIES_PATTERN = /^[A-Z0-9_]{1,32}$/;
const SYMBOL_COMMANDS = ["GP", "Q", "DES", "N", "FIL", "BT"] as const;
const ALL_COMMANDS = ["HELP", "WEI", "MOST", "ECO", "CRYPTO", ...SYMBOL_COMMANDS] as const;

function error(message: string): TerminalCommand {
  return { kind: "error", message, args: {} };
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        (current[j - 1] ?? 0) + 1,
        (previous[j] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length] ?? a.length;
}

function unknownCommand(word: string, symbol?: string): TerminalCommand {
  const choices: readonly string[] = symbol ? SYMBOL_COMMANDS : ALL_COMMANDS;
  const closest = choices.reduce((best, choice) =>
    editDistance(word, choice) < editDistance(word, best) ? choice : best,
  );
  const example = symbol
    ? closest === "BT" ? `${symbol} BT SMA50_200 10` : `${symbol} ${closest}`
    : closest === "GP" ? "NVDA GP" : closest;
  return error(`Unknown command "${word}". Did you mean ${closest}? Try "${example}" or HELP.`);
}

function noArguments(kind: string): TerminalCommand {
  return error(`${kind} takes no arguments. Try "${kind}" or HELP.`);
}

function defaultChart(symbol: string): TerminalCommand {
  return { kind: "gp", symbol, args: { timeframe: "1D", range: "1Y" } };
}

function includesValue<T extends readonly string[]>(values: T, value: string): value is T[number] {
  return (values as readonly string[]).includes(value);
}

function parseChart(symbol: string, tokens: string[]): TerminalCommand {
  if (tokens.length > 4) return error("GP accepts only a timeframe and range. Try \"NVDA GP 1D 1Y\".");
  const timeframe = tokens[2] ?? "1D";
  const range = tokens[3] ?? "1Y";
  if (!includesValue(TERMINAL_TIMEFRAMES, timeframe)) {
    return error(`Unknown timeframe "${timeframe}". Use 1D, 1W, 1H, 15M, or 5M.`);
  }
  if (!includesValue(TERMINAL_RANGES, range)) {
    return error(`Unknown range "${range}". Use 1M, 6M, 1Y, 2Y, 5Y, or 10Y.`);
  }
  if (timeframe === "1H" && (range === "5Y" || range === "10Y")) {
    return error("The 1H chart supports ranges up to 2Y. Try 2Y or a longer timeframe.");
  }
  if ((timeframe === "15M" || timeframe === "5M") && range !== "1M") {
    return error(`The ${timeframe} chart supports only the 1M range. Try "${symbol} GP ${timeframe} 1M".`);
  }
  return { kind: "gp", symbol, args: { timeframe, range } };
}

function parseBacktest(symbol: string, tokens: string[]): TerminalCommand {
  if (tokens.length < 3) {
    return error(`BT needs a rule. Try "${symbol} BT SMA50_200 10".`);
  }
  if (tokens.length > 4) {
    return error(`BT accepts one rule and an optional year count. Try "${symbol} BT EMA9_20 10".`);
  }
  const rule = tokens[2]!;
  if (!includesValue(TERMINAL_BACKTEST_RULES, rule)) {
    return error(`Unknown backtest rule "${rule}". Use SMA50_200, EMA9_20, RSI30_70, or PRICE_SMA200.`);
  }
  const yearsToken = tokens[3];
  if (yearsToken && !/^\d+$/.test(yearsToken)) {
    return error("Backtest years must be a whole number from 1 to 10.");
  }
  const years = yearsToken ? Number(yearsToken) : 10;
  if (years < 1 || years > 10) return error("Backtest years must be from 1 to 10.");
  return { kind: "bt", symbol, args: { rule, years } };
}

/** Parses a case-insensitive Terminal command, including an optional trailing GO/<GO>. */
export function parseTerminalCommand(input: string): TerminalCommand {
  const tokens = input.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return error("Type a command. Try \"HELP\" for every command.");
  const last = tokens[tokens.length - 1];
  if (tokens.length > 1 && (last === "GO" || last === "<GO>")) tokens.pop();
  const first = tokens[0]!;

  if (tokens.length === 1) {
    if (first === "HELP" || first === "WEI" || first === "MOST" || first === "CRYPTO") {
      return { kind: first.toLowerCase() as "help" | "wei" | "most" | "crypto", args: {} };
    }
    if (first === "N") return { kind: "n", args: {} };
    if (first === "ECO") return { kind: "eco", args: {} };
    if (SYMBOL_PATTERN.test(first)) return defaultChart(first);
    return unknownCommand(first);
  }

  if (["HELP", "WEI", "MOST", "CRYPTO"].includes(first)) return noArguments(first);
  if (first === "ECO") {
    if (tokens.length > 2) return error("ECO accepts one FRED series ID. Try \"ECO DGS10\".");
    const series = tokens[1]!;
    if (!SERIES_PATTERN.test(series)) return error("Invalid FRED series ID. Use letters, numbers, or underscores, such as DGS10.");
    return { kind: "eco", args: { series } };
  }
  if (!SYMBOL_PATTERN.test(first)) return unknownCommand(first);

  const command = tokens[1]!;
  if (command === "GP") return parseChart(first, tokens);
  if (command === "BT") return parseBacktest(first, tokens);
  if (command === "Q" || command === "DES" || command === "FIL" || command === "N") {
    if (tokens.length > 2) return error(`${command} takes no arguments after the symbol. Try "${first} ${command}".`);
    return command === "N"
      ? { kind: "n", symbol: first, args: {} }
      : { kind: command.toLowerCase() as "q" | "des" | "fil", symbol: first, args: {} };
  }
  return unknownCommand(command, first);
}
