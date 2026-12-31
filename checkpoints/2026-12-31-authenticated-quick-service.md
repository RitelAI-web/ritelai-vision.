# Checkpoint — 2026-12-31

## Scope
Repository only: `RitelAI-web/ritelai-vision.`. No ORBITRA, FlashSale, or Vercel changes.

## Changes
- Commit `82582dfb11389b8931173a55e2dd956d471a9f76`: passed the current Supabase session bearer token explicitly to the three browser `quick-service` calls for `market_calendar`, `check_news_access`, and `check_smc_access`.
- Commit `40c0dac656e129e4494698929b6bd7c68e427e8e`: added regression assertions requiring all three calls to forward the session token.

## Verification
- Pages workflow run `52965467857`: completed successfully; inline JavaScript validation and `node --test tests/*.test.mjs` passed; GitHub Pages deploy step passed.
- Android workflow run `52965467782`: completed successfully.
- Both successful runs are for commit `82582dfb11389b8931173a55e2dd956d471a9f76`, not the later test-only commit.
- Intended live URL: https://ritelai-web.github.io/ritelai-vision./
- Live URL verification was not confirmed; the page fetch returned an access error.
- CI for test-only commit `40c0dac656e129e4494698929b6bd7c68e427e8e` was not visible when checked. The added assertions have not yet been verified by CI.

## Remaining blockers / next steps
1. Confirm CI for `40c0dac656e129e4494698929b6bd7c68e427e8e`; trigger a supported workflow only if necessary.
2. Verify published page/build against the exact deployed SHA.
3. Continue diagnosing WAIT/no-data, timeframe feed freshness, signal lifecycle, and Owner dashboard consistency without fabricating entries.
4. Preserve schedule: XAUUSD Monday–Friday; BTCUSD Saturday–Sunday only.
5. Do not claim Android touch testing without a real Android/browser device.
