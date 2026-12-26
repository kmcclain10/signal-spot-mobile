import { Link } from '@tanstack/react-router';
import { queryOptions } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getPublicSignals } from '@/lib/public-signals.functions';
import { recordedAt, sessionLabel, sessionState, type PublicSignals } from '@/lib/public-signals';
import { DirectionBadge } from '@/components/LandingSections';

export const publicSignalsQuery = queryOptions({ queryKey: ['public-signals'], queryFn: () => getPublicSignals(), staleTime: 30_000, refetchInterval: 60_000 });

const when = (date: string, today: string) => { const label = sessionLabel(date, today); return label === 'today' ? 'today' : `on ${label}`; };

export function AlertCounter({ signals }: { signals: PublicSignals }) {
  const state = sessionState(signals), f = signals.featured;
  return (
    <p className="mx-auto mt-8 inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-3xl border border-border bg-card px-4 py-2 text-sm" data-testid="alert-counter">
      <span className={`size-2 shrink-0 rounded-full ${state === 'closed' ? 'bg-muted-foreground' : 'bg-gain'}`} aria-hidden="true" />
      {state === 'live' && <><span><strong className="num text-base text-primary">{signals.alertCount}</strong> rule-triggered alert{signals.alertCount === 1 ? '' : 's'} {when(signals.sessionDate, signals.today)}</span><span className="text-muted-foreground">across SPY, QQQ, IWM and our liquid large-cap universe</span></>}
      {state === 'waiting' && <><span>Market open — no rule alert recorded yet today</span>{f && <span className="text-muted-foreground">Latest recorded: <span className="num">{recordedAt(f, signals.today)}</span></span>}</>}
      {state === 'closed' && <><span>{f ? 'Market closed — showing the latest recorded session alert' : 'Market closed — no alert recorded in the past 10 days'}</span>{f && <span className="num text-muted-foreground">{recordedAt(f, signals.today)}</span>}</>}
    </p>
  );
}

export function FreeSignal({ signals }: { signals: PublicSignals }) {
  const f = signals.featured, state = sessionState(signals);
  const stale = f && f.sessionDate !== signals.sessionDate;
  return (
    <section className="mx-auto max-w-5xl px-5 pb-16" aria-labelledby="free-signal-heading">
      <div className="grid gap-6 md:grid-cols-2">
        <article className="rounded-2xl border border-hairline-warm bg-card p-5" data-testid="free-signal">
          <p className="num text-xs font-semibold tracking-wider text-primary">RECORDED RULE ALERT · FREE PREVIEW</p>
          <h2 id="free-signal-heading" className="mt-1 text-sm font-normal text-muted-foreground">{f ? `First recorded alert of the session · ${recordedAt(f, signals.today)}` : 'Waiting for the first recorded alert'}</h2>
          {f ? <>
            <div className="mt-4 flex items-center justify-between gap-4"><p className="num text-2xl font-bold text-heading">{signals.symbol}</p><DirectionBadge direction={f.direction} /></div>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Underlying price</dt><dd className="num">${f.price.toFixed(2)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Strategy</dt><dd className="text-right">{signals.strategyName} · {f.timeframeMin >= 1440 ? 'Daily' : `${f.timeframeMin} min`}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Recorded</dt><dd className="num text-right">{recordedAt(f, signals.today)}</dd></div>
            </dl>
            <p className="mt-4 text-sm">Rule trigger: {f.reason}</p>
            {stale && <p className="mt-3 text-sm text-potential">{state === 'closed' ? 'Market closed — this is the latest recorded session alert, not a new alert today.' : 'No rule alert has been recorded yet today. This is the latest recorded session alert.'}</p>}
          </> : <p className="mt-4 text-sm">No alert was recorded in the past 10 days; the rules do not force a signal.</p>}
          <p className="mt-3 text-xs leading-5 text-muted-foreground">The first recorded alert of the session across SPY, QQQ, IWM or our liquid large-cap universe, from any published strategy, shown free. It is the underlying price when the rule triggered, not an option contract, a recommendation or a trade result. Alerts can be delayed or missed, and past signals do not guarantee future results.</p>
        </article>
        <div className="flex flex-col">
          {signals.otherCount > 0 ? <>
            <h3 className="text-xl font-semibold">{signals.otherCount} other alert{signals.otherCount === 1 ? '' : 's'} {when(signals.sessionDate, signals.today)}</h3>
            <p className="mt-2 text-sm text-muted-foreground">Members see the direction, price, time and reason for every one.</p>
          </> : <>
            <h3 className="text-xl font-semibold">Members see every alert as it is recorded</h3>
            <p className="mt-2 text-sm text-muted-foreground">During regular market hours, 9:30 AM–4:00 PM ET, the member feed shows the direction, price, time and rule trigger for each recorded alert.</p>
          </>}
          {signals.teaserSymbols.length > 0 && <ul className="mt-4 divide-y divide-border border-y border-border" aria-label="Tickers with member-only alerts">
            {signals.teaserSymbols.map(symbol => (
              <li key={symbol} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                <span className="flex min-w-0 items-center gap-3"><span className="num w-14 shrink-0 font-bold">{symbol}</span><span className="h-3 w-24 rounded bg-muted" aria-hidden="true" /><span className="h-3 w-12 rounded bg-muted" aria-hidden="true" /></span>
                <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3.5" aria-hidden="true" />Members</span>
              </li>
            ))}
          </ul>}
          <Button asChild size="lg" className="mt-6 w-full sm:w-auto sm:self-start"><Link to="/auth">Unlock every alert — 7-day free trial</Link></Button>
          <p className="mt-2 text-xs text-muted-foreground">Card required, cancel anytime.</p>
        </div>
      </div>
    </section>
  );
}
