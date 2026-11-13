# W01 implementation verification R1 — 2026-11-13

## Verdict

**FAIL — W01 does not meet AC2's required 44×44px control target.**

The new W01 test correctly found and fixed the confirmed-calendar view switch,
but it does not cover the interactive FullCalendar toolbar in availability.
Those controls are the calendar's visible previous/next, today, and day/week
navigation, so they are not static decoration or an optional disabled state.

## Acceptance trace

| Criterion | Result | Evidence |
| --- | --- | --- |
| AC1 web-only flows and current-state actions | PASS evidence | The final W01 four-width file directly visits login/invitation, member/admin, availability, list/detail, join/leave, proposal, final vacancy, transfer, and publication fixtures. The current `web-acceptance.spec.ts` lists all four widths and uses real PostgreSQL fixtures. |
| AC2 required controls at 360/390/430/1280 | **FAIL** | Direct browser measurement below found all five FullCalendar availability toolbar controls below the 44×44px contract at every required width. The W01 helper measures selected app controls but omits `.availability-calendar button`. |
| AC3 failures, stale/empty/retry/draft states | PASS evidence | `web-coverage.md` connects the named existing games, recruitment, availability, proposal, calendar, identity, delivery, transfer, and D04 suites. Those suites are part of the fresh backend/browser test inventory. |
| AC4 SSR/client and design agreement | PASS evidence | `calendar.spec.ts` has a narrow console hydration regression; static type/lint/build, design sync, and production verification passed. The confirmed calendar now shows an equal-height status state before hydration rather than rendering FullCalendar on the server. |

## Fresh commands and results

- `TEST_DATABASE_URL=…[::1]:55433/game_schedule_test pnpm db:migrate:test` — passed with current migrations.
- `TEST_DATABASE_URL=… pnpm test -- --reporter=json` — **38 files / 293 tests passed** in 32.62s.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `python3 scripts/sync_design.py --check`, `git diff --check`, and `pnpm verify:production` — passed.
- `CI=true TEST_DATABASE_URL=… pnpm test:e2e -- --retries=0 --reporter=json` was started fresh by this verifier. The process completed, and Playwright's `test-results/.last-run.json` records `status: passed`, no failed tests. Its stdout JSON reporter was lost when the host tool session was interrupted; current `pnpm exec playwright test --list` reports **118 declared tests in 17 files**, but that list is not a substitute for a terminal count.
- A separate authenticated real-browser measurement used the authorized isolated fixture DB and local 3100 server. At 360, 390, 430, and 1280px, availability toolbar boxes were identical: previous 42×36, next 42×36, today 51.77×36, day 38.89×36, week 38.89×36 pixels. All violate one or both required 44px dimensions.

## Required repair and R2 proof

Set a 44px minimum inline and block size for the availability FullCalendar toolbar buttons, without changing its drag or direct-entry semantics. Extend the four-width W01 test to select those actual toolbar buttons, assert both dimensions and trial-click actionability. Re-run the focused availability/calendar and final W01 browser evidence, then use a fresh verifier R2. The full browser terminal-summary evidence should also be captured in a durable report or normal reporter output.

## Residual observations

The direct local Vite probe emitted `ResizeObserver loop completed with undelivered notifications` while FullCalendar mounted. It did not produce a test failure and the UI rendered; it remains a distinct development-warning observation, not evidence that the 44px defect is harmless.

No real Discord provider, device, or deployment validation was performed; those remain outside W01.
