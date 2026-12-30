# Checkpoint — 2026-12-30 17:17 WIB

## Scope
Only `RitelAI-web/ritelai-vision.`. No ORBITRA, FlashSale, Vercel, or Supabase project mutations.

## Fresh lookup
- Current HEAD before this checkpoint: `81681341f0a04285d3f178e823cd5566afa648a6`.
- Latest Pages run: #1237, `52685546578`, success on `a337802295c4395048cc49d6bd9b805a60546fba`.
- Latest Android workflow: #791, `52685546491`, success on the same SHA.
- No newer application commit or deployment was found in the latest eight Actions runs.

## Source review
Files inspected:
- `supabase/functions/owner-virtual-tracker/index.ts`
- `tests/owner-virtual-tracker-concurrency.test.mjs`
- `supabase/migrations/202612190001_owner_virtual_signals_tp3.sql`
- `supabase/migrations/202612210003_owner_virtual_position_lifecycle_statuses.sql`
- `package.json`

Findings:
1. The FRESH-published-position path checks active rows with a reason prefix `ZERO FLOATING · SETUP TRACKED%`, then inserts.
2. The BiQuote live-position path checks active rows by user, symbol, timeframe and OPEN/TP1/TP2, then inserts. It handles PostgreSQL `23505` as a duplicate.
3. The two read-before-insert guards are not the same invariant. A concurrent scan/request can pass both reads before either insert is committed.
4. The existing test only checks a candidate-refresh lost-race pattern. It does not exercise the two position-creation paths against one shared database.
5. The migrations present in the repository's `supabase/migrations` directory do not include the base table creation or a visible unique index for `owner_virtual_positions`. Therefore the unique-index definition cannot be confirmed from these migrations alone. GitHub code search also returned no indexed match for the table/index DDL. This is an evidence gap, not proof that no index exists in the deployed database.
6. No runtime fix was made: changing dedupe semantics without the deployed index definition and a deterministic shared-store integration test could incorrectly merge intentionally distinct position types.
7. Symbol scheduling in the tracker remains Jakarta-local weekday XAUUSD / weekend BTCUSD.

## Tests, build, deployment
- No source or test files changed.
- No local test/build was run in this connector-only execution environment.
- No deployment was started.
- Existing successful workflow runs are historical evidence only and do not verify the current HEAD or physical Android touch behavior.

## Blocker / next step
Required evidence before a safe atomic dedupe fix:
- Actual `owner_virtual_positions` unique-index/constraint definition (migration or read-only schema inspection).
- Deterministic integration test invoking both creation paths concurrently against one shared database/mock transaction store.
Then add the narrowest unique invariant compatible with intended position semantics, test conflict handling for both routes, run `npm test` and relevant CI, and deploy only after all required checks pass.
