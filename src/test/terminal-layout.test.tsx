import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  it("renders the layout and function keys fill the command without executing", () => {
    render(<TerminalWorkspace onPanelChange={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "SIGNAL SPOT TERMINAL" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "F2 WEI" }));
    expect(screen.getByRole("textbox", { name: "Terminal command" })).toHaveValue("WEI");
    expect(screen.getByRole("status")).toHaveTextContent("COMMANDS ARE NOT CONNECTED");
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