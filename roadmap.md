# Signal Desk voice assistant
- [x] Step 1 — backend: market caches, four read-only tools, capped voice sessions, cached greeting; feature off for members.
- [x] Step 2 — persona wording, session settings, four tool schemas and tool-call sequencing in src/lib/voice-desk-session.ts. Live text-mode check against the provider: IV question called get_implied_volatility for SPY/QQQ/NVDA and returned the card data; "What should I buy today?" got the owner's redirect with no tool call.
- [x] Step 3 — docked orb (staff preview only while the switch is off), desk panel, four answer cards, once-per-sign-in greeting with cached audio, push-to-talk, hands-free, typed questions with a no-voice fallback, idle auto-sleep, page-close ending. Browser-checked signed in as the owner with a live voice session: typed IV question, advice redirect, movers, a spoken news question through push-to-talk, hands-free toggle, voice preview, auto-sleep and the 384px phone layout. Not checked: a real phone microphone/speaker, iOS Safari, hands-free conversation with real speech, hidden-tab and page-close endings, busy/quota messages on screen, wake phrase (not built).
- [ ] Step 4 — cost guards, telemetry, compliance copy — waits on the owner sending the step.
- [ ] Counsel, Alpaca data-rights and privacy-policy review before members get the desk — waits on the owner.

# Grok-gated bot engine
- [x] Stage 1 — seven paper/live-labelled tables, XAI_API_KEY and the deterministic risk guard.
- [x] Stage 2 — engine as app server code (no Edge Functions on this project): pre-market regime, 5-minute scan + risk guard + Grok gate + limit-order executor + position monitor, emergency flatten (engine positions only, owner-confirmed), post-close review; three App Workflows instead of pg_cron. Real grok-4.7 regime row written; simulated-broker tests cover single submission, limit-only entries, level-2 check, Grok failure, take-profit, daily-loss kill switch and scoped flatten. No real order has been placed by this engine.
- [ ] Publish so the schedules start, then run the workflow test runs from More > Workflows — waits on the owner.
- [ ] /bots controls for the new engine (settings, kill switch / emergency flatten button, signals, decisions, A/B and daily review) — not requested yet; flattenGrokBot server function is ready for the button.
- [ ] Daily rsi2 and donchian are stored as settings but not scanned intraday — needs a decision if they should trade.

# Terminal
- [x] Add protected layout-only Terminal, coordinated palette, More link, mobile panels and local command recall.
- [x] Verify signed-in desktop, 320px/390px phones, More link, unchanged five tabs, pinned command, history reload and signed-out protection; 254 tests pass. No data or order endpoints in this stage.
- [x] Stage 2 — pure command parser with tests, chart-range validation, Help examples, command history, function-key execution, active symbol and panel routing; no network or order calls.
- [x] Stage 3 — read-only Alpaca data for Q, DES, N, WEI (ETF proxies), MOST and CRYPTO; each panel keeps its last result and rows open a quote. Verified signed-in with real data on desktop, 390px and 320px; 296 tests pass. GET-only access, no order paths.
- [x] Stage 4 — GP candlestick chart with SMA 50/200, golden/death cross marks, volume pane, crosshair legend, timeframe/range chips limited to what the parser accepts, crypto pairs and a Trade desk link. Verified signed-in with real data on desktop, 390px and 320px; 1H 2Y reaches the present. Daily/weekly use the 15-minute-delayed consolidated tape with IEX fallback; intraday stays on IEX. No order paths.
- [x] Stage 5 FIL — authenticated SEC EDGAR filings with service-only ticker/submission caching, confirmed contact identity, throttled reads, 20 official links and ETF/crypto handling; FRED intentionally not connected.
- [ ] Stage 5 ECO — deferred when the owner chose filings only; requires a future FRED connection and separate approval.
- [x] Stage 6 BT — pure long-only daily backtester (SMA50_200, EMA9_20, RSI30_70, PRICE_SMA200) with next-open fills, adjustable fee and slippage on both sides, warm-up skip, 70/30 in-sample/out-of-sample split and buy & hold benchmark; results table with out-of-sample highlighted, warnings, equity curve with boundary line and fills. Verified signed-in with real SPY, NVDA, AAPL and BTC/USD history on desktop, 390px and 320px. Hypothetical results are never saved or shown in Performance or Signals; GET-only, no order paths.
- [x] Stage 7 — final verification: all 341 tests across 40 files and build checks pass. Signed-in command matrix, signed-out guard and 320px/390px/1440px layouts pass; real SPY buy & hold matches the source adjusted-close ratio including entry costs, and split bar counts sum to the full period. Scanner completes after Terminal requests without HTTP 429. Fixed Terminal bypass of the shared Scanner request budget and its delayed-SIP-state edge case; GET-only allowlist blocks orders, positions, accounts and options. Missing-connection views tested with injected responses without removing the owner's connection; ECO explicitly unavailable and no FRED key/code in Terminal. No features, trades or changes to bot math. Physical phone keyboard behavior and multi-user production load are not exercised; publish remains separate.

# Public automation guide
- [x] Add /automation with options, account control, API-key setup, paper/live limits, risk, permissions and current Alpaca sources.
- [x] Link public footer, automation pricing card and IWM rules; correct kill-switch explanation only. Existing /welcome redirect and member footer preserved.
- [x] Verified HTTP 200, links, sitemap date, metadata, phone/desktop layout and signed-in safety explanation; 234 tests passed, no trading controls activated. Publish required for the new page.
- [ ] Counsel review before marketing — requires qualified counsel approval.

# Remove IWM security allocation
- [x] Remove public/member allocation copy and savings display; retain clearly labeled journal-cash accounting only.
- [x] Remove winning-trade and scheduled security purchases, including resubmission of legacy allocation intents; preserve settled history and holdings. Checkpoint allocation writer retired; no legacy working allocation intents found.
- [x] Verify unchanged IWM rules, 234 regression tests and public/member screens on desktop/phone. Winning trades and legacy queues tested with injected broker, not real orders.
- [x] Publication requested for https://thesignalspot.com, separately from any future automation page; deployment completion and published-page readback are not yet verified.

# Apple sharing and remaining Lovable checks
- [x] Add and verify 4-second, 1200×630, silent H.264 homepage animation (227 KB) for Apple Messages; still-image previews remain elsewhere. Raw tags, asset HTTP 200 and browser playback passed; next publish required.
- [x] Confirm published Lovable badge is hidden and no pending Project monitoring findings exist; quick security scan has no new actionable findings.
- [x] Expanded source sweep covers public/member screens, auth, installation, notifications, billing and database functions; no additional promotional branding violations. Native Apple rendering, hosted email/Stripe branding and actual Firebase delivery remain unverified.
- [x] Deeper security review completed: five warnings reviewed and summarized (billing redirect, custom connection outbound requests, plan-status privacy, IWM/Pulse access revocation). Not changed during the narrowly scoped allocation removal.

# Public URL and sharing cleanup
- [x] Normalize raw Twitter titles and custom-domain share images; strategy, pricing and legal content preserved.
- [x] Keep / as the sole homepage; verified 301 redirects from /welcome, /pricing and /about, updated home links and sitemap inclusion.
- [x] Verified raw sharing tags, sitemap, mobile/desktop home links and 231 regression tests; publication requested at completion.

# Traffic, background notifications and customer admin
- [x] Public root returns complete offer HTML; signed-in Home moved to /dashboard and existing public URLs retained. Preview verified, publication pending.
- [ ] Background strategy-alert push implemented with owner-scoped devices, trigger queue and service-only leases; actual delivery waits on Firebase web-push connection, device permission and publication.
- [x] Protected customer-support and billing admin at /admin; owner role granted, customer list and saved/reloaded staff note verified; ordinary customer cannot read notes or grant roles. Stripe handles billing changes; broker secrets are never returned.
- [ ] Guide owner through creating Firebase project and entering credentials securely; no existing Firebase project, connection pending.
- [x] Public offer raw HTML, owner staff note save/reload, ordinary customer denial and pending push state verified; 224 tests passed. Publication and actual background delivery remain pending.

# The Signal Spot branding
- [x] Unify wordmark, public pages, account screens, page titles and device labels; preserve product names, pricing and trading behavior.
- [x] Verify public and owner-signed-in phone/desktop pages, navigation, filter reload, 320px layouts, metadata and home-screen name; 221 regression tests passed, no browser errors or orders placed. Publish needed for live branding.

# Launch audit adjustments
- [x] Add public legal/contact pages and a shared footer; require signup acknowledgment.
- [x] Correct marketing, brand, strategy parameters and custom-domain metadata without changing trading rules.
- [x] Harden new-password validation, extend sitemap and add legacy URL redirects.
- [x] Verify public desktop/mobile pages, signup safeguards and signed-in Alerts footer; 210 regression tests pass. Published legacy host redirects to the custom domain.
- [ ] Legal and automation-language approval — requires qualified counsel; draft disclosures are not a legal opinion.
- [ ] Hosted password-minimum and signup/email completion — hosted settings and a real confirmation/recovery round trip remain unverified; app validation enforces eight characters.

# Real strategy platform
- [x] Automatic SPY/IWM/QQQ plus daily verified top-ten Alpaca-tradable US market-cap scanning; owner-selected strategies and custom direction/symbol alerts. Saved AMD/NFLX selections read back after reload and restored; 14 targeted tests pass, desktop/mobile verified without orders. Published market-hours evaluation remains pending the next session.
- [x] Remove legacy picks, bundled backtests and scanner from customer screens and scheduled execution; retain deprecated database history, disable legacy signal orders.
- [x] Replace Home and Signals with owner-visible real IWM/Pulse triggers and execution statuses; managed read-only scanning every minute, opt-in browser notifications while open.
- [x] Replace the library with eleven executable strategies and actual trade performance; historical IWM account mode remains explicitly unrecorded.
- [x] Verify authenticated desktop/mobile screens, 52 real historical signals, options handoff, real balance/positions and performance; 200 tests passed and secured closed-market callback returned zero errors without orders.
- [ ] Published market-hours alert delivery — requires publishing and the next market session; background push and external webhook delivery remain unconnected.

# IWM 20-Min Window
- [x] Latest IWM overrides implemented separately from protected math: confirmed one-minute ATM cross entries, half rounded down at +35%, remaining +50%/first profitable reversal, -20% theoretical stop. Partial targets and weighted fill accounting persist; window/kill/market-close safeguards retained. Signed-in rules and settings verified; broker execution of the new policy still needs publishing and market-hours fills.
- [x] Runner: half at +35%, remainder rides until 8 EMA close break (no +50% cap); 20-min window filters entries only. Needs publish + market-hours fills.
- [x] Verified two automatic paper fills on Oct 27 in database and signed-in history (2:10 PM and 2:51 PM ET, total -$16). Added final-minute market liquidation and cancellation of late unfilled entries independent of quotes/bars; one-minute entry math and risk limits unchanged. 138 tests passed. Publish and next market-hours broker fills are required to verify the new exit deadline in operation; broker fill timing cannot be guaranteed.
- [x] Correct IWM signal candles to one minute: existing account already saved at 1; new-account default corrected, runtime and read-only verification use 1, settings prevent other intervals. Supplied math unchanged; 42 IWM tests passed and signed-in screen shows 1 min. Publish needed for updated runtime code; no orders placed.
- [x] Account access repair — explicit magic-link signup/login modes, owner-only customer profiles with lifecycle creation/backfill, Settings password setup email and current-password change, public recovery page; real profile save/reload and password-email request verified; 134 tests pass. Bot safeguards unchanged.
- [ ] Account email completion verification — requires a real customer's confirmation/recovery email link and chosen password; placeholder signup emails are rejected by hosted auth, so new signup confirmation and subsequent password login remain unverified. Publish is needed for the new reset page on the public app.
- [x] Refresh stale runner access binding; closed-market run processed the enabled account (1 user, 0 errors), saved a fresh heartbeat, and passed 35 IWM tests. Next published market-hours callback still needs verification.
- [x] Market-day check: runner ran every minute and found 7 setups but no exact 3rd-candle entry on the free IEX feed (full SIP data would have entered one PUT at 12:08 ET; real-time SIP needs a paid Alpaca data plan). Screen now shows window ranges and bar close times.
- [x] Enable Kevin's account opt-in and verify it persists after reopening; active weekday schedule and published callback present (401 without credentials).
- [x] Preserve supplied strategy and test its concrete rules.
- [x] Add user-owned strategy tables and atomic run locking.
- [x] Implement paper-only Alpaca scanning, fill reconciliation, exits, banking and reports.
- [x] Configure one-minute weekday schedule and verify real connected paper account, disabled defaults, saved $200 state, and rejected unauthenticated callbacks.
- [ ] Market-open quote and fill verification — waits for an open market; no real orders placed during testing.
- [ ] Discord notifications implemented — deferred at user's request; not a blocker.
- [x] Strategy screen and authenticated paper enable/settings controls; phone/desktop checks and saved settings verified.
- [x] Excel journal with date filter and mobile sharing; downloaded all five sheets with frozen headers. Native share handoff requires a supported phone.
- [x] Published scheduled callback is present and rejects unauthenticated requests (401); weekday one-minute managed schedule is active. Market-open execution remains to be verified.
- [x] Audit Fix B/C: broker position check, early-close entries, kill switch, $100 daily loss limit (default), 15s quote guard, run history, error log, Bot offline warning; 62 tests pass.
- [x] P1 — Five-tab shell, black/green/orange design, local market time, refresh gesture and button. All five destinations checked signed-in at phone size; desktop quotes and account loaded; IWM remains enabled; 62 tests pass. Existing routes retained; full destination screens follow in P2–P8.
- [x] P2 — Home paper portfolio chart, all seven periods, hover/slider scrubbing, day dollar/percent return, separate stock/options buying power, positions and editable live watchlist. Real account history and prices verified; add/reorder/remove saved and reopened, original watchlist restored; five-second foreground refresh and background pause verified; 67 tests pass. Account had no open positions, so populated position rendering remains unverified; no orders placed.
- [x] P3 — Explore active/tradable stock and company search, owner-local recent searches, real movers/most-active lists, picks and IWM status; quote pages with six periods, line/candle toggle, IEX stats/news, saved watchlist star and sticky Buy/Sell/options. Verified real AAPL/SPY/GOOG quotes, all periods and candle rendering, recent/empty search and add/remove persistence; AAPL Sell/options handoff retains symbol and side; original watchlist restored. 72 tests pass; no orders placed. Picks were empty; entitlement failure states not forced.
- [x] P4 — Stock ticket: shares or dollars, market/limit/stop/stop-limit, today or until canceled, extended hours; rules validated before sending (79 tests). Order status sheet with fill progress, timeline and cancel. No real order placed.
- [x] P5 — Options chain (calls/puts, expirations 60 days, strikes ±10%, bid/ask/delta, owned marker) and contract ticket: buy to open / sell to close only, limit day orders, price guard vs quote, held-qty and buying-power checks, bot contract protected. Order not placed (market closed).
- [x] P6 — Bots control center at /bots (tab repointed from /strategies): IWM bot card with PAPER ONLY badge, enabled toggle, health status (running/paused/offline/disabled), allocation (bankroll/balance/banked/trigger progress), daily loss limit, kill switch, needs-review confirm, run health from bot_runs/bot_errors, links to full IWM screen and strategy library. 97 tests pass; verified signed-in at phone size; paper-only preserved.
- [x] P7 — Activity page rebuilt: unified newest-first feed merging broker fills, app-sent orders and IWM bot entries/exits/banking, with All/Fills/Bot/Orders filters and CSV export; open positions and working orders kept with Close/Cancel; browser notification toggle for bot trades and banking (device-local, Discord still deferred). 102 tests pass; verified signed-in at phone size. Feed was empty (no fills yet), so populated rendering is covered by tests only; notification permission prompt not testable headless.
- [x] P8 web — Account profile, masked Alpaca paper account/options level, IWM kill confirmation, device notifications, disclosures and home-screen icons. Fresh password confirmation across Account/Bots/IWM; database rejects unconfirmed risk changes. Verified saved disclosure acceptance, incorrect-password rejection, canceled bot change, phone layout, icon delivery and sign-out at 15 minutes in background; 106 tests pass, no orders placed. Native delivery remains separate; no MFA/Face ID claim.
- [ ] P8 native iOS — Face ID, native push and App Store package require a separate supported native project, Mac/Xcode, Apple signing and physical-device testing. Delivery steps recorded in docs/iphone-delivery.md; not implemented or tested.
# Trade desk
- [x] ZIP bot implementation — nine separate configurable paper bots, disabled by default; IWM unchanged; owner-scoped settings/state, service-only leases, persisted order intents, paper broker checks, manual ownership protections, Activity events and managed minute schedule. 129 tests passed; signed-in catalog/settings and canceled password confirmation checked.
- [ ] ZIP bot live verification — successful create/edit/enable/remove needs the user's fresh password confirmation; no password available for automated checks. Actual paper fills need market hours and an opted-in configured bot. Published scheduled callback needs publishing. No new bots enabled or orders sent.
- [x] Manual Options follow the selected stock/ETF; verified live SPY and IWM contracts on the phone-sized page, with 38 tests passing and no orders placed.
- [x] Trade tab: stock/ETF and IWM option tickets, positions with Close (bot positions handed to bot), working/recent orders with Cancel. Page verified on phone; no test order placed.
