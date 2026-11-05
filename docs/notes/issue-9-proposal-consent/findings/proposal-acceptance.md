# Proposal acceptance coverage

`tests/proposals.acceptance.integration.test.ts` adds direct real-PostgreSQL checks that were absent from the original proposal suite.

| Contract | Direct assertion |
| --- | --- |
| Deadline extension | Each recoverable request state snapshots and preserves state, cycle, next/first/last attempt times, exact lease token and lease expiry; only expiry changes. `cancelled/expired` alone becomes scheduled; delivered, terminal failure, and other cancellation remain terminal. |
| Deadline race | A response blocked on the event row is rejected once its proposal deadline passes before it obtains the lock. |
| Proposal boundaries | A departing participant first blocks the target common window with a conflicting submitted range; the same target succeeds only after departure. Non-host proposal, non-30-minute start, elapsed deadline, and deadline after the schedule start all fail. The existing proposal suite separately verifies draft-only reset and stale-link rejection after reject. |
| State races | Concurrent agree/reject/leave/cancel leave no more than one final proposal and no duplicate command receipts. |
| Receipts | Exact agree/reject replays survive later transitions; changed same-command payload fails. |
| Atomicity | Caller rollback removes proposal, host vote, outbox jobs, and receipt; proposal domain command makes no HTTP call. |
| Deferred delivery | A proposal request invalidated by reject is cancelled and never sent by the worker. |

The suite deliberately leaves browser route behavior to the web lane and schema/domain implementation to the backend lane. It should be run only under the assigned isolated test-DB lease.

## Verification

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm vitest run tests/proposals.acceptance.integration.test.ts` — 1 file, 7 tests passed after the exact state/lease snapshot and causal roster checks were added.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm test` — 19 files, 132 tests passed.
- `pnpm typecheck`, `pnpm lint`, and `git diff --check` — passed.
