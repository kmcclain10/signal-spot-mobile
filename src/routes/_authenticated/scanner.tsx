import { createFileRoute } from "@tanstack/react-router";
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { Radar } from "lucide-react";
import { getScannerSettings } from "@/lib/scanner.functions";
import { EmaCrossScan } from "@/components/scanner/EmaCrossScan";

export const scannerSettingsQuery = queryOptions({ queryKey: ["scanner-settings"], queryFn: () => getScannerSettings() });
export const Route = createFileRoute("/_authenticated/scanner")({
  staticData: { sitemap: false },
  validateSearch: z.object({ filter: z.string().optional() }),
  head: () => ({ meta: [{ title: "Scanner | The Signal Spot" }, { name: "description", content: "Market scanners that find setups across the largest US stocks." }, { name: "robots", content: "noindex" },
    { property: "og:title", content: "Scanner | The Signal Spot" }, { property: "og:description", content: "EMA crossover scans across the largest US stocks." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(scannerSettingsQuery),
  component: ScannerPage,
  errorComponent: ({ error }) => <div className="p-6 text-sm text-muted-foreground">Could not load the scanner: {error instanceof Error ? error.message : "unknown error"}.</div>,
});

function ScannerPage() {
  return <div className="space-y-6">
    <header className="min-w-0"><h1 className="flex items-center gap-2 text-3xl font-semibold"><Radar className="size-7 shrink-0 text-primary" />Scanner</h1><p className="mt-2 text-sm text-muted-foreground">Scan the market for setups before they become alerts.</p></header>
    <EmaCrossScan />
    <p className="text-xs text-muted-foreground">Scanner results are educational information, not recommendations. The scanner never places orders.</p>
  </div>;
}
