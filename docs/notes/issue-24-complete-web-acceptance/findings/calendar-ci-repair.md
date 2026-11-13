# PR #45 CI repair — 2026-11-13

## Observed failures

- The common-window regression seeded November 2026 availability. `commonAvailabilityWindows` first clamps each submitted range's start to the current half-hour (`new Date(Math.max(range.startAt.getTime(), now.getTime()))`), so every past range was removed before the route passed `commonWindows` to FullCalendar. The old fixture was time-dependent domain data rather than the component being unable to render common windows.
- Availability pages also emitted React hydration errors. FullCalendar formatted its server-rendered Korean month range without spaces around `~`, while Chromium rendered spaces. The host deadline dialog separately rendered a `Date.now()`-derived `min` value during SSR and hydration.

## Repair

- The availability-calendar fixture now uses a future 2099 KST week. Its half-hour assertion uses PostgreSQL `bigint`, because a 2099 Unix epoch exceeds `integer`.
- `AvailabilityEditor` renders a fixed-height, accessible loading status on the server and on the browser's first render. It mounts FullCalendar only after the client effect runs, so the browser alone formats the calendar title. Manual range controls and the server-provided draft/state continue to render while the calendar initializes.
- The deadline dialog's time-dependent `min` begins unset on the server and first client render, then receives the client time after hydration. It therefore does not serialize two different minute values.
- The common-window test asserts the calendar leaves its loading state and records any React hydration failure as a test failure.
- The calendar-ready lifecycle reruns the responsive view and focused-range synchronization after FullCalendar mounts. The route initializes `focusedRange` as `undefined` and only sets it from an already-mounted common-window button, so there is no production initial-prop path to add a synthetic browser harness for; retaining `calendarReady` in that effect nevertheless protects the component contract if an initial range is introduced later.

## Verification

- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm verify:production`, `python3 scripts/sync_design.py --check`, and `git diff --check` passed after the calendar-ready lifecycle repair.
- `CI=true TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm exec playwright test tests/e2e/availability-calendar.spec.ts tests/e2e/availability-acceptance.spec.ts tests/e2e/calendar.spec.ts tests/e2e/reschedule.spec.ts --retries=0 --reporter=line` passed: 29/29 in 28.4 seconds, including fresh 360px, 390px, and 430px day-view loads and the 1280px week-view load.
- The run still emitted ResizeObserver and request-teardown warnings. The availability hydration assertion observed no matching error; unrelated confirmed-calendar tests still logged FullCalendar's current-date attribute hydration warning. Those warnings were not asserted failures and are not claimed fixed by this repair.
