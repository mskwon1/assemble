# D01a implementation verification R2 — 2026-11-13

## Verdict

**PASS — D01a satisfies the local receiver contract.**

R1's acknowledgement-deadline defects are repaired and directly covered with
real PostgreSQL locks. This verdict covers D01a only. D01b, the real Discord
HTTPS/provider trial, remains intentionally unexecuted.

## Acceptance evidence

| Acceptance area | Result | Direct evidence |
| --- | --- | --- |
| Raw signature, size/freshness, PING, route | PASS | `verifyDiscordSignature` signs the original timestamp-plus-byte payload and `readBoundedBody` caps input at 64 KiB before parsing. The HTTP-route test remains in the focused run. |
| Application, guild/channel, active-member and DM recipient/message scope | PASS | The ingress and worker revalidate scope and active membership; DM bindings include actor, expiry and source-message checks in `src/modules/discord/interactions.server.ts:212-245` and `317-335`. Focused tests include altered actor/scope/message and inactive/expired binding cases. |
| Durable inbox, replay binding, token protection | PASS | The unique inbox record is written before type-5 acknowledgement; digest binds actor/scope/message/payload; AES-GCM uses application/interaction AAD; interaction snowflake determines a non-extendable 15-minute expiry. Existing integration and resilience cases passed fresh. |
| Whole acknowledgement deadline | PASS | One monotonic deadline starts before reading the body. Pool acquisition uses its remaining response budget (`248-268`). `transaction_timeout`, `lock_timeout`, and `statement_timeout` are set from the remaining transaction deadline (`190-205`), and the response deadline is checked before commit. A transaction-timeout fatal connection is observed and discarded with `release(error)`, so a terminated backend is not returned to the pool. |
| Deadline regressions, including R1 gaps | PASS | `tests/discord-interactions-deadline.integration.test.ts` uses a 250 ms budget plus a documented 100 ms scheduler tolerance: normal commit, delayed signed body plus member lock, cumulative member/inbox locks, autocomplete lock, and refused connection. The lock tests assert `503` inside the bound and no post-release late commit. Focused real-PG run passed. |
| Worker, atomic business receipt, recovery and delivery isolation | PASS | The worker claims at most five jobs under a 60-second lease, caps attempts at six, revalidates live actor/scope/binding, commits receipt with a lease CAS, and delivers through the isolated interaction webhook. Fresh focused tests cover receipt recovery, atomic rollback/fencing, 429 retry and 401/404 isolation. Worker starts interaction polling independently at `src/worker/index.ts:55-97`. |
| Build/server boundary | PASS | The generated route invokes the server-only receiver module; typecheck, lint, build, production verification and whitespace diff check passed fresh. The production command started and stopped two loopback servers cleanly. |

## Fresh commands and results

- `TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm db:migrate:test` — passed; migrations including 0012 and 0013 applied in the authorized isolated test database.
- `TEST_DATABASE_URL=... pnpm vitest run --reporter=json tests/discord-interactions-deadline.integration.test.ts tests/discord-interactions.integration.test.ts tests/discord-interactions-resilience.integration.test.ts tests/discord-interactions-http.test.ts tests/discord-interactions-worker.test.ts` — **10 suites / 40 tests passed**. Vitest's JSON artifact is configured by the repository to contain only the interaction test results; the process exited zero.
- `TEST_DATABASE_URL=... pnpm test -- --reporter=json` — **38 files / 293 tests passed** in 29.55 seconds. The explicit terminal summary is the count because the repository's JSON artifact is overwritten by the scoped reporter configuration. Existing pg deprecation warnings were emitted, with no test failures.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm verify:production`, and `git diff --check` — all passed.

Only the authorized `[::1]:55433/game_schedule_test` target was used; the actual development database and Discord were not contacted.

## Scope and residual risk

- D01b remains pending: a configured public HTTPS callback and a real Discord test interaction are required to prove provider delivery. It is explicitly outside this local PASS.
- PostgreSQL's existing deprecation warning about concurrent `client.query()` calls was observed during the full suite. It does not fail this receiver's tests, but it remains repository-level maintenance work worth tracking separately.
