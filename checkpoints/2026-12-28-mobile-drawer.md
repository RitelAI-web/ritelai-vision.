# Checkpoint — 2026-12-28 (Asia/Jakarta)

## Scope
Repository only: `RitelAI-web/ritelai-vision.`
No ORBITRA, FlashSale, or Vercel changes.

## Verified change
- Removed duplicate inline close handlers from the mobile navigation backdrop and drawer close button in `index.html`.
- The existing `public/ritelai-shell-v2.js` controller remains the single owner for those close actions.
- Updated `tests/mobile-shell.test.mjs` to assert the centralized handler contract.
- Added `tests/mobile-shell-regression.test.mjs` to guard against duplicate inline close handlers and regressions in drawer visibility, pointer access, and accessibility state.

## Commits
- `cb4111ec18d9b89f4d305485a44d651e87860d23` — add regression test (intermediate run correctly failed while old inline handlers remained).
- `d031fab19fa89ef3a5d7c291afff0a0ff5dcab71` — remove duplicate inline handlers (intermediate run exposed an existing test that still expected the old inline handler).
- `02dcffead3fabf2082c8caa0bdd901b5451864a8` — update the existing regression test to the single-owner event contract.

## Validation
- GitHub Pages workflow run: `52208533107` (run 1152).
- Inline JavaScript validation: passed.
- Mobile interaction regression suite: 165 passed, 0 failed.
- Pages artifact upload: passed.
- GitHub Pages deployment: passed; deployment reports `https://ritelai-web.github.io/ritelai-vision./`.
- No physical Android device/browser test was performed.
- A separate native Android APK workflow is outside this website fix and is not used as evidence of Android touch validation.

## Remaining verification
- The web preview tool could not independently open the Pages URL in this run. GitHub Actions reported the Pages deployment successful and returned the exact URL, but a manual rendered-page check is still outstanding.
- Continue next with a focused audit of Zero Floating card grouping/lifecycle and market-feed states; preserve the locked XAUUSD weekday / BTCUSD weekend schedule.
