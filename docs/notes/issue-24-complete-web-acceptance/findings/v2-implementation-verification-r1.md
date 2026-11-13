# W01 implementation verification v2 R1 — 2026-11-13

## Verdict

**PASS — the resumed W01 repair meets the local automated acceptance gate.**

The earlier R1/R2 failures remain historical evidence. This is a new, independent
repair cycle: the 44px toolbar requirement and the real availability draft
move/resize/persist workflow now pass together without retries.

## Acceptance trace

| Criterion | Result | Fresh evidence |
| --- | --- | --- |
| AC1 web-only current-state flows | PASS | Full browser run completed all 118 declared tests, including recruitment, availability, proposal, final vacancy, reschedule, host transfer, calendar, and D04 publication paths. |
| AC2 four viewports, keyboard/manual time input, touch targets | PASS | `web-acceptance.spec.ts` measures actual previous/next/today/day/week toolbar controls at 360/390/430/1280px, trial-clicks enabled controls, and includes the keyboard/manual-input flow. The full run passed. |
| AC3 error, stale, retry and draft-state handling | PASS | The full browser run includes the existing identity, recruitment, availability, proposal, notification, transfer, and publication failure-state suites. The exact prior failure, select/move/resize/save of an availability draft, passed in that run. |
| AC4 client/server rendering and design agreement | PASS | `calendar.spec.ts` checks the delayed confirmed-calendar mount has no hydration mismatch; fresh typecheck, lint, build, production verification, and design sync all passed. Refreshed availability captures at 360px and 1280px show the toolbar, manual inputs, and action bar without horizontal overflow. |

## Fresh commands and results

- `TEST_DATABASE_URL=…@[::1]:55433/game_schedule_test pnpm exec vitest run tests/migrate.integration.test.ts` — **2/2 passed**. This first reset the only authorized test database to the W01 migration baseline.
- `TEST_DATABASE_URL=… pnpm test` — **38 files / 293 tests passed**. Durable log: `/private/tmp/w01-v2-verifier-backend.log`.
- `CI=true CAPTURE_UI_EVIDENCE=true TEST_DATABASE_URL=… PLAYWRIGHT_JSON_OUTPUT_NAME=/private/tmp/w01-v2-verifier-browser.json pnpm exec playwright test --retries=0 --reporter=line,json` — **118 expected / 0 unexpected / 0 skipped / 0 flaky** in 95.46 seconds. Durable log and JSON are `/private/tmp/w01-v2-verifier-browser.log` and `/private/tmp/w01-v2-verifier-browser.json`.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `python3 scripts/sync_design.py --check`, `git diff --check`, and `pnpm verify:production` — passed. Production verification created and stopped its local servers cleanly.

## Repair-specific evidence

- The broad 44px button rule was shown to break the FullCalendar drag interaction; the scoped toolbar-only candidate still failed at fixed height520 (27/28).
- `AvailabilityEditor` now uses FullCalendar's supported `headerToolbarClass`, restricts the target to toolbar buttons, and changes the configured height to528. The resulting focused drag test and availability/W01 acceptance run passed before this verifier's full regression.
- The preparation placeholder uses the matching 528px content and546px outer height. Current 360px and1280px captures are in `render-preview/availability-360.png` and `render-preview/availability-1280.png`.

## Residual observations

- The Vite development server logged `ResizeObserver loop completed with undelivered notifications` during FullCalendar rendering. It did not fail an assertion or alter the persisted draft result; it remains a development-warning follow-up rather than an acceptance failure.
- Physical devices, deployed service behavior, and actual Discord-provider validation remain outside W01's local acceptance boundary.
