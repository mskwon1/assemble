# D01a implementation findings

## Decisions

- The interaction endpoint verifies timestamp plus raw request bytes before JSON parsing. It fails closed when interaction configuration is absent and returns PONG only for a verified PING.
- Production command admission and worker registry are both empty. Tests inject the `fixture` command; no product command is registered before D02/D03.
- The durable inbox keeps only normalized payload, digest, scope, receipt, and AES-GCM ciphertext. Its AAD binds the application and interaction identifiers; successful delivery and expiry clear the ciphertext.
- A worker claims at most five rows with a 60-second lease. It runs injected business work using the supplied transaction client, then stores the receipt with a lease compare-and-set in that transaction.
- Generic action bindings are recipient and optional-message bound but not globally consumed. D03 retains ownership of semantic action/idempotency decisions.
- Additive `0013_discord_interaction_source_message` persists the source message ID so worker-time binding validation can enforce the same recipient/message pairing as ingress without changing applied `0012`.

## Evidence

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test pnpm db:migrate:test` applied additive migration `0012_discord_interactions` to the authorized isolated test database.
- `pnpm vitest run tests/discord-interactions.integration.test.ts` passed 6 tests after the migration: raw signature rejection, PING, dedup conflict, encrypted-token storage, receipt delivery retry, handler rollback, and caller-owned existing event command rollback on a lost inbox fence.
- `pnpm typecheck` and `pnpm lint` passed after the D01 source and tests were added.
- `pnpm test` → 34 files and 264 tests passed in 41.99 seconds (2026-11-13 local isolated-test run).

## Matrix mapping

| Required observation | Executed evidence |
| --- | --- |
| Raw signature, PING, body rejection, configured actor scope | `discord-interactions.integration.test.ts`: raw verification, PING, framework POST route, and active-member ingress cases |
| Durable ACK, duplicate handling, transaction fence | same suite: duplicate, lock timeout, and caller-owned event-command fence cases |
| DM recipient binding | same suite: recipient/message-bound component case |
| Worker restart, receipt retry, expiry, lease claim | same suite: webhook retry, reclaim, expiry, and concurrent-worker cases |
| Migration compatibility | `migrate.integration.test.ts` |

The remaining test-matrix rows require further dedicated tests before an independent acceptance review: chunked oversized-body observation, post-receipt crash recovery, and runtime abort/timeout delivery behavior. Interaction snowflakes are now mandatory and token expiry derives from their validated creation timestamp.

## Untested limits

- Live Discord HTTPS interaction delivery, provider signatures, and approved guild/channel behavior remain D01b and are not represented as complete here.
- The local route build verifies the server-only module boundary; an end-to-end running HTTP-server signature test and broader concurrency/lock-timeout matrix remain for independent verification.
