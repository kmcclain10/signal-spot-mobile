import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { PLAYBOOK } from '@/lib/strategy-platform';
import { publicStrategy } from '@/lib/public-strategies';

export function DirectionBadge({ direction }: { direction: 'CALL' | 'PUT' }) {
  return <span className={`num shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${direction === 'CALL' ? 'border-gain/40 bg-gain/10 text-gain' : 'border-loss/40 bg-loss/10 text-loss'}`}>{direction}</span>;
}

const sampleRows = [
  { symbol: 'SPY', direction: 'CALL' as const, tag: 'Opening Bell · 5 min', time: '9:50 AM ET', reason: 'Closed above the 15-minute opening range high.' },
  { symbol: 'QQQ', direction: 'PUT' as const, tag: 'VWAP Reclaim · 5 min', time: '10:35 AM ET', reason: 'Closed back below VWAP after holding above it.' },
  { symbol: 'NVDA', direction: 'CALL' as const, tag: 'Trend Rider · 15 min', time: '11:15 AM ET', reason: 'Closed back above the 9 EMA after a pullback to the 21 EMA.' },
];
const columns = [{ label: '5m', min: 5 }, { label: '15m', min: 15 }, { label: '1d', min: 1440 }];
const scanName = (s: { id: string; name: string }) => s.id === 'iwm' ? '9/20 Momentum' : s.name;

function Preview({ kicker, title, note, children }: { kicker: string; title: string; note: string; children: ReactNode }) {
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-5">
      <p className="num text-[11px] font-semibold tracking-wider text-potential">{kicker}</p>
      <h3 className="mt-1 text-lg font-semibold">{title}</h3>
      <div className="mt-4 flex-1 rounded-xl border border-border bg-background/60 p-3">{children}</div>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">{note}</p>
    </article>
  );
}
const row = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm';

export function DeskPreview() {
  const orb = publicStrategy('orb');
  return (
    <section className="mx-auto max-w-6xl px-5 pb-20" aria-labelledby="desk-heading">
      <h2 id="desk-heading" className="text-center text-3xl font-black">The full desk in one place</h2>
      <p className="mx-auto mt-2 max-w-2xl text-center text-muted-foreground">Interface previews that show the structure of what members see. They contain no results, win rates or trade outcomes.</p>
      <div className="mt-8 grid gap-5 md:grid-cols-2">
        <Preview kicker="SAMPLE FORMAT" title="Real-time alert feed" note="Illustrative rows show the format only; they are not current alerts or recommendations. Alerts can be delayed or missed.">
          <ul className="divide-y divide-border">
            {sampleRows.map(r => (
              <li key={r.symbol} className="py-2.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="num font-bold text-heading">{r.symbol}</span><DirectionBadge direction={r.direction} /><span className="num text-xs text-primary">{r.tag}</span><span className="num ml-auto text-xs text-muted-foreground">{r.time}</span></div>
                <p className="mt-1 text-xs text-muted-foreground">Reason: {r.reason}</p>
              </li>
            ))}
          </ul>
        </Preview>
        <Preview kicker="SAME RULES FOR EVERY MEMBER" title={`${PLAYBOOK.length} published rule-based scans`} note="Every subscriber receives the exact same rule output. Scans describe chart conditions; they are not personalized recommendations.">
          <div className="grid grid-cols-3 gap-2">
            {columns.map(c => (
              <div key={c.label} className="min-w-0">
                <p className="num border-b border-border pb-1.5 text-xs font-semibold text-potential">{c.label}</p>
                <ul className="mt-2 space-y-1.5 text-xs">{PLAYBOOK.filter(s => s.timeframe === c.min).map(s => <li key={s.id} className="break-words">{scanName(s)}</li>)}</ul>
              </div>
            ))}
          </div>
        </Preview>
        <Preview kicker="PAPER / PREVIEW" title="Risk-capped bot command center" note="Optional, on an Alpaca account you connect. Automation follows published rules and the limits you set; it does not guarantee a profit and can lose money.">
          <dl className="divide-y divide-border">
            <div className={row}><dt className="text-muted-foreground">Account mode</dt><dd><span className="num rounded-full border border-input px-2.5 py-0.5 text-xs font-semibold text-heading">PAPER</span></dd></div>
            <div className={row}><dt className="text-muted-foreground">Dollar allocation cap</dt><dd className="text-xs">Hard limit you set</dd></div>
            <div className={row}><dt className="text-muted-foreground">Daily loss kill switch</dt><dd className="text-xs">Stops new entries</dd></div>
            <div className={row}><dt className="flex items-center gap-2 text-muted-foreground"><span className="size-2 rounded-full bg-gain" aria-hidden="true" />Trade ledger: wins</dt><dd className="text-xs">Always listed</dd></div>
            <div className={row}><dt className="flex items-center gap-2 text-muted-foreground"><span className="size-2 rounded-full bg-loss" aria-hidden="true" />Trade ledger: losses</dt><dd className="text-xs">Always listed</dd></div>
          </dl>
        </Preview>
        <Preview kicker="READ BEFORE YOU SUBSCRIBE" title="Transparent rule documentation" note="Each strategy page lists its chart, entry trigger and exit rules, so you know what triggers an alert before subscribing.">
          <p className="num text-xs text-primary">Opening Bell · 5-minute chart</p>
          <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">{(orb?.rules ?? []).slice(0, 2).map(r => <li key={r}>{r}</li>)}</ul>
          <dl className="mt-3 divide-y divide-border border-t border-border">
            <div className={row}><dt className="text-muted-foreground">Regular session</dt><dd className="num text-xs">9:30 AM–4:00 PM ET</dd></div>
            <div className={row}><dt className="text-muted-foreground">Opening Bell entries</dt><dd className="num text-xs">Before 11:30 AM ET</dd></div>
          </dl>
          <Link to="/strategies" className="mt-3 inline-block text-xs text-primary underline underline-offset-4">Read all published strategies</Link>
        </Preview>
      </div>
    </section>
  );
}

const fit = ['Real-time, rule-triggered CALL/PUT setups on SPY, QQQ, and liquid large caps', 'The exact same impersonal, published rules firing for every member', 'Clear trigger reasons and timestamps so you can evaluate every setup yourself', 'Optional paper-first or risk-capped Alpaca automation on your own brokerage account'];
const notFit = ['Personalized investment advice, 1-on-1 coaching, or portfolio management', 'Guaranteed returns, cherry-picked win rates, or "lotto" trade calls', "A noisy chatroom built around one person's opinions"];

export function FitSection() {
  const card = (title: string, items: string[], dot: string) => (
    <div className="rounded-2xl border border-border bg-card p-6">
      <h3 className="text-lg font-semibold">{title}</h3>
      <ul className="mt-4 space-y-3 text-sm">{items.map(x => <li key={x} className="flex gap-3"><span className={`mt-1.5 size-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />{x}</li>)}</ul>
    </div>
  );
  return (
    <section className="mx-auto max-w-5xl px-5 py-16" aria-labelledby="fit-heading">
      <h2 id="fit-heading" className="text-center text-3xl font-black">Who it's for, and who it's not for</h2>
      <div className="mt-8 grid gap-5 md:grid-cols-2">
        {card('Built for traders who want:', fit, 'bg-gain')}
        {card("Not a fit if you're looking for:", notFit, 'bg-loss')}
      </div>
    </section>
  );
}

const steps = [
  { when: 'Day 1', title: 'Review the rules', body: `Explore all ${PLAYBOOK.length} published scan specs and enable browser alerts for the tickers and timeframes you follow.` },
  { when: 'Days 2–4', title: 'Watch live triggers', body: 'Follow real-time CALL/PUT alerts across SPY, QQQ, and liquid large caps during regular market hours with full trigger reasons.' },
  { when: 'Days 5–7', title: 'Test or keep it simple', body: 'Stay on Alerts Only to trade manually, or connect an Alpaca paper account to evaluate the optional rule-based bot before deciding.' },
];

export function TrialSteps() {
  return (
    <section className="mx-auto max-w-5xl px-5 pb-20" aria-labelledby="trial-heading">
      <h2 id="trial-heading" className="text-center text-3xl font-black">Your 7-day trial, step by step</h2>
      <ol className="mt-8 grid gap-5 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.when} className="relative rounded-2xl border border-border bg-card p-6">
            <div className="flex items-center gap-3"><span className="num grid size-8 shrink-0 place-items-center rounded-full border border-hairline-warm text-sm font-semibold text-primary">{i + 1}</span><span className="num text-xs font-semibold tracking-wider text-primary">{s.when.toUpperCase()}</span></div>
            <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{s.body}</p>
          </li>
        ))}
      </ol>
      <div className="mt-8 text-center">
        <Button asChild size="lg"><Link to="/auth">Start 7-day free trial</Link></Button>
        <p className="mt-3 text-sm text-muted-foreground">7-day free trial, card required, cancel anytime before day 7. We charge the plan price when the trial ends unless you cancel.</p>
      </div>
    </section>
  );
}
