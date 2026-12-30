# Checkpoint — 2026-12-30 16:17 WIB

## Scope
Only `RitelAI-web/ritelai-vision.`. No ORBITRA, FlashSale, or Vercel changes.

## Fresh repository and workflow lookup
- Repository HEAD: `70f6d15eec17467482d82279fbf44d7010030ee6`.
- Latest implementation/test commits remain `0a1793dae44fd42b77496c49c16fda01a1bb22ea` and `a337802295c4395048cc49d6bd9b805a60546fba`.
- Pages #1237 (run `52685546578`) completed success on `a337802295c4395048cc49d6bd9b805a60546fba`.
- Android #791 (run `52685546491`) completed success on the same SHA.
- Pages #1236 and Android #790 also completed success on `0a1793dae44fd42b77496c49c16fda01a1bb22ea`.
- No newer application deployment was present in the current Actions run list.

## Source-level finding
Re-read `supabase/functions/owner-virtual-tracker/index.ts`, `tests/owner-virtual-tracker-concurrency.test.mjs`, and `package.json`.
- The published-FRESH tracking path checks for active positions with a reason prefix `ZERO FLOATING · SETUP TRACKED%`, then inserts.
- The BiQuote live path separately checks active positions by user, symbol, timeframe and statuses OPEN/TP1/TP2, then inserts with source `BiQuote live · Zero Floating ...`.
- Both paths use a read-before-insert guard. The BiQuote path treats PostgreSQL `23505` as a duplicate, but the tracking path uses a different filtered lookup. Concurrent requests can pass a pre-insert lookup unless a matching database unique constraint arbitrates them.
- The existing concurrency test is a narrow source-pattern test for candidate refresh and does not exercise both position-creation routes.
- This confirms a regression-coverage gap and a potential race, but does not prove production duplicates. A safe runtime fix requires confirming the deployed unique-index definition and whether both routes should intentionally merge or remain separate position types. No speculative runtime modification was made.
- Symbol schedule logic remains `scheduledPrioritySymbol()`: XAUUSD weekdays, BTCUSD weekends.

## Verification / deployment
- No source or test code changed in this run.
- Local test/build execution is unavailable in this GitHub-connector-only run.
- No new deployment was initiated.
- Existing workflow successes above are not evidence of Android physical-touch or authenticated live-feed acceptance.

## Blockers and next step
- Missing evidence: database unique-index definitions for `owner_virtual_positions` and a deterministic integration fixture capable of invoking both creation paths against one shared store.
- Next: inspect migrations/schema for unique indexes, then add an integration regression test that runs both creation routes concurrently. Change runtime only if the test demonstrates duplicate creation or a missing database invariant. Run the full Node test suite and relevant workflow before deploying.
