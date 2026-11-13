# W01 implementation verification R2 — 2026-11-13

## Verdict

**FAIL — the repaired 44×44px toolbar contract is covered, but the fresh
integrated browser suite has a reproducible availability-draft failure.**

This is the second and final formal verification round.  W01 must not be
marked complete or merged from this worktree until the failure is diagnosed
and repaired under a new planning/implementation cycle.

## R1 repair verification

The R1 finding was real: FullCalendar's availability toolbar buttons did not
meet the 44×44px interaction contract.  The current CSS scopes the existing
`--size-touch-min` value to `.availability-calendar button`, which reaches the
actual FullCalendar v7 controls even though their generated classic-theme
classes do not match the earlier `.fc-button` selector.

`tests/e2e/web-acceptance.spec.ts` now directly selects previous, next,
today, day, and week controls at 360/390/430/1280px.  It measures both axes
for every control; range-edge navigation may be disabled but is still visible
and measured, while every enabled control receives a trial click.  The durable
author capture report `/private/tmp/w01-final-capture.json` records 21
expected, 0 unexpected, 0 skipped, and 0 flaky tests after that repair.

The fresh R2 full browser run also executed all 21 W01 acceptance tests
without a failure.  Thus the R1 44px defect is not the reason for this verdict.

## Fresh verification evidence

- `TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm db:migrate:test` — passed against only the authorized isolated PostgreSQL target.
- `TEST_DATABASE_URL=... pnpm test` — **38 files / 293 tests passed** in 30.68 seconds.  The normal output is preserved in `/private/tmp/w01-r2-backend.log`.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm verify:production`, `python3 scripts/sync_design.py --check`, and `git diff --check` — passed on the frozen source.  The production verification started and stopped both loopback servers cleanly.
- `CI=true PLAYWRIGHT_JSON_OUTPUT_NAME=/private/tmp/w01-r2-full.json TEST_DATABASE_URL=... pnpm exec playwright test --retries=0 --reporter=line,json` — **117 passed, 1 failed, 0 skipped, 0 flaky**.  Durable JSON and log are `/private/tmp/w01-r2-full.json` and `/private/tmp/w01-r2-full.log`; the command exited 1.
- The failed test is `tests/e2e/availability-calendar.spec.ts:90`, *the styled calendar selects, moves, resizes, and saves half-hour Korean-time drafts*.  After drag-moving a personal availability event then saving, its database range remained `{ startAt: 2099-11-02T07:00:00.000Z, endAt: 2099-11-02T08:30:00.000Z }` for the full 5-second poll.  This is a direct failure of the calendar interaction that AC1/AC2 depend on.
- A one-file retry with `--retries=0` produced the same failure: **6 passed, 1 failed, 0 flaky**, saved as `/private/tmp/w01-r2-availability-calendar.json`.  It establishes reproducibility in the current source/fixture, not merely a lost runner-output artifact.

## Acceptance trace

| Criterion | R2 result | Evidence |
| --- | --- | --- |
| AC1 web-only workflow | FAIL as a whole | The final draft move in the real availability command is not observed as persisted in fresh full and focused browser executions. |
| AC2 responsive, keyboard, manual input and target size | PASS evidence except for AC1 failure | The repaired W01 four-width tests pass in the full run, and the new actual FullCalendar toolbar assertions cover 44px dimensions and actionability. |
| AC3 failures, drafts, expiry, retry and stale state | PASS evidence except for calendar draft mutation | Existing mapped suites ran in the full browser command; the focused calendar draft mutation is the concrete remaining failure. |
| AC4 client/server and design evidence | PASS evidence | The confirmed-calendar hydration regression is present, static/build/production/design checks pass, and the 18 fixture-only previews exist. |

## Scope and residual evidence

- The source changed FullCalendar interaction dimensions, so the visual geometry may be relevant, but this verifier has not established causality.  The same test's failure may instead be an unresolved pre-existing drag simulation or application interaction defect.  The required follow-up is to reproduce against the appropriate baseline before assigning cause, then repair the actual behavior rather than weakening the persistence assertion.
- The full run emitted existing development `ResizeObserver loop completed with undelivered notifications`, plus expected test-induced connection-abort/fetch error logs.  They are not used to explain or excuse the failed assertion.
- Actual Discord/provider, physical-device, and deployment checks remain outside W01.
