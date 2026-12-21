# RitelAI Chart Vision — Tratio Reference Parity

This document maps publicly observable product behavior on https://tratio.pro/ into an original RitelAI implementation plan. It is a product/behavior reference, not a copy of Tratio's source code, branding, private indicator, or proprietary server algorithms.

## Product boundary

- Keep the RitelAI Chart Vision product name, but replace the previous app logo. The new original RitelAI mark is a bold angular geometric monogram with a crisp white app-icon field and restrained dark/teal palette, taking the visual direction shown in the user's reference video; it must remain distinct and must not copy Tratio's exact proprietary T mark or assets. Apply it to web brand surfaces, favicon/PWA, Android launcher/adaptive icon and splash. Preserve current auth, subscription/payment flows, admin/owner boundaries, MT5 integrations, existing analysis, Zero Floating, and all current features.
- Deliver one shared web experience and Android Capacitor shell from the same web source and commit.
- Reuse the current RitelAI market/analysis engine where appropriate; do not replace it with static examples.
- Never label stale snapshots as live. Every market value and signal must show source and last-update time or an explicit unavailable state.
- User market schedule: XAUUSD is the weekday priority (Monday–Friday); BTCUSD is active for the user's preferred weekend workflow (Saturday–Sunday). Do not let BTC displace weekday XAUUSD priority.
- Preserve role-based access on the backend/RLS/Edge Functions; hiding a control in HTML is not authorization.

## Reference feature map and RitelAI behavior

### 1. Home / market outlook
- Dashboard summary: market connection/freshness, selected instrument, today's P/L and net pips, win rate, wins/losses/open setups, latest valid signal, next high-impact event.
- Daily outlook combines technical structure, macro/fundamental drivers, and geopolitical/risk context.
- Publish a directional bias, confidence with calibrated historical basis, invalidation level, and upside/downside targets.
- Every field must carry as-of time and provenance. If a component is unavailable, show unavailable rather than fabricated data.

### 2. Signal lifecycle
- Signal card includes instrument, side, setup timeframe, zone bounds, Entry 1, Main Entry, stop loss, TP1, TP2, rationale, created time, freshness, and lifecycle status.
- Lifecycle states: candidate → active → approaching → Entry 1 touched → main entry touched → TP1/TP2 hit OR invalidated/expired. Store every transition with timestamp and observed price.
- Evaluate stop loss using the setup timeframe's candle-close rule, not a transient wick, unless the RitelAI strategy explicitly defines a different risk rule.
- Deduplicate overlapping zones for the same instrument/timeframe/direction. Apply a configurable maximum-risk-distance filter; never silently discard a candidate.
- Track outcomes from immutable market candles/ticks and show the exact scoring rule. Never advertise a win rate until enough completed, verified signals exist.
- Keep signal records auditable; corrections must append an event rather than overwrite the historical outcome.

### 3. Live chart and zones
- Pair and timeframe selectors; chart provider/source status; zone overlays; nearest buy/sell zones; alerts.
- Support chart timeframes M1, M5, M15, M30, H1, H4, D1 where the feed supports them.
- Reuse RitelAI's SMC/market-structure engine: BOS, CHoCH, liquidity, order blocks, FVG, demand/supply, premium/discount, confluence and invalidation.
- Keep chart drawing, calculations, and signal records synchronized to the same instrument/timeframe candle series.
- Heatmap/indicator features must be marked unavailable until a real calculation and feed exist.

### 4. Trading tools
- Lot-size calculator: balance, risk %, instrument, stop distance, broker contract size, tick/pip value, resulting size and money at risk.
- Risk/reward planner: instrument, side, entry, stop, TP1, TP2, risk distance, reward distances and break-even win rate.
- Pip/tick value calculator: instrument, lot size, price move, broker contract specification and account currency.
- Contract specifications are broker-specific; require a selected/verified profile or label assumptions clearly.

### 5. Performance / statistics
- Filters: all time, today, yesterday, last 30 days, custom date range; use Asia/Jakarta for RitelAI display and retain UTC timestamps internally.
- Metrics: verified win rate, wins, losses, expired, net pips, profit factor, sample count, average win/loss.
- Break down by timeframe and trading session. Exclude open/unscored signals from win-rate denominator and disclose the rule.
- Do not show example or placeholder percentages as live performance.

### 6. Private trading journal
- Per-user private daily entries: date, opening/closing balance, P/L, trade count, wins/losses, emotion, notes.
- Calendar view, balance curve, monthly summaries, edit/delete own records only.
- Enforce user ownership in database policies and server-side queries.

### 7. News prediction and economic calendar
- Pre-release scenario with event, scheduled timestamp in Asia/Jakarta, consensus/previous/actual when available, directional scenarios for XAUUSD, confidence, invalidation/uncertainty and cited data.
- After release, record observed market reaction over a defined window and compare forecast with outcome.
- A quiet-market threshold may be configurable, but do not mark a forecast correct/incorrect without a measurable outcome.
- Show data source, release status, last synchronization and timezone. Never delay a scheduled actual-data update or invent an actual value.

### 8. Alerts and notifications
- User opt-in per event type and device; alert types include setup approaching, Entry 1, main entry, TP, SL/invalidation, and important news.
- Deduplicate delivery and persist send/receipt/error state. Respect active account entitlement and owner-only channels.
- Android push is only declared working after native token registration, backend send, permission handling and real-device receipt are verified. Web push is separately tested.

### 9. Indicators, academy, premium, account and settings
- Indicator catalogue with calculation definition, timeframe, inputs, chart example, limitations and access level.
- Academy content with beginner guides, risk management, news reading and strategy examples.
- Keep RitelAI's existing subscription and payment model; do not copy Tratio's broker-partner access model.
- Email/Google auth, account status, trial/entitlement state, settings for theme, motion, trading style and notifications.
- Owner/admin approval and customer management stay protected by server authorization and database policies.

## Delivery order

1. Inventory current RitelAI sections, functions, database tables, edge functions, entitlements and tests. Mark each reference capability as existing / partial / missing / blocked.
2. Implement the shared dashboard, signal lifecycle and signal history without removing existing RitelAI workspaces.
3. Implement chart/zone synchronization and the trading calculators with broker-aware contract metadata.
4. Implement auditable stats and private journal.
5. Implement pre-news forecast + post-release verification and calendar synchronization.
6. Implement alert subscriptions and verify web/native delivery separately.
7. Complete academy, indicator catalogue, settings, entitlement and owner/admin polish.
8. Run regression, security/RLS, data freshness, responsive web, Android build parity and real-device tests. Deploy only the tested commit.

## Acceptance rules

- No dead buttons, fake live labels, fabricated prices, sample win rates, fake confidence percentages, or placeholder success states.
- Every action is reachable from desktop navigation and Android navigation; route and back behavior are tested.
- No existing RitelAI feature, payment/auth flow, owner-only panel, MT5 workflow or Zero Floating behavior is lost. The previous app logo is intentionally replaced with the new original RitelAI identity; the product name remains RitelAI Chart Vision.
- Signal scoring can be replayed from stored candle data and its rules are visible.
- All user-private data is isolated by authenticated user ID and verified with RLS tests.
- Web bundle and APK web assets are built from the same commit; artifact is downloaded and inspected; emulator/device test limitations are disclosed.
- Completion notification and final APK link are withheld until the full acceptance suite passes.


## Implementation status snapshot — 19 December 2026

Status is evidence-based and intentionally conservative. A successful APK build is not evidence of complete feature parity.

| Capability | Status | Evidence / next proof |
|---|---|---|
| Original RitelAI app mark replacement | partial | `assets/ritelai-app-icon.svg` updated; Android/PWA PNG and launcher assets must be regenerated by the APK workflow and visually inspected. |
| Shared web source in Android shell | implemented | `capacitor.config.ts`, `.github/workflows/android-apk.yml`; APK packaging verification passed on commit `680dcb4`. |
| Technical indicators and structure primitives | partial | `src/market/technical-engine.mjs`; end-to-end rendering and lifecycle coverage still required. |
| Feed freshness / closed-market gating | partial | Technical engine and prior regression tests; provider-by-provider live feed verification remains. |
| Market outlook with sourced technical + macro + geopolitical inputs | partial | Must prove live providers, timestamps, provenance, invalidation and measured confidence. |
| Signal lifecycle and immutable outcomes | partial | Existing market engine and signal flows need full replayable lifecycle tests. |
| Live chart and zone overlays synchronized to candles | partial | Existing chart/provider integrations; verify every timeframe and overlay against the same candle source. |
| Broker-aware lot, pip and risk/reward calculators | partial | UI/reference scope exists; broker contract metadata and numeric test coverage required. |
| Verified performance statistics | partial | Must prove stats derive only from closed, auditable outcomes; placeholders must not be presented as live. |
| Private trading journal with RLS | partial | Existing account/database work; verify ownership isolation with authenticated multi-user tests. |
| News calendar, pre-release forecast and post-release scoring | partial | Existing news-history/push functions; provider freshness and actual-time delivery need verification. |
| Device push notifications | partial | Backend dispatch exists; native token registration and real-device receipt not yet evidenced. |
| Academy, indicator catalogue, settings and help | partial | Public/reference structure mapped; complete working content and navigation still need QA. |
| Google/email auth, membership and owner/MT5 controls | partial | Existing flows must pass regression and server-side authorization tests. |

### Immediate acceptance blockers
1. Generate and inspect Android launcher/adaptive icon, splash and PWA PNG from the new SVG; verify no old logo remains.
2. Run the latest regression suite and test the previously reported +, Market and Insight controls on Android.
3. Verify signal lifecycle, chart-zone synchronization, stats, journal RLS, news timing and push delivery against real provider/device data.
4. Confirm the deployed website and downloadable APK are built from the same tested commit.


### User video reference clarification (19 December 2026)
The user supplied a screen recording showing the intended Tratio direction: white/light page canvas, compact floating white navigation bar, dark angular geometric monogram centered in the hero, large confident typography, teal accents, generous whitespace, and clean card surfaces. The first chart-signal app icon concept was not aligned and has been superseded by a geometric monogram direction. Remaining work: refine the original RitelAI monogram to a distinctive RitelAI mark (not a direct Tratio T copy), apply a consistent light design system across all screens, and verify actual app launcher/splash/web rendering.


## Public competitor research update — 21 December 2026

Reviewed the public Tratio Pro website and its published product/FAQ content. The strongest observable product patterns worth learning from are:

- A complete signal card: direction, zone, Entry 1, Main Entry, stop, TP1, TP2 and a concise reason.
- A market outlook that separates technical, macro/fundamental and geopolitical context, then states bias, confidence, invalidation and targets.
- A live chart with timeframe selection, visible zones, nearest buy/sell zone summaries and phone alerts.
- A clear alert lifecycle: approaching zone, Entry 1, main entry, target and stop/invalidation.
- A compact tool suite: lot size, risk/reward and pip value.
- Performance summaries by outcome, timeframe and session, plus a private daily trading diary.
- News/calendar and pre-release gold scenarios with post-release review.
- Academy, indicator catalogue, account/help/settings and a simple mobile navigation pattern.

### RitelAI differentiation — do not copy limitations

The public Tratio page also exposes example or placeholder content in parts of its outlook, signals, stats, news and indicator areas, and labels its heatmap as upcoming. RitelAI should outperform by enforcing the existing acceptance rules:

1. Never publish example levels, fabricated signal counts, sample win rates or placeholder confidence as live data.
2. Show candle/feed source, freshness and last-update timestamp on each market panel.
3. Make signal history replayable from immutable candles, with every lifecycle transition timestamped and reasoned.
4. Use a visible, consistent result policy for TP, SL, expiry, partial outcomes and same-candle ambiguity; do not silently rewrite past results.
5. Use Asia/Jakarta for displayed event times and performance filters.
6. Use broker-specific contract/tick metadata in calculators, or explicitly label assumptions.
7. Provide owner-only Zero Floating controls and notifications with server-side authorization, plus separate user opt-in for ordinary alerts.
8. Keep the entire active analysis instrument fixed to XAUUSD as currently requested; do not reintroduce crypto pairs into the active analysis workflow.

This is a public product-behavior study, not an assertion about Tratio's private algorithms or source code. Implement original RitelAI logic and design only.
