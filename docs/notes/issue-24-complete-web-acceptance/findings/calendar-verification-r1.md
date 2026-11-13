# Calendar readiness verification R1 — 2026-11-13

## Verdict

- **PASS —** the 2026-11-13 bounded W01 test-reliability change replaces event-absence-driven month inference with an observed calendar-period transition. It does not complete W01 as a whole.

## Claim and acceptance criteria

The narrow change must (1) use the rendered calendar period and the target's
Korean-time month to choose direction, (2) prove a controlled initial
different-month path before navigating, (3) retain the existing event and
exact-range assertions, and (4) avoid arbitrary sleeps, timeout expansion, or
retry expansion.

## Evidence

- `tests/e2e/reschedule.spec.ts` — the regression fixes the page clock to the
  previous KST month before opening the calendar, waits for that rendered
  heading, then calls `moveCalendarToKstMonth`. The helper parses the rendered
  Korean title, compares normalized `Asia/Seoul` `YYYY-MM` keys, waits for the
  title to change after each navigation, and fails after 24 moves. The original
  game-name, exact-time-range, and non-empty assertions remain after navigation.
- `src/routes/calendar.tsx` — `datesSet` updates the same visible heading from
  FullCalendar's `info.view.title` and changes the loaded range, so the test
  observes the public period state rather than an incidental event query.
- `git diff --check` — passed.
- `pnpm typecheck` — passed.
- `pnpm lint` — passed with zero warnings/errors.
- `CI=true TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm exec playwright test tests/e2e/reschedule.spec.ts --grep 'host closes open recruitment' --retries=0 --reporter=line` — independently passed: 1/1 in 6.4s using the user-authorized isolated database and a fresh local server.
- `findings/calendar-readiness.md` — author-run evidence records the same
  changed test passing 10/10 repetitions with `--retries=0`, plus the related
  retry-free reschedule/calendar set passing 11/11.
- `lsof -nP -iTCP:3100 -sTCP:LISTEN` — no listener after verification; the DB
  and browser lease were returned.

## Gaps

- The controlled fixture exercises a prior-month to target-month transition.
  The helper also supports previous-direction movement and a month-boundary
  target by construction, but this narrow verification did not add a separate
  browser fixture for those paths.
- The original CI flake's root cause remains unproven. This change removes the
  ambiguous event-absence branch rather than claiming a root-cause fix.
- The finding's inferred-risk paragraph still says month-crossing browser
  evidence is unexecuted pending a DB lease, which conflicts with its later
  recorded 10-repeat browser run. The main owner should correct that stale
  sentence before commit; it does not change the code verdict.

## Risks

- The passing fresh run emitted `ECONNRESET`/`Failed to fetch` during test
  teardown. It did not fail an assertion and is recorded as an existing,
  separate runtime-warning investigation; this report does not classify it as
  fixed.
- W01's full AC1--AC4 browser/accessibility acceptance remains pending.
