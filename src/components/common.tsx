import type { ReactNode } from "react";
import { AlertTriangle, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function SideBadge({ side }: { side: string }) {
  const long = side === "long" || side === "buy";
  return (
    <span
      className={cn(
        "num inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wider",
        long ? "bg-gain/15 text-gain" : "bg-loss/15 text-loss",
      )}
    >
      {long ? "LONG" : "SHORT"}
    </span>
  );
}

export function PageHeader({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-3xl font-semibold">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("min-w-0", className)}>{children}</div>;
}

export function StatCard({ label, value, tone, hint }: { label: string; value: string; tone?: "gain" | "loss"; hint?: string }) {
  return (
    <Panel className="p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={cn("num mt-1 text-2xl font-semibold", tone === "gain" && "text-gain", tone === "loss" && "text-loss")}>
        {value}
      </div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </Panel>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center border-y px-6 py-10 text-center">
      <Inbox className="mb-3 size-6 text-muted-foreground" />
      <div className="text-sm font-medium">{title}</div>
      {body && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center border-y border-loss/40 px-6 py-8 text-center">
      <AlertTriangle className="mb-2 size-5 text-loss" />
      <p className="max-w-md text-sm text-muted-foreground">{error instanceof Error ? error.message : String(error)}</p>
      {onRetry && (
        <Button size="sm" variant="outline" className="mt-3" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function LoadingRows({ n = 4 }: { n?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: n }).map((_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

/** Account label shown on every bot result, row and figure. Paper and live are never shown under one unlabeled figure. */
export function ModeBadge({ mode, className }: { mode: "paper" | "live"; className?: string }) {
  const live = mode === "live";
  return (
    <span
      data-testid="mode-badge"
      className={cn(
        "num inline-flex shrink-0 items-center rounded-sm border px-1.5 py-0.5 text-[10px] font-bold leading-none tracking-widest",
        live ? "border-loss bg-loss text-loss-foreground" : "border-warning/60 bg-warning/10 text-warning",
        className,
      )}
    >
      {live ? "LIVE" : "PAPER"}
    </span>
  );
}

export const SIMULATION_NOTICE =
  "PAPER SIMULATION / INTERNAL TEST ACCOUNT — Simulated or internal test executions are shown for transparency and software evaluation. Past results do not guarantee future outcomes.";
/** Always-visible notice above paper or internal-test results. It has no close control by design. */
export function SimulationBanner() {
  return (
    <div role="note" aria-label="Paper simulation notice" className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2.5 text-xs leading-relaxed text-foreground sm:text-sm">
      {SIMULATION_NOTICE}
    </div>
  );
}
