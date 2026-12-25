import type { ReactNode } from "react";
import { etTime } from "@/lib/voice-desk";
import type { CardResult } from "@/lib/voice-desk-controller";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type Row = Record<string, any>;
const money = (v: unknown) => { const n = Number(v); return v == null || !Number.isFinite(n) ? "—" : `$${n.toFixed(Math.abs(n) < 1 ? 4 : 2)}`; };
const signed = (v: unknown, suffix = "") => { const n = Number(v); return v == null || !Number.isFinite(n) ? "—" : `${n > 0 ? "+" : ""}${n.toFixed(2)}${suffix}`; };
const compact = (v: unknown) => { const n = Number(v); return v == null || !Number.isFinite(n) ? "—" : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n); };
const tone = (v: unknown) => (Number(v) > 0 ? "text-gain" : Number(v) < 0 ? "text-loss" : "text-muted-foreground");
const stockFeedLabel = (feed: unknown) => (feed === "iex" ? "IEX" : feed === "delayed_sip" ? "Delayed 15 min" : feed === "sip" ? "Consolidated" : "");
const feedLabel = (feed: unknown) => (feed === "indicative" ? "Indicative feed — delayed" : feed === "opra" ? "OPRA feed" : String(feed ?? ""));

function Frame({ title, result, children }: { title: string; result: { as_of: string | null; data_note: string }; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-lg border bg-card p-3">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {children}
      <p className="mt-2 border-t pt-2 text-[11px] leading-snug text-muted-foreground">{result.as_of ? `As of ${etTime(result.as_of)}. ` : ""}{result.data_note}</p>
    </section>
  );
}

function News({ result }: { result: CardResult }) {
  const items: Row[] = result.data.items ?? [];
  return (
    <Frame title="Market news" result={result}>
      {!items.length ? <p className="text-sm text-muted-foreground">No headlines are available right now.</p> : (
        <ul className="flex flex-col gap-2.5">
          {items.map((n) => (
            <li key={n.id} className="min-w-0 text-sm">
              {n.url ? <a href={n.url} target="_blank" rel="noopener noreferrer" className="font-medium underline-offset-2 hover:underline">{n.headline}</a> : <span className="font-medium">{n.headline}</span>}
              <p className="mt-0.5 text-[11px] text-muted-foreground">{[n.source, etTime(n.created_at_source), (n.symbols ?? []).slice(0, 5).join(" ")].filter(Boolean).join(" · ")}</p>
            </li>
          ))}
        </ul>
      )}
    </Frame>
  );
}

function MoverTable({ rows, active }: { rows: Row[]; active?: boolean }) {
  return (
    <table className="w-full text-sm">
      <thead><tr className="text-left text-[11px] text-muted-foreground"><th className="py-1 font-medium">Symbol</th>{active ? <><th className="py-1 text-right font-medium">Volume</th><th className="py-1 text-right font-medium">Trades</th></> : <><th className="py-1 text-right font-medium">Price</th><th className="py-1 text-right font-medium">Change</th><th className="py-1 text-right font-medium">%</th></>}</tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.kind}-${r.rank}`} className="border-t">
            <td className="py-1.5 font-semibold">{r.symbol}</td>
            {active ? <><td className="num py-1.5 text-right">{compact(r.volume)}</td><td className="num py-1.5 text-right">{compact(r.trade_count)}</td></>
              : <><td className="num py-1.5 text-right">{money(r.price)}</td><td className={cn("num py-1.5 text-right", tone(r.change))}>{signed(r.change)}</td><td className={cn("num py-1.5 text-right", tone(r.percent_change))}>{signed(r.percent_change, "%")}</td></>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function Movers({ result }: { result: CardResult }) {
  const lists = [["gainers", "Gainers"], ["losers", "Losers"], ["most_actives", "Most active"]].map(([key, label]) => ({ key, label, rows: (result.data[key] ?? []) as Row[] })).filter((l) => l.rows.length);
  return (
    <Frame title="Winners and losers" result={result}>
      {!lists.length ? <p className="text-sm text-muted-foreground">Mover data is not available right now.</p> : (
        <Tabs defaultValue={lists[0].key}>
          <TabsList className="w-full">{lists.map((l) => <TabsTrigger key={l.key} value={l.key} className="flex-1">{l.label}</TabsTrigger>)}</TabsList>
          {lists.map((l) => <TabsContent key={l.key} value={l.key}><MoverTable rows={l.rows} active={l.key === "most_actives"} /></TabsContent>)}
        </Tabs>
      )}
    </Frame>
  );
}

function Events({ result }: { result: CardResult }) {
  const events: Row[] = result.data.events ?? [];
  return (
    <Frame title="Upcoming earnings and macro events" result={result}>
      {!events.length ? <p className="text-sm text-muted-foreground">Calendar data not available yet.</p> : (
        <ol className="flex flex-col gap-2">
          {events.map((e, i) => (
            <li key={`${e.event_date}-${e.title}-${i}`} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-sm">
              <span className="num text-xs text-muted-foreground">{e.event_date}{e.event_time ? ` ${e.event_time}` : ""}</span>
              <span className="min-w-0">
                <span className="font-medium">{e.event_type === "earnings" ? `${e.symbol} earnings` : e.title}</span>
                <span className="block text-[11px] text-muted-foreground">{[e.event_type === "earnings" && e.eps_estimated != null ? `EPS estimate ${Number(e.eps_estimated).toFixed(2)}` : null, e.event_type === "macro" && e.impact ? `Impact: ${e.impact}` : null].filter(Boolean).join(" · ")}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Frame>
  );
}

function Iv({ result }: { result: CardResult }) {
  const tickers: Row[] = (result.data.tickers ?? []).slice(0, 5), unavailable: string[] = result.data.unavailable ?? [], stock = stockFeedLabel(result.data.stock_feed);
  return (
    <Frame title="ATM implied volatility snapshot" result={result}>
      {tickers.length > 0 && (
        <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
          {tickers.map((t) => (
            <div key={t.symbol} className="rounded-md border bg-background p-2.5">
              <div className="flex items-baseline justify-between gap-2"><span className="font-semibold">{t.symbol}</span><span className="num text-lg font-semibold">{(Number(t.atm_iv) * 100).toFixed(1)}%</span></div>
              <dl className="mt-1 grid grid-cols-2 gap-x-2 text-[11px] text-muted-foreground">
                <dt>Underlying{stock && <span className="ml-1 rounded border px-1 text-[9px] uppercase tracking-wide">{stock}</span>}</dt><dd className="num text-right text-foreground">{money(t.underlying_price)}</dd>
                <dt>Expiration</dt><dd className="num text-right text-foreground">{t.expiration_date}</dd>
                <dt>ATM strike</dt><dd className="num text-right text-foreground">{money(t.atm_strike)}</dd>
              </dl>
              <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">{feedLabel(t.feed)}</p>
            </div>
          ))}
        </div>
      )}
      {unavailable.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Not available: {unavailable.join(", ")}</p>}
      <p className="mt-2 text-[11px] text-muted-foreground">At-the-money, nearest-expiration implied volatility snapshot. Not a 52-week IV rank.</p>
    </Frame>
  );
}

export function DeskCard({ result }: { result: CardResult }) {
  if (result.card_type === "news") return <News result={result} />;
  if (result.card_type === "movers") return <Movers result={result} />;
  if (result.card_type === "events") return <Events result={result} />;
  return <Iv result={result} />;
}
