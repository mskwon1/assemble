# D01a security/correctness preflight

- **Review type:** bounded static preflight; no source edits, tests, database access, or subagents.
- **Snapshot:** 2026-11-13 09:27:38 UTC, from `/private/tmp/game-schedule-interactions-20261113`.
- **Scope:** `IMPLEMENTATION-CONTRACT.md`, `TDD.md`, `src/modules/discord/interactions.server.ts`, `src/routes/api/discord/interactions.ts`, migration `0012`, schema/worker wiring, and the D01a integration test.
- **Source drift / stale-assumption guard:** the module and test changed repeatedly during this review (module SHA-256 `11e0aea…` → `6e6b188…` → `7e691e0…`; test `1c52a81…` → `b885e50…` → `408bccc…`). The finding evidence was re-read at the final snapshot. An initially observed expiry-cleanup issue is therefore not reported as an active defect. Subsequent edits require another targeted review before treating this note as current.

## Findings

### [HIGH] The 3-second ingress deadline is not enforced, so a timed-out Discord request can still commit

**Evidence:** `src/modules/discord/interactions.server.ts:170-183`

The handler fully buffers the body, opens a new pool connection, and runs a transaction with no wall-clock deadline, query `lock_timeout`, statement timeout, cancellation, or remaining-budget check. A blocked connection/row lock can therefore carry the request past Discord's three-second acknowledgement limit and later commit the inbox row. This contradicts the implementation contract's whole-budget requirement and its prohibition on post-timeout commits.

**Reproduction:** hold a conflicting transaction lock or exhaust the pool, then send a valid signed interaction. `handleDiscordInteraction` remains pending past three seconds; once the lock is released it can return the successful deferred ACK and persist the inbox row.

**Required repair:** make the ingress deadline explicit (under three seconds), propagate its remaining time to connection acquisition and transaction-local PostgreSQL timeouts, rollback/cancel on expiry, and return the retryable failure before any successful ACK. There must be no detached promise that can commit afterward.

**Required regression:** use a real PostgreSQL lock/connection-delay fixture and assert: response is returned before the contract budget, no inbox row exists after the delayed operation is later released, and a normal request still commits before its ACK.

### [HIGH] The 64 KiB body limit is checked only after an unbounded buffer allocation

**Evidence:** `src/modules/discord/interactions.server.ts:170-171`

`request.arrayBuffer()` consumes the entire request before `maxBodyBytes` is checked. A large or slow/chunked request can therefore allocate/read far beyond the stated 64 KiB limit and consume the same acknowledgement window before it is rejected. This is not a bounded ingress limit.

**Required repair:** reject an oversized `Content-Length` immediately and consume streaming bodies with a strict accumulated-byte cap (cancelling the reader at the cap); include that work in the ingress deadline.

**Required regression:** submit a chunked body exceeding 64 KiB and assert rejection occurs at the cap without reaching JSON/signature/DB work. Also cover a deceptive/missing `Content-Length` stream.

### [HIGH] A completed receipt can become permanently undeliverable after a process crash

**Evidence:** `src/modules/discord/interactions.server.ts:188-190`, `204-212`, `224-230`

The business transaction writes the receipt and changes the inbox state to `completed` before `deliver` runs. If the process exits between those steps, later batches do not claim `completed` rows: `claim` selects only `pending`, `retry`, or expired `leased` rows. Thus the receipt is never redelivered; expiry cleanup eventually removes the token, leaving no webhook recovery path. The existing test covers an in-process webhook failure (which changes state to `retry`), not the required crash boundary.

**Required repair:** make pending/retry delivery work independently claimable from completed business work (or otherwise include `completed` rows with nonterminal delivery state in a fenced delivery claim). The recovery path must only deliver an existing receipt and must never re-run the handler.

**Required regression:** commit a handler receipt, simulate termination before the first webhook call, start a fresh worker, and assert one delivery retry occurs with zero additional handler executions. Cover expiry after that crash separately: ciphertext is cleared and the receipt remains queryable.

### [HIGH] The worker does not revalidate DM action-binding ownership/expiry before executing a claimed job

**Evidence:** `src/modules/discord/interactions.server.ts:154-156`, `199-211`

Ingress checks the action binding, but the claimed job does not even select its `action_binding_id`/source data. At execution, the only authorization recheck is the member's active status. A DM component received just before its binding expires (or is invalidated/consumed by its issuer) can therefore execute later as long as the interaction token remains valid. This violates the contract/TDD requirement to recheck current actor, scope, action binding, and expiry immediately before business work.

**Required repair:** carry the required source/binding identifiers in the claimed job and, within the same business transaction and before invoking the handler, lock/revalidate member ownership, binding validity, expiry, message binding, and any consumption/invalidation rule. If invalid, fence the inbox as terminal without calling the handler.

**Required regression:** receive a valid DM component, expire or consume/revoke its binding before the worker runs, then assert no handler/business write occurs and the inbox records the explicit terminal reason. Also cover a different active member and a wrong message ID.

### [HIGH] Webhook delivery has no timeout shorter than its 60-second lease

**Evidence:** `src/modules/discord/interactions.server.ts:218-220`, `224-236`

The webhook `fetch` receives only the process shutdown signal. A peer that accepts a connection but never responds can hold the batch indefinitely, outlive the 60-second lease, and prevent the specified bounded retry/cooldown behavior. The contract explicitly requires an HTTP timeout shorter than the lease and abort of in-flight HTTP on shutdown.

**Required repair:** compose the worker abort signal with a per-delivery timeout strictly below the lease; classify timeout separately from 429/network failure and schedule retry using the isolated interaction-webhook cooldown. Do not update the bot-wide provider controls.

**Required regression:** use a hanging webhook fixture and assert abort before lease expiry, `retry` with bounded next attempt, no global bot-rate-limit mutation, and prompt abort when the worker signal fires.

### [MEDIUM] The hard token expiry is based on server receipt time, not interaction creation time

**Evidence:** `src/modules/discord/interactions.server.ts:160-162`

`token_expires_at` is `receivedAt + 15 minutes`. A valid request replayed near the end of the allowed five-minute timestamp window receives up to almost twenty minutes from Discord's interaction creation time. The contract requires a non-extendable 15-minute hard expiry based on interaction creation time.

**Required repair:** derive the creation timestamp from the signed Discord interaction ID (snowflake) or carry a verified provider creation time, reject impossible/future IDs, and cap `token_expires_at` to that time plus fifteen minutes. Duplicate receipt must retain the original expiry.

**Required regression:** submit a signed interaction at the edge of the five-minute acceptance window and assert its stored expiry is no later than creation + 15 minutes; redelivery must not move it.

### [MEDIUM] Concurrent exact redeliveries can receive 409 instead of the required identical ACK

**Evidence:** `src/modules/discord/interactions.server.ts:138-164`

Two concurrent requests for a new interaction can both observe no existing row. The first inserts; after it commits, the second `ON CONFLICT DO NOTHING` returns zero rows and is unconditionally classified as `conflict`. The contract requires same ID/digest/actor/scope to return the same acknowledgement, while only altered actor or digest must be rejected.

**Required repair:** after a zero-row conflict insert, re-read and compare the stored actor/scope/digest under the transaction (or use an atomic upsert that returns the authoritative row) and ACK if it matches exactly.

**Required regression:** coordinate two simultaneous identical signed requests around the insert conflict; both must return the deferred ACK and exactly one inbox record must exist. Repeat with a changed actor/payload and require rejection.

## Positive observations / still-required evidence

- Current code verifies raw bytes before JSON parsing, uses Ed25519 verification, scopes guild commands to the configured guild/channel and active member, encrypts the token with AES-256-GCM plus application/interaction AAD, and uses a distinct interaction-webhook path with empty `allowed_mentions` (`interactions.server.ts:102-123`, `149-156`, `218-220`).
- The current expiry cleanup now clears encrypted tokens for every expired row, including completed-but-undelivered work (`interactions.server.ts:195-197`). This was rechecked after the source changed during review.
- Static inspection only: the listed regressions still need execution against the allowed isolated PostgreSQL database and actual route/worker runtime before D01a can be considered verified.
