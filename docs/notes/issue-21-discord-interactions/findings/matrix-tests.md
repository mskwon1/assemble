# D01a resilience matrix tests — 2026-11-13

## Added coverage

`tests/discord-interactions-resilience.integration.test.ts` adds integration
observations that use a real PostgreSQL database once the isolated test database
lease is available.

| TEST-MATRIX row | Test | Observable result |
| --- | --- | --- |
| AC2 durable ACK | simultaneous exact deliveries | both deferred acknowledgements succeed; the unique inbox row is one |
| AC2 token lifetime | valid snowflake and invalid ID | stored expiry is creation time plus 15 minutes; non-snowflake is rejected |
| AC3 DM binding | consumed binding after receipt | worker executes no handler and records `invalid_binding` |
| AC3 DM binding | source message changes after receipt | worker executes no handler and records `invalid_binding` |
| AC2 restart/lease | committed receipt after simulated crash | recovered worker edits once and never reruns business work |
| AC2 worker recheck | stored guild scope changes after receipt | worker executes no handler and records `invalid_scope` |
| AC1 raw body bound | chunked 64 KiB-plus body | request is cancelled with 413 before signature or inbox persistence |
| AC2 durable ACK | slow chunked body | deadline returns 503, cancels source, and leaves no inbox row |
| AC2 durable ACK | sequential delayed database calls | exhausted total budget returns 503 without a late inbox commit |
| AC2 HTTP limits | hanging webhook | bounded timeout aborts and retries only the interaction receipt |
| AC2 HTTP limits | 429 with retry-after | interaction retry uses its own delay and leaves bot controls unchanged |
| AC2 HTTP limits | 401/404 | terminally fails only the interaction receipt and leaves bot controls unchanged |

The concurrency assertion uses two simultaneous signed calls for the same
interaction ID. The crash recovery assertion models the durable boundary by
leaving an expired lease with an existing receipt, rather than adding a timing
sleep between handler and delivery.

## Fresh static verification

- `pnpm typecheck` — passed.
- `pnpm lint` — passed.
- `pnpm vitest run tests/discord-interactions-http.test.ts tests/discord-interactions-worker.test.ts` — passed: 3/3.
  The test starts a fresh local Vite server on a temporary loopback port,
  verifies a raw signed PING through `/api/discord/interactions`, and observes
  `401` for a bad Ed25519 signature. The worker tests prove that a pending
  notification batch does not defer interaction polling, and a pending
  interaction batch does not defer notification polling in `once` mode. These
  tests use no database or provider request.

## Pending runtime evidence

The D01 executor currently holds the only approved test database/browser lease.
The resilience integration tests have not been run against PostgreSQL yet. On release, run:

```sh
TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' \
pnpm vitest run tests/discord-interactions.integration.test.ts \
  tests/discord-interactions-resilience.integration.test.ts tests/migrate.integration.test.ts
```

The executor added a bounded `webhookTimeoutMilliseconds` seam (production
default remains 30 seconds) and an optional webhook status result so the local
timeout and status branches can be observed without a 30-second test wait.

## Matrix-to-test mapping

| TEST-MATRIX contract | Test files |
| --- | --- |
| Raw signature, PING, bounded body, live HTTP route | `discord-interactions.integration`, `discord-interactions-http`, resilience chunked/slow-body tests |
| Configured scope and active actor | integration configured-actor test; resilience autocomplete active/unknown/inactive and stored-scope recheck |
| DM recipient/message/action validity | integration recipient/message test; resilience consumed, changed-message, and duplicate-source-message tests |
| Durable ACK and replay | integration lock/duplicate tests; resilience concurrent exact duplicate and sequential-deadline tests |
| Lease/restart/fencing | integration reclaim/concurrent/fenced-event tests; resilience committed receipt recovery and stale webhook completion race |
| Existing domain transaction | integration caller-owned event command rollback |
| Receipt delivery/HTTP limits | integration delivery retry; resilience timeout, 429, 401/404, AAD/key, expiry, and webhook PATCH payload tests |
| Token lifetime | integration expiry cleanup; resilience snowflake creation expiry and duplicate non-extension |
| Runtime loop isolation | `discord-interactions-worker` two once-mode pending-batch tests |
| Provider boundary | integration PostgreSQL/Ed25519 plus fresh Vite HTTP; actual Discord HTTPS remains D01b |

The source owner reported 28/28 targeted interaction/migration tests and
37 files/280 full tests before the final autocomplete and receipt guard changes.
Those are not the final evidence for this test slice. A fresh targeted and full
run is required after the source owner includes the newly added autocomplete,
duplicate-source-message, encryption, stale-webhook, and expiry cases.
