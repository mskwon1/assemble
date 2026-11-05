# Backend boundary test completion

## Scope

The calendar-reminder integration suite now directly exercises the strict
schedule boundaries, recoverable-state cancellation, real worker delivery,
stale reminder rejection, and the transport/command lease fence.

## Adjacent consistency fix

`cancelRequests` in the proposal finalizer previously targeted every
non-delivered/non-cancelled request. That also overwrote `failed_terminal`
history. It now targets exactly the six recoverable states, matching the
schedule-reminder cancellation contract. The integration regression finalizes
a proposal with one terminal request and one recoverable request and verifies
that only the latter is cancelled.

## Static evidence

- `pnpm typecheck` — passed.
- `pnpm lint` — passed with 0 warnings/errors.
- `git diff --check` — passed.

## Runtime evidence

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@localhost:55433/game_schedule_test pnpm exec vitest run tests/calendar-reminders.integration.test.ts` — 1 file, 9 tests passed.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@localhost:55433/game_schedule_test pnpm test` — 21 files, 147 tests passed.

The first focused invocation did not reach the database because the sandbox
denied the local PostgreSQL socket. The permitted retry exposed a fixture-only
expectation that used a member id instead of the stored Discord subject; the
test now asserts the persisted subject and the focused suite passes.

The actual `leaveEvent` regression is included in the refreshed focused/full
evidence. It checks that leased and retrying reminders for the departed
participant are cancelled with the lease cleared, while another participant's
schedule and terminal history remain unchanged.
