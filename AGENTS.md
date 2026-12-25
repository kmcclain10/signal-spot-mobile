<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- TypeScript runs with strict on but index-signature/unchecked-index/exact-optional flags off; trading payloads are loose JSON from brokers and the engine.
- Keep supplied IWM math isolated in src/lib/iwmWindowStrategy.ts; callers guard invalid or empty inputs without changing calculations.
- IWM runtime configuration overrides supplied defaults through a shared caller-side module so requested candle intervals never require changes to protected strategy math.
- Latest IWM entry/exit overrides live in a separate pure policy module; staged sell intents persist cumulative target quantities and actual fill proceeds so restarts and partial orders cannot duplicate profit-taking or distort final P&L.
- IWM callers persist entry-window liquidation deadlines, stop late entry intents, and request market liquidation in the final minute independently of quote/bar availability; broker reconciliation remains authoritative because fills cannot be guaranteed.
- IWM automation uses managed callbacks and service-only leases/checkpoints; persist option intents before submission to avoid duplicate exposure. Retired allocation intents are never submitted; banking remains cash-only journal accounting.
- IWM screen reads use authenticated query-backed server functions; subscribe to owner-filtered realtime changes and retain polling to detect stopped runners.
- IWM journal export is browser-only, paginates owner-visible rows and uses SheetJS table conversion plus ExcelJS formatting to retain frozen styled headers.
- Manual stock and option tickets share one selected underlying; pass it through quote and contract selection, while automated IWM callers keep the default underlying to preserve strategy behavior.
- IWM runs record bot_runs/bot_errors in a non-throwing finally block; monitoring writes must never interrupt order handling.
- The shared shell groups existing routes into five primary destinations and keeps Trade plus secondary pages accessible; UI redesign stages must reuse trading functions without changing broker or strategy behavior.
- Home portfolio reads use separate authenticated paper-only functions and foreground-aware queries; persist watchlist changes only to the owner's existing settings row, never fabricate missing broker prices or history.
- Explore uses authenticated read-only Alpaca asset and market functions; quote routes pass validated symbols and sides to the existing Trade desk, while market-wide screeners remain distinct from IEX quotes and unavailable data is explicitly labeled.
- Account sensitive updates are guarded by database triggers using verified password AMR timestamps; shared confirmation supplies fresh authentication across Account, Bots and IWM, without changing broker behavior.
- Customer profiles are owner-only lifecycle-created records; passwordless accounts set passwords through verified email recovery, while signed-in password changes supply the current password to preserve sensitive-action safeguards.
- The shared shell owns first-launch disclosure acceptance and background device sign-out; home-screen support is manifest-only with no offline caching of trading data or credentials.
- Additional Pulse bots use an isolated imported library and owner-wide service-only leases with write-before-submit intents; existing IWM math and execution remain independent to prevent strategy regressions.
- Manual broker mutations verify additional bot underlying ownership and bot order prefixes server-side; positions are flattened through bot controls to preserve execution accounting.
- Face ID unlock is a per-device local gate on the background lock only (no server credential); sensitive actions still need password confirmation because the database checks password authentication.
- Subscription tiers are enforced by a database trigger on bot enable plus webhook-driven bot shutdown; plan_grants gives complimentary access without Stripe so owners are never locked out.
- IWM and the Trade desk route to the owner-selected Alpaca account (iwm_strategy_settings.trading_env); a DB trigger blocks switching with open exposure, requires fresh password for live and resets the bankroll so paper balances never size real orders. Pulse, Home and Explore stay paper.

- Customer signals and performance read owner-scoped strategy alerts and actual IWM/Pulse fills; never use legacy picks or bundled backtests. Read-only alert evaluation reuses executable strategy math and must never submit broker orders.
- Alert universes use a persisted, daily refreshed US market-cap ranking filtered to Alpaca-tradable companies; batch bars by timeframe and keep owner alert preferences separate from execution settings so personal alerts never enable bots.
- Public audit copy uses a presentation-only strategy adapter resolved from scanner defaults; /automation is a public guide using PublicDocument, not member bot controls. Never change executable calculations to correct marketing parameters.
- The root owns the shared legal footer and URL fallbacks; router-normalized leaf heads emit raw Twitter text and custom-domain share images to avoid hosting double escapes. Only the homepage adds the asset-backed Apple preview video; editorial dates feed sitemap lastmod.
- Signup and password changes share pure validation; signup consent gates creation, while existing password sign-in stays unchanged.
- Reuse the shared Brand wordmark in public headers, sign-in and the app shell so sizing and identity stay consistent across screen sizes.
- Keep the public offer at / with SSR and member Home at /dashboard; protected loaders must remain under the managed auth gate.
- Customer admin handlers verify database roles before privileged reads; support notes are staff-only and billing changes stay in Stripe.
- Background alerts use owner-scoped FCM devices and a trigger-created service-only leased queue; messaging workers never cache trading pages.
- EMA scanner: pure math in ema-cross-scan.ts, batched/cached Alpaca downloads in ema-scan.server.ts; read-only, links to Trade via search.
- Grok engine: caps in risk-guard.ts; models only shrink/skip; Workflows; closes own trades only.
- Signal Desk: pure rules in voice-desk.ts, GET-only market reads and server-only session/quota routines in voice-desk.server.ts; a Workflow fills shared caches so tools never call vendors per question, and no code path can place orders.
