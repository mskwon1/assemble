# T13 web implementation findings

## 2026-11-06 resumed implementation

- The detail route now offers a current host a participant-only transfer target selector, replacement explanation, no-candidate cancellation guidance, and a shared action lock while a transfer request is in flight.
- The independent response route follows the established root-level proposal-route convention and treats missing, forbidden, stale, processed, cancelled, left/rejoined, and fetch-failure outcomes as non-responsive states. It never substitutes a newer transfer ID.
- The home route now has a separately retriable incoming-transfer section. It is intentionally independent from availability/proposal request failures so one failing request list does not hide the others.
- Browser coverage is implemented and executed with real session, PostgreSQL, and server functions: request → home → response → new-host management → former-host leave, plus replacement/stale behavior.
- Static integration is now complete: the Vite build generated `src/routeTree.gen.ts` with the transfer route, and `pnpm typecheck` and `pnpm lint` pass. Their captured outputs are `/private/tmp/t13-web-typecheck.log` and `/private/tmp/t13-web-lint.log`.
- E2E database access now goes through `tests/e2e/test-database.ts`. It validates `TEST_DATABASE_URL` once through the existing test-only URL guard and otherwise retains the prior IPv4 default, allowing the isolated `[::1]:55433` database without weakening the guard.

## Browser evidence

- Focused real-session/server-function browser suite: `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test pnpm exec playwright test tests/e2e/host-transfer.spec.ts --reporter=list` → **8 passed**. Captured output: `/private/tmp/t13-web-focused-e2e.log`.
- The eight host-transfer cases cover request → home incoming card → keyboard accept → new-host controls → former-host leave; stale old-host management rejection; request replacement; target leave/rejoin; real host whole-cancel followed by target reload of the exact pending URL (cancelled/stale, no response controls, unchanged host); reject/processed link; forbidden outsider privacy; no-candidate cancellation guidance; request-side lost-response selected-target retention with exact retry and changed-target command; and a deliberately lost accept response whose two captured request payloads are identical while the DB has one response receipt and one set of host-change notices.
- Responsive evidence uses real 360×844 browser contexts: `findings/screenshots/request-360.png`, `response-360.png`, and `stale-error-360.png`. The response capture waits until the accept button is enabled and asserts Korean labels (`모집 중`, `조율 전`) rather than backend enum values.
- The prior date-dependent availability fixture was repaired to use the next real KST Monday/overnight range, retaining its behavior assertions without a browser-clock mock. Complete browser regression then passed: **85 passed**. Full output: `/private/tmp/t13-web-full-e2e.log`.

## Remaining gate

- Application and browser evidence is complete. The remaining project-level gate is the root-led independent verification and integration handoff; this record does not claim a commit, PR, merge, or provider delivery proof.
