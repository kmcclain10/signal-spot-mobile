import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TerminalWorkspace } from "@/components/terminal/TerminalWorkspace";
import { routeTree } from "@/routeTree.gen";

afterEach(() => { cleanup(); localStorage.clear(); });

describe("Terminal layout", () => {
  it("matches the Terminal under the authenticated layout", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/terminal").map(match => match.routeId)).toContain("/_authenticated/terminal");
  });

  it("runs function keys directly and routes WEI to Markets without a data call", () => {
    const onPanelChange = vi.fn();
    render(<TerminalWorkspace onPanelChange={onPanelChange} />);
    fireEvent.click(screen.getByRole("button", { name: "F2 WEI" }));
    expect(onPanelChange).toHaveBeenCalledWith("markets");
    expect(screen.getByRole("textbox", { name: "Terminal command" })).toHaveValue("");
    expect(within(screen.getByRole("region", { name: "MARKETS" })).getByText("LOADING…")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("COMMAND ACCEPTED: WEI");
  });

  it("uses the active symbol for chart and backtest function keys", () => {
    const onPanelChange = vi.fn();
    render(<TerminalWorkspace onPanelChange={onPanelChange} />);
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
    render(<TerminalWorkspace onPanelChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "F1 HELP" }));
    const output = screen.getByRole("region", { name: "OUTPUT / BACKTEST" });
    expect(within(output).getByText("TERMINAL COMMANDS")).toBeInTheDocument();
    expect(within(output).getAllByText(/^EXAMPLE:/)).toHaveLength(11);
  });

  it("shows malformed commands in Output with a suggestion", () => {
    const onPanelChange = vi.fn();
    render(<TerminalWorkspace onPanelChange={onPanelChange} />);
    const input = screen.getByRole("textbox", { name: "Terminal command" });
    fireEvent.change(input, { target: { value: "NVDA XYZ" } });
    fireEvent.submit(input.closest("form")!);
    expect(onPanelChange).toHaveBeenCalledWith("output");
    expect(screen.getByRole("status")).toHaveTextContent("Did you mean GP?");
    expect(within(screen.getByRole("region", { name: "OUTPUT / BACKTEST" })).getByText("COMMAND ERROR")).toBeInTheDocument();
  });

  it("recalls submitted commands without any data call", () => {
    render(<TerminalWorkspace onPanelChange={vi.fn()} />);
    const input = screen.getByRole("textbox", { name: "Terminal command" });
    fireEvent.change(input, { target: { value: "NVDA GP" } });
    fireEvent.submit(input.closest("form")!);
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveValue("NVDA GP");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveValue("");
    expect(JSON.parse(localStorage.getItem("signalspot:terminal:commands")!)).toEqual(["NVDA GP"]);
  });
});
