# T07a acceptance findings

## 2026-11-05 — concurrent create lock cycle

The real PostgreSQL acceptance test reproduces a deadlock when two create commands from the same active actor reuse one command ID. Both transactions acquire `members` with `FOR KEY SHARE` in the active-actor precheck. The receipt winner then requests `FOR UPDATE` through the Discord-readiness query, while the receipt loser waits for the winning transaction to finish its unique receipt insert. PostgreSQL aborts one transaction with `deadlock detected` instead of returning the stored receipt.

The backend corrected the readiness lock to cover the delivery-preference row rather than upgrading the member lock. The required behavior is now verified: both calls return the one stored result and exactly one event is created.

## Execution evidence

- Initial isolated run after a test-schema reset: 9 passed, 2 failed. One failure was this source deadlock; the other was a test-only nested DTO matcher, corrected before the next run.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm exec vitest run tests/recruitment.integration.test.ts` after the lock-order fix: 12 passed.
- The same isolated command after Korean notification/link and fail-closed configuration coverage: 13 passed. The real runner parsed `createDiscordClient` request-body `content`; availability verified the canonical origin, event/round URL, game name, and Korean text, while leave/cancel verified their canonical event links, Korean text, and departed display name. Missing, malformed, non-HTTP(S), and credential-bearing `BETTER_AUTH_URL` values each deferred as `configuration` without provider HTTP.
- The same isolated command after receipt replay past period expiry coverage: 14 passed. A Date-only fake clock advanced after a successful create; the identical command replayed its stored result and made no additional event, while a new command ID for that expired period failed without recording a receipt. Timers were restored in `finally`.
