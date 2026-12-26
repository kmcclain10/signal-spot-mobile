import { Link } from '@tanstack/react-router';
import { queryOptions } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getPublicSignals } from '@/lib/public-signals.functions';
import { etTime, sessionLabel, type PublicSignals } from '@/lib/public-signals';

export const publicSignalsQuery = queryOptions({ queryKey: ['public-signals'], queryFn: () => getPublicSignals(), staleTime: 30_000, refetchInterval: 60_000 });

const when = (date: string, today: string) => { const label = sessionLabel(date, today); return label === 'today' ? 'today' : `on ${label}`; };

export function AlertCounter({ signals }: { signals: PublicSignals }) {
  return (
    <p className="mx-auto mt-8 inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-border bg-card px-4 py-2 text-sm" data-testid="alert-counter">
      <span className="size-2 shrink-0 rounded-full bg-gain" aria-hidden="true" />
      <span><strong className="num text-base text-primary">{signals.alertCount}</strong> rule-triggered alerts {when(signals.sessionDate, signals.today)}</span>
      <span className="text-muted-foreground">across SPY, QQQ, IWM and the top-ten list</span>
    </p>
  );
}

export function FreeSignal({ signals }: { signals: PublicSignals }) {
  const f = signals.featured, name = f ? `${signals.symbol} ${signals.strategyName}` : 'First signal of the day';
  const session = sessionLabel(signals.sessionDate, signals.today);
  return (
    <section className="mx-auto max-w-5xl px-5 pb-16" aria-labelledby="free-signal-heading">
      <div className="grid gap-6 md:grid-cols-2">
        <article className="rounded-xl border border-hairline-warm bg-card p-5">
          <p className="text-xs font-semibold text-primary">FREE SIGNAL · FIRST OF THE DAY</p>
          <h2 id="free-signal-heading" className="mt-1 text-sm text-muted-foreground">{f ? name : 'Waiting for the first signal'}{f ? ` · ${sessionLabel(f.sessionDate, signals.today) === 'today' ? 'Today' : sessionLabel(f.sessionDate, signals.today)}` : ''}</h2>
          {f ? <>
            <div className="mt-4 flex items-baseline justify-between gap-4"><p className="text-2xl font-bold">{signals.symbol}</p><span className={`font-semibold ${f.direction === 'CALL' ? 'text-gain' : 'text-loss'}`}>{f.direction} direction</span></div>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Underlying price</dt><dd className="num">${f.price.toFixed(2)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Strategy</dt><dd>{signals.strategyName} · {f.timeframeMin >= 1440 ? 'Daily' : `${f.timeframeMin} min`}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Trigger time</dt><dd className="num">{etTime(f.triggeredAt)}</dd></div>
            </dl>
            <p className="mt-4 text-sm">Reason: {f.reason}</p>
            {f.sessionDate !== signals.sessionDate && <p className="mt-3 text-sm text-potential">No signal {session === 'today' ? 'so far today' : `on ${session}`}. This is the first signal from the latest recorded day, not a new signal today.</p>}
          </> : <p className="mt-4 text-sm">Waiting for the first signal today. No signal was recorded in the past 10 days; the rules do not force a signal.</p>}
          <p className="mt-3 text-xs leading-5 text-muted-foreground">The first recorded alert each day across SPY, QQQ, IWM and the top-ten list, from any strategy, shown free. It is the underlying price when the rule triggered, not an option contract, a recommendation or a trade result. Alerts can be delayed or missed, and past signals do not guarantee future results.</p>
        </article>
        <div className="flex flex-col">
          <h3 className="text-xl font-semibold">{signals.otherCount} other alert{signals.otherCount === 1 ? '' : 's'} {when(signals.sessionDate, signals.today)}</h3>
          <p className="mt-2 text-sm text-muted-foreground">Members see the direction, price, time and reason for every one.</p>
          <ul className="mt-4 divide-y divide-border border-y border-border" aria-label="Tickers with member-only alerts">
            {signals.teaserSymbols.map(symbol => (
              <li key={symbol} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                <span className="flex min-w-0 items-center gap-3"><span className="w-14 shrink-0 font-bold">{symbol}</span><span className="h-3 w-24 rounded bg-muted" aria-hidden="true" /><span className="h-3 w-12 rounded bg-muted" aria-hidden="true" /></span>
                <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3.5" aria-hidden="true" />Members</span>
              </li>
            ))}
          </ul>
          <Button asChild size="lg" className="mt-6 w-full sm:w-auto sm:self-start"><Link to="/auth">Unlock every alert — 7-day free trial</Link></Button>
          <p className="mt-2 text-xs text-muted-foreground">Card required, cancel anytime.</p>
        </div>
      </div>
    </section>
  );
}
