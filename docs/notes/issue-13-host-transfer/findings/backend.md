# T13 backend implementation evidence

## Changed boundary

- `event_host_transfers` records the current target participation, request lifecycle, and one pending request per event.
- Transfer commands use the existing event lock and command receipt. Acceptance changes only `events.host_member_id`; it does not change the schedule, participant version, votes, deadline, or reminder rows.
- A leaving target cancels its pending transfer. Full event cancellation cancels every pending transfer. Recoverable request/change notifications are fenced while terminal history stays intact.
- The read model exposes a pending request only to the current host or stored target. Stale transfer details remain readable by the current host or exact stored target; former request senders have no access merely because they used to be host.
- `host-transfer-request.v1` and `host-changed.v1` are registered through the existing notification registry. Delivery re-resolves the current recipient, so the existing current-host leave notice uses the new host and its current delivery generation.

## Verification

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm db:migrate:test` — passed; `0009_host_transfers` applied.
- After the shared IPv4 test DB was rejected for its pre-existing row, a separate empty Docker database bound only to `[::1]:55433` was created and read-probed as `public_tables=0`. `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test pnpm db:migrate:test && TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test pnpm exec vitest run tests/host-transfer-smoke.integration.test.ts` — passed; 1 file and 2 tests.
- `pnpm exec oxlint --deny-warnings src/modules/events/transfers.ts src/modules/events/service.ts src/modules/events/notifications.ts src/modules/events/internal/transfer-transitions.server.ts src/server/transfers.functions.ts tests/host-transfer-smoke.integration.test.ts` — passed with 0 warnings and 0 errors.
- `git diff --check` — passed.

## Validation at backend handoff

At the backend handoff, the wider PostgreSQL matrix had not yet run. The approval reviewer rejected the original shared reset because the IPv4 test database contained an existing member row. No truncation ran on that database. The two smoke tests ran only after a separately proven empty IPv6 target was supplied.

Root follow-up: the separately authored full backend matrix later passed 29 files / 202 tests. Canonical aggregate results and the independent acceptance decision are recorded in `../VERIFICATION.md`.
