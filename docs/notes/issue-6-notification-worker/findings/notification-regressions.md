# Notification regression evidence

## Added coverage

- `tests/notification-worker.test.ts` uses the dedicated PostgreSQL test database and a fixture-only notification handler to cover caller rollback and semantic uniqueness, unsupported kinds, lease recovery with stale-result fencing, readiness lifecycle, dynamic recipient nonce behavior, cycle limits, expiry, requeue eligibility, retry-deadline preservation (including a recipient change), abort fencing, and future handler cancel/defer transitions.
- Most notification lifecycle cases inject the `DiscordClient` transport as focused service-unit evidence. The slow-Steam AC5 integration case instead uses the real `createDiscordClient` and mocks only Discord HTTP responses.
- `tests/worker-concurrency.test.ts` covers `runWorker --once` scheduling, injected-loop signal forwarding, the default Steam-loop abortable sleep, and safe fixed worker diagnostics.

## Observed failure: retry deadline is overwritten

Command:

```sh
TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm exec vitest run tests/notification-worker.test.ts
```

Result before the service fix: 13 passing, 1 failing. A ready `retry_wait` job scheduled for `now() + 45 seconds` was changed to `now()` by `reevaluateReadiness`, although its resolved member, generation, and readiness were unchanged. This bypasses backoff/provider retry deadlines.

The final transition preserves `next_attempt_at` for ready retry jobs, including recipient/generation changes. A valid transition out of `paused_readiness` reactivates scheduling; changing a snapshot alone does not advance an existing retry deadline.

## Remaining worker-loop coupling check

`runWorker` forwards its shutdown signal to the injected Steam loop. The default Steam-loop wait now accepts the same signal and exits its wait when aborted.

## Final focused verification

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm exec vitest run tests/notification-worker.test.ts tests/worker-concurrency.test.ts` — 27 passed. The suite uses real PostgreSQL. The AC5 integration invokes the real Discord client with only provider HTTP mocked and `runWorker({ once: true })`; it holds actual Steam synchronization at its HTTP barrier while due-DM delivery records its first attempt within one minute.
- `pnpm typecheck` and `pnpm lint` — passed.
