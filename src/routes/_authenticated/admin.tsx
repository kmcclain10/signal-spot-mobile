import {createFileRoute} from '@tanstack/react-router';
import {queryOptions,useSuspenseQuery,useQuery} from '@tanstack/react-query';
import {useState} from 'react';
import {ShieldCheck,Search,ChevronLeft,ChevronRight,ExternalLink,Save} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {getAdminAccess,getCustomers,getSupportNotes,addSupportNote,getFeaturedSignal,setFeaturedSignal} from '@/lib/admin.functions';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import {PLAYBOOK} from '@/lib/strategy-platform';
import {CORE_SCAN_SYMBOLS} from '@/lib/alert-preferences';
const access=queryOptions({queryKey:['admin-access'],queryFn:()=>getAdminAccess()});
export const Route=createFileRoute('/_authenticated/admin')({staticData:{sitemap:false},head:()=>({meta:[{title:'Customer support & billing | The Signal Spot'},{name:'description',content:'Protected customer support and subscription administration.'},{property:'og:title',content:'Customer support & billing | The Signal Spot'},{property:'og:description',content:'Protected staff customer support and billing.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),loader:({context})=>context.queryClient.ensureQueryData(access),component:Admin});
function Admin(){const {data:allowed}=useSuspenseQuery(access);if(!allowed)return <div role="alert"><h1 className="text-2xl font-semibold">Staff access required</h1><p className="mt-3 text-muted-foreground">Your account does not have administrator permission.</p></div>;return <Customers/>;}
function Customers(){
 const [page,setPage]=useState(1),[search,setSearch]=useState(''),[selected,setSelected]=useState<string|null>(null);
 const q=useQuery({queryKey:['admin-customers',page],queryFn:()=>getCustomers({data:{page}})});
 return <div className="space-y-6"><header className="flex flex-wrap items-center justify-between gap-3"><h1 className="flex items-center gap-2 text-2xl font-semibold"><ShieldCheck className="text-primary"/>Customer support & billing</h1><Button asChild variant="outline"><a href="https://dashboard.stripe.com/" target="_blank" rel="noopener noreferrer">Stripe billing<ExternalLink/></a></Button></header>
 <FeaturedSignal/>
 <div className="flex items-center gap-2"><Search className="size-4 text-muted-foreground"/><Input aria-label="Filter customers on this page" placeholder="Filter this page by name or email" value={search} onChange={e=>setSearch(e.target.value)}/></div>
 {q.isPending?<p role="status">Loading customers…</p>:q.error?<p role="alert">Could not load customers. <Button variant="link" onClick={()=>q.refetch()}>Retry</Button></p>:<div className="divide-y border-y">{q.data.customers.filter(c=>`${c.name} ${c.email}`.toLowerCase().includes(search.toLowerCase())).map(c=><article key={c.id} className="grid gap-3 py-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"><div className="min-w-0"><h2 className="font-semibold">{c.name||'Customer'}</h2><p className="break-all text-sm text-muted-foreground">{c.email}</p><p className="mt-1 text-xs text-muted-foreground">{c.confirmed?'Email confirmed':'Email confirmation pending'} · Joined {new Date(c.createdAt).toLocaleDateString()}</p></div><div className="space-y-1 text-sm">{c.grant&&<p className="text-primary">Complimentary {c.grant} access</p>}{c.subscriptions.length?c.subscriptions.map((s,i)=><p key={i}>{s.environment.toUpperCase()} · {s.status} · {s.price_id}{s.cancel_at_period_end?' · Cancels at period end':''}</p>):<p className="text-muted-foreground">No recorded subscription</p>}</div><Button variant="outline" onClick={()=>setSelected(selected===c.id?null:c.id)}>Support notes</Button>{selected===c.id&&<div className="md:col-span-3"><Notes customerId={c.id}/></div>}</article>)}</div>}
 <div className="flex items-center justify-between"><Button size="icon" variant="outline" aria-label="Previous customer page" disabled={page===1} onClick={()=>setPage(page-1)}><ChevronLeft/></Button><span className="text-sm">Page {page}</span><Button size="icon" variant="outline" aria-label="Next customer page" disabled={!q.data?.hasMore} onClick={()=>setPage(page+1)}><ChevronRight/></Button></div></div>;
}
function Notes({customerId}:{customerId:string}){const q=useQuery({queryKey:['support-notes',customerId],queryFn:()=>getSupportNotes({data:{customerId}})});const [body,setBody]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');return <div className="space-y-3 border-t pt-4"><Textarea aria-label="Internal support note" maxLength={4000} placeholder="Internal support note" value={body} onChange={e=>setBody(e.target.value)}/><Button disabled={busy||!body.trim()} onClick={async()=>{setBusy(true);try{await addSupportNote({data:{customerId,body}});setBody('');setMessage('Note saved');await q.refetch();}catch{setMessage('Could not save note');}finally{setBusy(false);}}}><Save/>Save note</Button>{message&&<p role="status">{message}</p>}{q.error&&<p role="alert">Could not load notes.</p>}{q.data?.map(n=><div key={n.id} className="border-t py-3"><p className="whitespace-pre-wrap break-words text-sm">{n.body}</p><p className="text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString()}</p></div>)}</div>;}

function FeaturedSignal(){
 const q=useQuery({queryKey:['admin-featured-signal'],queryFn:()=>getFeaturedSignal()});
 const [draft,setDraft]=useState<{strategyId:string;symbol:string}|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const value=draft??q.data;
 return <section className="space-y-3 rounded-lg border p-4" aria-labelledby="featured-signal-heading"><h2 id="featured-signal-heading" className="font-semibold">Free homepage signal</h2><p className="text-sm text-muted-foreground">Visitors see the day's first alert from this strategy and ticker for free. Change it to rotate the freebie.</p>
 {q.error?<p role="alert">Could not load the free signal.</p>:!value?<p role="status">Loading…</p>:<div className="flex flex-wrap items-center gap-3">
 <Select value={value.strategyId} onValueChange={strategyId=>setDraft({...value,strategyId})}><SelectTrigger aria-label="Free signal strategy" className="w-56"><SelectValue/></SelectTrigger><SelectContent>{PLAYBOOK.map(s=><SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select>
 <Select value={value.symbol} onValueChange={symbol=>setDraft({...value,symbol})}><SelectTrigger aria-label="Free signal ticker" className="w-28"><SelectValue/></SelectTrigger><SelectContent>{CORE_SCAN_SYMBOLS.map(s=><SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select>
 <Button disabled={busy||!draft} onClick={async()=>{if(!draft)return;setBusy(true);try{await setFeaturedSignal({data:draft});setDraft(null);setMessage('Free signal updated');await q.refetch();}catch{setMessage('Could not save the free signal');}finally{setBusy(false);}}}><Save/>Save</Button></div>}
 {message&&<p role="status" className="text-sm">{message}</p>}</section>;
}
