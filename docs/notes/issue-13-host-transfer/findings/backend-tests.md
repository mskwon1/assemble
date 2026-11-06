# T13 backend test findings — 2026-11-06

## Scope

Backend-owned real PostgreSQL test additions are:

- `tests/host-transfer.integration.test.ts` — command authority, exact receipts, stale and ACL behavior, five scheduling/recruitment shapes, rollback trigger.
- `tests/host-transfer-races.integration.test.ts` — forced event-lock races with separate PostgreSQL connections and `pg_blocking_pids` evidence.
- `tests/host-transfer-notifications.integration.test.ts` — real notification worker with an in-process Discord HTTP stub, transfer request/change fencing, and current-host re-resolution.

They exercise only the guarded test database URL selected by `databaseUrlFromEnvironment({ purpose: 'test' })`; no provider calls are made.

## Verification status

- The matrix ran only against a newly created isolated PostgreSQL database at `[::1]:55433`, with `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test`. The old IPv4 test database was not used.
- `pnpm exec vitest run tests/host-transfer.integration.test.ts tests/host-transfer-races.integration.test.ts tests/host-transfer-notifications.integration.test.ts` — **exit 0**, 3 files / 18 tests passed. Log: `/private/tmp/t13-backend-target-isolated-r3.log`.
- `pnpm exec vitest run tests/migrate.integration.test.ts` — **exit 0**, 1 file / 2 tests passed. Log: `/private/tmp/t13-backend-migrate-r1.log`.
- `pnpm exec vitest run` — **exit 0**, 29 files / 202 tests passed. Log: `/private/tmp/t13-backend-full-isolated-r2.log`.
- `pnpm run typecheck` — **exit 0**. Log: `/private/tmp/t13-backend-typecheck.log`.
- `pnpm run lint` — **exit 0**, 0 warnings / 0 errors. Log: `/private/tmp/t13-backend-lint.log`.

The first full run exposed `tests/migrate.integration.test.ts` as a stale fixture: its destructive reset did not drop `event_host_transfers` and it still expected nine migrations. The test was updated to drop the new table before its parent tables and assert ten journal rows; the focused migration test and full suite then passed.

## Current coverage intent

- Five shapes: uncoordinated/open, availability/closed, proposed/closed, final/closed, final/open preserve round/proposal IDs, proposal/response rows, participant version, and reminder rows; host is the only expected business-state change.
- Accept/leave and replacement/old-accept lock orders prove causal blocking before release, not merely concurrent promises.
- Request/accept rollback trigger cases prove no transfer row, host change, receipt, or transfer outbox rows leak.
- Worker assertions use `runNotificationBatch` and a local Discord-client stub, including stale-job HTTP-zero fencing and current-host recipient/generation re-resolution.
