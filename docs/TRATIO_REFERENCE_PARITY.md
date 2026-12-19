# RitelAI Chart Vision — Tratio Reference Parity

This document maps publicly observable product behavior on https://tratio.pro/ into an original RitelAI implementation plan. It is a product/behavior reference, not a copy of Tratio's source code, branding, private indicator, or proprietary server algorithms.

## Product boundary

- Keep RitelAI Chart Vision branding, orbital logo, current auth, subscription/payment flows, admin/owner boundaries, MT5 integrations, existing analysis, Zero Floating, and all current features.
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
- No existing RitelAI feature, payment/auth flow, logo, owner-only panel, MT5 workflow or Zero Floating behavior is lost.
- Signal scoring can be replayed from stored candle data and its rules are visible.
- All user-private data is isolated by authenticated user ID and verified with RLS tests.
- Web bundle and APK web assets are built from the same commit; artifact is downloaded and inspected; emulator/device test limitations are disclosed.
- Completion notification and final APK link are withheld until the full acceptance suite passes.
