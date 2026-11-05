# T12 backend test evidence

## Result

`tests/reschedule.integration.test.ts` and `tests/reschedule-races.integration.test.ts` now contain 17 targeted real-PostgreSQL tests, including the two original tests. The full backend suite passed with 182 tests in 25 files. This is +3 tests versus the earlier 179-test full-suite evidence, not “17 new tests.”

## Covered behavior

- Final/open replacement closes recruitment, preserves the old final proposal and votes, writes only the host agreement to the replacement, removes the old calendar entry, and creates a request for the remaining participant.
- The command rejects a non-host, non-offset timestamp, non-30-minute time, unchanged time, and a duration that runs beyond the period without changing the final pointer or proposal count.
- A past historical final start can be explicitly recovered to a new future proposal; historical availability is not treated as replacement consent.
- Replacement cancels all recoverable old `proposal-request.v1`, `event-confirmed.v1`, and `schedule-reminder.v1` rows (including leased rows, whose lease is cleared) while retaining delivered and terminal history.
- Exact successful replay returns the saved result; changed payload under the command ID fails. New unanimous agreement finalizes and writes new confirmations plus only future reminders.
- A forced failure during replacement request enqueue rolls back event pointer/phase/recruitment, old votes, old jobs, replacement proposal, and command receipt.
- The race suite uses two separate PostgreSQL transactions and asserts `pg_blocking_pids` before release for: final-refill then reschedule, reschedule then stale refill, and two reschedules. It verifies the winning current proposal, final active roster, and replacement votes/receipt.
- The notification worker dispatches stale old `proposal-request.v1`, `event-confirmed.v1`, and `schedule-reminder.v1` jobs after a completed reschedule with a real registry and transport; all handlers cancel without HTTP.
- A controlled clock checks `min(now + 24h, newStart)` on both branches and finalizer reminder boundaries at 26h, exactly 24h, and exactly 1h.
- New-proposal rejection enters a fresh draft-only availability round, retains an exact answer receipt, rejects stale mutations, and permits the original reschedule receipt to replay after the state advance. A prior final-refill participant has no submitted/draft availability in that new round.

## Commands and fresh output

```sh
TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test \
  pnpm exec vitest run tests/reschedule.integration.test.ts tests/reschedule-races.integration.test.ts
# 2 files passed, 17 tests passed

pnpm exec tsc --noEmit
pnpm exec oxlint --deny-warnings tests/reschedule.integration.test.ts tests/reschedule-races.integration.test.ts
# 0 warnings and 0 errors

TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test \
  pnpm exec vitest run --maxWorkers=1 --no-file-parallelism
# 25 files passed, 182 tests passed
```

The full run is intentionally serial because its integration files reset the shared isolated test database.

## Remaining coverage gaps

- The browser-owned stale-link, KST/UTC/LA, dialog keyboard, SSR/reload, and narrow viewport acceptance cases are covered by the separate web lane, not these backend tests.
