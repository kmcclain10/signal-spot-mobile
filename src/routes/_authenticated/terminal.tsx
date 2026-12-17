import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { getTerminalData } from "@/lib/terminal.functions";
import { TerminalWorkspace } from "@/components/terminal/TerminalWorkspace";

export const Route = createFileRoute("/_authenticated/terminal")({
  staticData: { sitemap: false },
  validateSearch: (search: Record<string, unknown>): { panel?: string } => typeof search.panel === "string" ? { panel: search.panel } : {},
  head: () => ({ meta: [
    { title: "Terminal | The Signal Spot" },
    { name: "description", content: "A read-only, command-driven market research workspace in The Signal Spot." },
    { name: "robots", content: "noindex" },
    { property: "og:title", content: "Terminal | The Signal Spot" },
    { property: "og:description", content: "A read-only, command-driven market research workspace." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: TerminalPage,
});

function TerminalPage() {
  const { panel } = Route.useSearch();
  const navigate = Route.useNavigate();
  const load = useServerFn(getTerminalData);
  const active = panel === "markets" || panel === "news" || panel === "output" ? panel : "chart";
  return <TerminalWorkspace panel={active} loadData={request => load({ data: request })} tradeLink={symbol => <Link to="/trade" search={{ symbol, side: "buy" }} aria-label={`Trade ${symbol} on the Trade desk`} className="inline-flex min-h-11 items-center border border-input px-3 text-[11px] text-primary transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">TRADE</Link>} onPanelChange={next => { void navigate({ search: prev => ({ ...prev, panel: next }), replace: true, resetScroll: false }); }} />;
}