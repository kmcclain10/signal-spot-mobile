import { Link, useRouterState } from '@tanstack/react-router';
import { SUPPORT_EMAIL, TIKTOK_HANDLE, TIKTOK_URL, X_HANDLE, X_URL } from '@/lib/public-content';

export function LegalLinks() {
  return <><Link to="/terms" className="text-primary underline">Terms</Link>, <Link to="/privacy" className="text-primary underline">Privacy Policy</Link>, and <Link to="/risk" className="text-primary underline">Risk disclosure</Link></>;
}
export function SiteFooter() {
  const memberPage = useRouterState({ select: s => s.matches.some(m => m.routeId === '/_authenticated') });
  return <footer className={`border-t border-border px-5 py-8 text-xs text-muted-foreground ${memberPage ? 'pb-28 lg:ml-60 lg:pb-8' : ''}`}>
    <div className="mx-auto max-w-5xl space-y-3">
      <p className="font-semibold text-foreground">The Signal Spot · © 2026</p>
      <p>The Signal Spot publishes rule-based options alerts on liquid US markets.</p>
      <nav aria-label="Company and legal" className="flex flex-wrap gap-x-5 gap-y-3"><Link to="/strategies">Strategies</Link>{!memberPage && <Link to="/automation">Automation</Link>}<Link to="/contact">Contact</Link><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link><Link to="/risk">Risk</Link></nav>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <a href={`mailto:${SUPPORT_EMAIL}`} className="underline">{SUPPORT_EMAIL}</a>
        <a href={X_URL} target="_blank" rel="noopener noreferrer" aria-label={`The Signal Spot on X, ${X_HANDLE}`} className="inline-flex items-center gap-2 hover:text-foreground">
          <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="currentColor" aria-hidden><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
          <span className="underline">{X_HANDLE}</span>
        </a>
        <a href={TIKTOK_URL} target="_blank" rel="noopener noreferrer" aria-label={`The Signal Spot on TikTok, ${TIKTOK_HANDLE}`} className="inline-flex items-center gap-2 hover:text-foreground">
          <svg viewBox="0 0 24 24" className="size-4 shrink-0" fill="currentColor" aria-hidden><path d="M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.49c-1.39.17-2.73-.11-4.03-.61-.86-.33-1.66-.79-2.41-1.32-.02 2.78.01 5.56-.01 8.34-.08 2.75-1.42 5.4-3.74 6.87-1.92 1.22-4.27 1.53-6.46 1.13-2.26-.4-4.36-1.76-5.55-3.75C.76 19.72.3 17.66.53 15.7c.24-2.13 1.32-4.12 3.05-5.41 1.72-1.29 3.96-1.85 6.07-1.58.01 1.53-.01 3.05.01 4.58-.64-.21-1.3-.32-1.98-.34-1.15-.03-2.3.37-3.17 1.19-1.03.96-1.54 2.36-1.42 3.72.1 1.25.75 2.45 1.77 3.19 1.14.84 2.64 1.09 4.02.86 1.22-.2 2.36-.88 3.03-1.93.51-.79.72-1.73.71-2.66C16.61 11.41 16.58 5.71 16.59.02c-1.35 0-2.69-.01-4.06 0z"/></svg>
          <span className="underline">{TIKTOK_HANDLE}</span>
        </a>
      </div>
      <p>Educational alerts, not financial advice. Past signals do not guarantee future results. Options trading involves substantial risk of loss.</p>
    </div>
  </footer>;
}