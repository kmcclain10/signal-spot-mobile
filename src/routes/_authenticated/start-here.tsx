import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { ErrorState, PageHeader } from '@/components/common';
import { startHereOptions, useSaveStartHere } from '@/hooks/use-start-here';
import { startHereProgress, type StartHereStepId } from '@/lib/start-here';
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_authenticated/start-here')({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: 'Start Here | The Signal Spot' },
    { name: 'description', content: 'A five-step checklist for new members: notifications, a starting focus, Alpaca paper setup, the workspace and risk basics.' },
    { property: 'og:title', content: 'Start Here | The Signal Spot' },
    { property: 'og:description', content: 'Five steps to get set up with rule-based alerts and paper trading.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(startHereOptions),
  errorComponent: ({ error }) => <ErrorState error={error} />,
  notFoundComponent: () => <p>Start Here unavailable.</p>,
  component: StartHere,
});

const WORKSPACE: { to: '/signals' | '/scanner' | '/trade' | '/bots' | '/terminal'; name: string; what: string }[] = [
  { to: '/signals', name: 'Alerts', what: 'Rule triggers as they are recorded, with the reason and time.' },
  { to: '/scanner', name: 'Scanner', what: 'Read-only 9/20 EMA cross scan across your tickers.' },
  { to: '/trade', name: 'Trade', what: 'Manual stock and options tickets on your Alpaca account.' },
  { to: '/bots', name: 'Bots', what: 'Optional rule-based automation with risk caps and a kill switch.' },
  { to: '/terminal', name: 'Terminal', what: 'Read-only charts, news, filings and backtests.' },
];

function actions(id: StartHereStepId): ReactNode {
  switch (id) {
    case 'notifications':
      return <Button asChild size="sm" variant="outline"><Link to="/settings">Open notification settings<ArrowRight /></Link></Button>;
    case 'focus':
      return <><Button asChild size="sm" variant="outline"><Link to="/strategies">Read the strategy rules<ArrowRight /></Link></Button><Button asChild size="sm" variant="ghost"><Link to="/signals">Choose alerts</Link></Button></>;
    case 'alpaca':
      return <><Button asChild size="sm" variant="outline"><Link to="/connections">Open Connections<ArrowRight /></Link></Button><Button asChild size="sm" variant="ghost"><Link to="/automation">Full Alpaca setup guide</Link></Button></>;
    case 'workspace':
      return <ul className="w-full divide-y divide-border rounded-lg border">{WORKSPACE.map((w) => <li key={w.to}><Link to={w.to} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-accent"><span className="min-w-0"><span className="font-medium text-foreground">{w.name}</span><span className="block text-xs text-muted-foreground">{w.what}</span></span><ArrowRight className="size-4 shrink-0 text-muted-foreground" /></Link></li>)}</ul>;
    case 'practice':
      return <><Button asChild size="sm" variant="outline"><Link to="/bots">See risk controls on Bots<ArrowRight /></Link></Button><Button asChild size="sm" variant="ghost"><Link to="/risk">Risk disclosure</Link></Button></>;
  }
}

function StartHere() {
  const { data } = useSuspenseQuery(startHereOptions);
  const save = useSaveStartHere();
  const p = startHereProgress(data.done, data.detected);
  const toggle = (id: StartHereStepId, on: boolean) => save.mutate({ done: on ? [...data.done, id] : data.done.filter((d) => d !== id) });
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title="Start here" sub="Five short steps to get set up. Take them in order, at your own pace — your progress is saved to your account." />
      <div className="rounded-xl border bg-card p-4">
        <p className="text-sm text-muted-foreground"><span className="num text-foreground">{p.completed} of {p.total}</span> steps done{p.finished ? ' — you are set up.' : ''}</p>
        <Progress value={(p.completed / p.total) * 100} className="mt-3 h-1.5" aria-label="Start here progress" />
      </div>
      <ol className="space-y-4">
        {p.steps.map((s, i) => (
          <li key={s.id} className={cn('rounded-xl border bg-card p-4 sm:p-5', s.id === p.next && 'border-primary/30')}>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
              {s.auto
                ? <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-gain/15 text-gain" title="Confirmed from your account"><Check className="size-3.5" /></span>
                : <Checkbox id={`step-${s.id}`} className="mt-0.5 size-5" checked={s.complete} onCheckedChange={(v) => toggle(s.id, v === true)} aria-label={`Mark "${s.title}" as done`} />}
              <div className="min-w-0 space-y-3">
                <div>
                  <p className="num text-[11px] uppercase tracking-wider text-muted-foreground">Step {i + 1}{s.auto ? ' · Confirmed from your account' : ''}</p>
                  <h2 className={cn('mt-0.5 text-lg font-semibold', s.complete && 'text-muted-foreground')}><label htmlFor={`step-${s.id}`}>{s.title}</label></h2>
                  <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
                </div>
                <div className="flex flex-wrap gap-2">{actions(s.id)}</div>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm text-muted-foreground">
        <p className="min-w-0">{data.dismissed ? 'The Start here card is hidden on Home.' : 'A Start here card on Home tracks your progress until you finish.'}</p>
        {data.dismissed && !p.finished && <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => save.mutate({ dismissed: false })}>Show it on Home</Button>}
      </div>
      <p className="text-xs text-muted-foreground">Options trading involves substantial risk of loss and is not suitable for every investor. The Signal Spot publishes rule-based alerts and does not provide personalized investment advice.</p>
    </div>
  );
}
