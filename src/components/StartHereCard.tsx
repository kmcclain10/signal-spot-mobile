import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Compass, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { startHereOptions, useSaveStartHere } from '@/hooks/use-start-here';
import { showStartHereCard, startHereProgress } from '@/lib/start-here';

/** Compact Home card; stays out of the way if progress cannot be read. */
export function StartHereCard() {
  const q = useQuery(startHereOptions);
  const save = useSaveStartHere();
  if (!q.data) return null;
  const p = startHereProgress(q.data.done, q.data.detected);
  if (!showStartHereCard(q.data.dismissed, p.finished)) return null;
  const next = p.steps.find((s) => s.id === p.next);
  return (
    <section aria-label="Start here" className="rounded-xl border border-primary/25 bg-card p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-semibold"><Compass className="size-4 shrink-0 text-primary" />Start here</h2>
          <p className="mt-1 text-sm text-muted-foreground"><span className="num text-foreground">{p.completed} of {p.total}</span> steps done{next ? <> · Next: {next.title}</> : null}</p>
        </div>
        <Button size="icon" variant="ghost" className="shrink-0" aria-label="Hide Start here" title="Hide" disabled={save.isPending} onClick={() => save.mutate({ dismissed: true })}><X /></Button>
      </div>
      <Progress value={(p.completed / p.total) * 100} className="mt-3 h-1.5" aria-label="Start here progress" />
      <Button asChild size="sm" className="mt-4"><Link to="/start-here">{p.completed ? 'Continue setup' : 'Open the checklist'}<ArrowRight /></Link></Button>
    </section>
  );
}
