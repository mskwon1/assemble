# D04 recovery-worker regression evidence

- **Scope:** `tests/discord-events-worker.integration.test.ts` recovery regressions for the engine-review findings.
- **Database:** task-created isolated PostgreSQL test DB only: `[::1]:55433/game_schedule_test`.
- **External boundary:** controlled `DiscordScheduledEventClient` fake; no Discord request was sent.

## Cases added

1. Delayed reconcile preserves a current `R1` primary, persists delayed `R2` receipt, and queues target-specific cleanup.
2. Restore receives a current-state change after GET (cancel, reschedule, or publication disable) and issues zero PATCHes; direct restore on absent/disabled binding is rejected by the service.
3. Adopt against a cancelled or disabled (`desired_state='absent'`) binding preserves absence and queues cleanup for the supplied remote ID.
4. Response-loss recreate records the operator release audit, authorizes one new POST, and preserves/cleans a late old receipt.
5. Global 429 is checked for create, reconcile, inspect, restore, adopt, and cleanup: each writes shared provider control, enters `retry`, makes no immediate call, and runs again after the controlled cooldown.
6. A stale inspect 404 cannot delete a rebound current primary; its `not-found` receipt remains durable.
7. Reclaimed-lease responses for inspect, restore, and adopt preserve receipts without changing the current binding. Bot identity 5xx is bounded at six attempts. Terminal cleanup of an orphan target cannot change a different live primary.

## Execution

Command:

```sh
TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm exec vitest run tests/discord-events-worker.integration.test.ts
```

Fresh result (2026-11-06): **1 test file passed; 22 tests passed; 0 failed** in 1.92s.

## Investigation notes

The first executable draft exposed two actual source gaps: stale inspect result receipt persistence and identity-lookup 5xx retry budgeting. They were reported to the worker source owner. The final run above is against the current shared source after those corrections.

Earlier remaining failures were test-fixture defects, corrected before the final run: the provider-control fixture row was absent after reset; the remote fixture's expected description/location did not match the binding payload; and one prepared query combined multiple SQL statements.
