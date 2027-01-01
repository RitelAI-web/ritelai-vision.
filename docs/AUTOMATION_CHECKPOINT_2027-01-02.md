# RitelAI Chart Vision — Automation checkpoint

Updated: 2027-01-02 06:17 Asia/Jakarta

## Repository boundary
- Repository: `RitelAI-web/ritelai-vision.`
- Default branch: `main`
- No ORBITRA, FlashSale, or Vercel changes.

## Latest verified source checkpoint
- Latest commit created this run: `39859bc7bcb0c14f0e04ca03004bf9deb564c0f9`
- Earlier code commit in this run: `5db33100ca864555b00d844b5fc4290c17d97fe7`
- Earlier regression-test commit in this run: `e8a0b44f614facc6df46c5f56655c964e550d5bc`

## Files changed this run
- `index.html`: renamed the script IDs that collided with style IDs for Market workspace and Signal Desk. Static element-ID scan returned zero duplicate IDs.
- `tests/drawer-markup.test.mjs`: added a static duplicate-ID regression assertion, then corrected its regex so it actually matches HTML element IDs.

## Validation
- Static scan performed against the fetched default-branch HTML after the fix: zero duplicate statically declared element IDs.
- Test source inspected and corrected.
- `npm test`: NOT RUN in this environment; repository files are not mounted locally and the raw source URL could not be opened for container download.
- Build: NOT RUN.
- GitHub Actions workflow runs for the latest checked commits: no runs returned for the push event.
- GitHub Pages live deployment: NOT VERIFIED.
- Android physical-device/browser interaction: NOT TESTED.

## Blockers
- Need a runnable repository checkout or accessible CI run to execute the full test suite and build.
- Need an enabled GitHub Pages deployment workflow and a successful run for the exact source SHA.
- Need live URL content/commit verification after Pages deployment.
- Need Android browser/device regression evidence.

## Remaining work
- Run the full Node test suite and build; fix all failures.
- Audit runtime-generated duplicate IDs and duplicate panels/routes, not only static IDs.
- Verify owner-only backend/RLS authorization, lifecycle consistency, data-provider freshness, XAUUSD weekday/BTCUSD weekend scheduling, and payment/auth regression.
- Deploy Pages only after all required checks pass; verify exact SHA and URL.
- Build Android from the same source SHA and verify APK artifact.
- Do not notify completion until all acceptance criteria pass.
