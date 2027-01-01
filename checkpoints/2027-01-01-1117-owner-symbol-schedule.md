# Checkpoint — 2027-01-01 11:17 WIB

## Scope
Only `RitelAI-web/ritelai-vision.` (repository name includes the trailing period). No ORBITRA, FlashSale, or Vercel changes.

## Finding
The owner tracker already selects the scan symbol through `scheduledPrioritySymbol()` using `Asia/Jakarta`, and the scan action consumes only that selected symbol. This invariant was not covered by a dedicated regression test.

## Change
Added `tests/owner-symbol-schedule.test.mjs` to execute the schedule function extracted from the production source and assert:
- Jakarta weekdays select XAUUSD.
- Jakarta Saturday and Sunday select BTCUSD.
- The scan action consumes only the calendar-selected symbol.

## Validation and deployment
The test is committed to main and is expected to run in the existing GitHub Pages and Android workflows. Deployment must be considered successful only after those workflow runs complete successfully. No production trading logic or schedule was changed.

## Blockers
No real Android device/browser is available for touch acceptance testing. Live market data and customer-side UI behavior remain unverified by this static regression test.

## Next
Review workflow results for this commit; then continue auditing Zero Floating grouping/lifecycle and feed freshness without changing the owner calendar.
