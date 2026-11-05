# T11 deterministic PostgreSQL race coverage

## Scope

`tests/recruitment-reopen-races.integration.test.ts` owns the causal, transaction-level coverage for final-recruitment refill. It uses separate PostgreSQL connections and an explicit `SELECT ... FOR UPDATE` event lock. The first command runs through `EventCommandContext.client` inside the held transaction. The competing command runs through its own explicitly opened transaction; before releasing the holder, the test reads `pg_blocking_pids(contender_pid)` and requires the holder backend PID to be present. This proves that the contender reached PostgreSQL and is blocked on the event lock, without sleeps.

## Covered behavior

- A final last slot has one winner only; the persisted active roster, agree vote, and winning receipt agree.
- `acceptFinalTime` versus `closeEvent` and `cancelEvent` is exercised in both forced orders.  The returned terminal phase/recruitment state is asserted, as is the absence of a new participation/vote when the transition wins.
- A successful refill receipt replays its original result after a later manual close; the same command ID with a changed proposal payload is rejected.
- A trigger failure while inserting the refill confirmation rolls back event participant version/recruitment, current-proposal pointer, participation, vote, receipt, and all newly created jobs.  A pre-existing notification row, including retry counters and attempt timestamps, is byte-for-byte preserved through a JSON snapshot.  The schema has no separate notification-attempt history table.
- Final reopen, manual close, and refill preserve final proposal timestamps/status, original vote, calendar identity, and the old notification row.  The only new notification jobs identify the new participation.

## Source boundary checked

`acceptFinalTime`, `closeEvent`, and `cancelEvent` all enter through `lockedEvent` in `src/modules/events/service.ts`. `EventCommandContext.client` bypasses the command helper's owned transaction, so the test owns `BEGIN`/`COMMIT` to make the order deterministic. Every last-slot and close/cancel order case verifies the live contender-to-holder blocking relationship through `pg_blocking_pids` before releasing the holder.

## Verification

- Date: 2026-11-05.
- Static command: `pnpm exec tsc --noEmit && pnpm exec oxlint tests/recruitment-reopen-races.integration.test.ts && git diff --check`
- Static result: passed; TypeScript reported no diagnostics, oxlint reported 0 warnings/errors, and the diff check passed.
- Focused command: `TEST_DATABASE_URL=<local port-55433 test URL> pnpm exec vitest run tests/recruitment-reopen-races.integration.test.ts`
- Focused result: passed — 1 file, 8 tests.
- Full command: `TEST_DATABASE_URL=<local port-55433 test URL> pnpm test`
- Full result: passed — 23 files, 165 tests.

## Historical authoring note

Database execution was initially deferred while port 55433 was leased to the browser suite. The later focused and full runs above were performed after that lease was released; their results supersede the deferred status.
