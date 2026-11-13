# Calendar readiness finding — 2026-11-13

## Scope

This record covers the narrow W01 follow-up for the flaky calendar assertion in
`tests/e2e/reschedule.spec.ts`. It is not evidence that W01, its browser suite,
or the underlying application flow is complete.

## Observed CI evidence

- PR #44 CI job `42159356650` reported `reschedule.spec.ts:56` failing on its
  first attempt because `시간 변경 E2E 게임` was absent, then passing on retry
  (`91 passed, 1 flaky`).
- Before this change, the test waited for the loading panel to disappear, then
  treated absence of the event as proof that it should click `다음`.

## Inferred risk and bounded change

- The observed result does not prove whether the initial calendar data was late,
  the displayed period was not yet settled, or the event was in a different
  month. It does show that event absence conflated those distinct states.
- The test now waits for the calendar heading to expose a parseable displayed
  Korean year/month, derives the rescheduled instant's year/month in
  `Asia/Seoul`, and moves backward or forward from that displayed period.
- The test asserts that the displayed period is the target before retaining the
  existing event name, exact time-range, and non-empty assertions. It adds no
  sleep, timeout extension, or retry.
- Navigation has a 24-month guard solely to turn a non-updating calendar heading
  into a bounded diagnostic failure rather than an unbounded click loop. The
  fixture is normally in the current or adjacent month, so reaching that guard
  indicates an invalid displayed-period transition rather than an expected path.
- The same comparison works when the target crosses a calendar-month boundary;
  the executed controlled prior-month scenario below provides browser evidence
  for this transition. The existing
  reschedule regression now fixes the browser's JavaScript date to the prior
  KST month with Playwright `setFixedTime` before opening the calendar. It
  leaves timers running, proves that FullCalendar rendered that prior-month
  heading, then exercises the title-driven `다음` transition to the actual
  target month. It does not change seeded business dates or the database.

## Verification status

- `pnpm typecheck` passed after the test-only change.
- With `CI=true`, the approved IPv6-only
  `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test`,
  and `--retries=0`, the changed reschedule test passed 10/10 repetitions on a
  fresh Playwright web server:

  ```sh
  pnpm exec playwright test tests/e2e/reschedule.spec.ts \
    --grep 'host closes open recruitment' --retries=0 --repeat-each=10
  ```

- The controlled test path observed its required rendered transition: the
  calendar heading first matched the prior KST month selected with
  `setFixedTime`, then the title-driven helper selected the actual schedule
  month before the unchanged game-name and exact-range assertions passed.
- The related retry-free regression command passed all 11 tests (five
  reschedule and six calendar cases):

  ```sh
  pnpm exec playwright test tests/e2e/reschedule.spec.ts \
    tests/e2e/calendar.spec.ts --retries=0 --reporter=line
  ```

- That calendar set includes the existing controlled delayed earlier-response
  case. It holds the first calendar fetch while a newer range completes, then
  proves the stale response cannot replace the latest range. This is distinct
  from, and complements, this test's rendered-period readiness check.
- The successful browser output contained pre-existing-looking FullCalendar
  hydration mismatch warnings and occasional client `Failed to fetch` warnings
  during context/server teardown. Neither produced an assertion failure in the
  10-repeat run or the 11-test related suite; their root cause is not established
  by this narrow test-reliability change.
