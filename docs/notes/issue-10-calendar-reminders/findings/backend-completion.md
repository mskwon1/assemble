# Backend completion findings

## Observed implementation decisions

- The calendar query now maps its SQL projection through a concrete row type rather than an untyped result.
- The reminder handler requires the selected proposal to belong to the selected event. Its Korean copy identifies the configured reminder class (one day / one hour) and shows the exact KST interval, rather than claiming an elapsed retry is still exactly a fixed number of hours away.
- Schedule-reminder enqueue remains inside the proposal finalization transaction. A constrained test trigger proves an insert failure rolls back final event/proposal state, the agreeing vote, command receipt, reminder rows, and confirmation rows.

## Executed evidence

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@localhost:55433/game_schedule_test pnpm exec vitest run tests/calendar-reminders.integration.test.ts` — 4 passed.
- `pnpm typecheck` — passed.
- `pnpm lint` — passed with 0 warnings/errors.
- `git diff --check` — passed.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@localhost:55433/game_schedule_test pnpm test` — 21 files, 142 tests passed.

## Scope note

This is automatic local PostgreSQL and Discord-transport-stub evidence only. It does not claim the separate real-provider acceptance work.
