# Checkpoint — 2026-12-30 19:17 WIB

## Scope
Only `RitelAI-web/ritelai-vision.`. No ORBITRA, FlashSale, Vercel, or external project changes.

## Fresh source evidence
- `supabase/functions/owner-virtual-tracker/index.ts` blob: `f006c82619476a61c5b26797da3495523adb00da`
- `tests/owner-virtual-tracker-concurrency.test.mjs` blob: `89e19fd06cb4b332a9884d4c923b89e4d727742e`
- `package.json` blob: `8c8b06116d680d4d2940ec20e6d6ee3946b8eb1c`
- Latest observed commit: `ef20ca3e6301d4a0c7c85efbd0c764c544afceae`

## Findings from current source
1. The published-FRESH setup path checks for active positions matching the same user, symbol and timeframe **and** a reason prefix `ZERO FLOATING · SETUP TRACKED%`.
2. The BiQuote live-entry path checks active positions for the same user, symbol and timeframe without that reason filter.
3. Both paths insert into `owner_virtual_positions` and treat PostgreSQL `23505` as a duplicate. This is only a reliable concurrency guard if a suitable unique constraint/index exists.
4. These read-before-insert queries are not atomic. The different predicates also mean they do not express one shared application-level identity rule.
5. Existing `tests/owner-virtual-tracker-concurrency.test.mjs` only tests candidate refresh compare-and-set behavior; it does not exercise concurrent position creation.
6. GitHub code search returned no indexed matches for `owner_virtual_positions` or `CREATE UNIQUE INDEX`; this is not evidence that the schema lacks an index. The deployed schema definition remains unavailable from repository search.
7. Scan schedule remains implemented by `scheduledPrioritySymbol()`: XAUUSD on WIB weekdays, BTCUSD on WIB Saturday/Sunday. No schedule code was changed.

## Verification in this run
- Current source files fetched successfully through the GitHub connector.
- GitHub Actions runs queried for HEAD `ef20ca3e6301d4a0c7c85efbd0c764c544afceae` with push event: none returned.
- Public web lookup attempted for the repository and GitHub Pages URL; both were inaccessible to the web viewer in this run.
- No local test runner/build environment was available through the connected GitHub operations.
- No runtime code changed; no test/build/deployment is claimed.

## Deployment evidence
- No new deployment run or URL verified for HEAD `ef20ca3e6301d4a0c7c85efbd0c764c544afceae`.
- Historical Pages #1237 and Android #791 remain tied to older commit `a337802295c4395048cc49d6bd9b805a60546fba`; they do not validate current HEAD.

## Blocker / next safe action
The exact unique constraint/index on `public.owner_virtual_positions` is still missing. Do not invent a unique key from the two query predicates. Obtain schema/migration evidence, define a shared identity invariant that preserves legitimately distinct positions, then add a real concurrent integration test for both creation paths. Only then change runtime insertion logic and run the repository's Node test suite plus required CI before any Pages deployment.
