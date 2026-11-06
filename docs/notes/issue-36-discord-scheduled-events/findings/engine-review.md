# D04 engine pre-verification review

- **Scope:** static source snapshot only. No database, browser, Discord, or executable test was run by this review.
- **Snapshot:** `src/modules/discord-events/` plus the event hooks and 0010/0011 migrations, reviewed 2026-11-06 while D04a edits were still in progress. This is preparatory feedback, not final verification or a PASS verdict.

## Findings

### [HIGH] Late reconcile can replace the current primary ID and leave the displaced remote event unmanaged

- **Location:** `src/modules/discord-events/worker.server.ts:267-275`
- **Contract:** IMPLEMENTATION-CONTRACT §5 requires a late result not to overwrite a current binding, and every observed ID other than the chosen primary to be retained and cleaned up.
- **Reproduction:** Let a reconciliation job for binding `B` list marker-matching remote `R2` after a newer worker/action has already selected `R1` as `B.provider_event_id` (or after `B` advanced desired revision). `lockCurrentBindingForReceipt` verifies only the job lease, then line 272 unconditionally writes `R2` over `R1`. If desired state remains scheduled, no cleanup job is created for the now-unmapped `R1`; if absent, only `R2` is cleaned.
- **Required fix shape:** After persisting the receipt, load the binding under the documented event → settings SHARE → binding → job order and compare its desired revision and existing primary. Adopt only when the result is current and `provider_event_id` is null/equal. Treat a stale or additional ID as a separately recorded candidate and enqueue target-specific cleanup without overwriting the primary.
- **Required regression:** Two workers/recovery actions produce `R1` then delayed `R2`; assert `R1` remains primary, `R2` has a cleanup job, and the attempt receipt retains `R2`.

### [HIGH] Restore performs a remote write after the binding/settings may have become invalid

- **Location:** `src/modules/discord-events/worker.server.ts:306-323`
- **Contract:** IMPLEMENTATION-CONTRACT §§2, 5 and TDD §7 allow restore only for the current future final schedule, current settings/configuration, and a SCHEDULED binding.
- **Reproduction:** Queue `restore` for a future final binding. Before the worker reaches line 317, cancel/reschedule the app event or disable publication. `runRestore` checks only its old payload and the remote object, then PATCHes the old remote event. It does not re-check app phase/current proposal, enabled/settings revision/configuration, desired state/revision, provider ID, or a live lease before the HTTP write. A direct admin RPC can also request restore after disable because `requestPublicationAction` does not require enabled/scheduled state.
- **Required fix shape:** Add the same pre-write preparation boundary used by create: event → settings SHARE → binding → live job/attempt, with current-final/future proposal, enabled/current config revision, desired `scheduled`, matching desired revision and matching provider ID. Commit the attempt only after those checks and before GET/PATCH; stale results must only be receipted/handled as cleanup, never update the binding.
- **Required regression:** Queue restore, then (a) cancel, (b) reschedule, and (c) disable before execution; assert no PATCH is issued in all cases. Also verify a direct restore request on an absent/disabled binding is rejected server-side.

### [HIGH] Adopt resurrects an absent/cancelled binding instead of scheduling cleanup

- **Location:** `src/modules/discord-events/worker.server.ts:327-346`; action is exposed for absent bindings at `src/modules/discord-events/service.ts:43`
- **Contract:** An absent binding remains a cleanup intent; recovery must not make a cancelled/disabled app schedule published again. IMPLEMENTATION-CONTRACT §5 says recovery must apply the current desired state.
- **Reproduction:** Cancel an event (or disable publication), leaving the binding `desired_state='absent'`. The management DTO still permits `adopt`. A valid bot-owned event passes lines 336-344 and line 345 writes `provider_event_id`, `observed_state='scheduled'`, and `sync_state='succeeded'`; unlike reconcile, it queues no cleanup. The row now presents a successful scheduled remote event although the app intent is absent.
- **Required fix shape:** Under the receipt-consumption lock, read desired state/revision and current app state. Only adopt into a current scheduled binding. For absent/stale bindings, retain the receipt/candidate and enqueue cleanup for the supplied remote ID without changing the primary to `scheduled` (or reject the action before enqueueing it).
- **Required regression:** Adopt a matching bot-owned event after cancel and after publication disable; assert no scheduled state/link is restored and a cleanup job targets that supplied ID.

### [HIGH] Explicit recreate can never release an unresolved create, despite the required acknowledgement/audit path

- **Location:** `src/modules/discord-events/service.ts:101-119`; `src/modules/discord-events/worker.server.ts:194-201`; audit fields are only schema at `drizzle/0010_discord_scheduled_events.sql:71-72`
- **Contract:** IMPLEMENTATION-CONTRACT §§3 and 5 require explicit recreate to preserve the administrator’s duplicate-risk acknowledgement and the previous uncertain attempt’s release actor/time, while continuing to accept late receipts.
- **Reproduction:** A create POST returns `network`/`timeout`; its attempt remains unresolved and reconciliation ends in attention. The administrator confirms recreate. The service merely increments `desired_revision` and inserts a new create job (line 113); it never populates `operator_released_at/by`. The new worker's unresolved query (line 194) scans all prior create attempts and does not filter released attempts, so it blocks the new job again at line 201 indefinitely. `rg` finds no source writer for the release fields.
- **Required fix shape:** In the recreate transaction, under existing locks, mark the precise unresolved prior create attempt(s) with release actor/time and create immutable job acknowledgement metadata. Make the create gate consider only unresolved attempts not explicitly released. Keep any delayed receipt immutable and route a late extra ID to cleanup rather than adopting it automatically.
- **Required regression:** Network-loss create → reconciliation has zero matches → acknowledged recreate. Assert release audit actor/time exists, exactly one newly authorized POST may occur, and a subsequently delivered old receipt is retained and cleaned rather than becoming primary.

### [HIGH] Global Discord 429 is recorded but permanently blocks event jobs instead of resuming after provider cooldown

- **Location:** `src/modules/discord-events/worker.server.ts:253-258`, `288-294`, `313-314`, `336-339`
- **Contract:** IMPLEMENTATION-CONTRACT §5 requires 401/global 429 to use the shared provider control; a global 429 must delay work across Discord users rather than strand the affected event job.
- **Reproduction:** Make `list`, `get` (inspect), restore GET, or adopt GET return `{ code: 'rate-limited', global: true }`. `recordEventRateLimit` records the shared provider control but intentionally returns `undefined` for global limits. Each cited branch therefore calls `finish(... state: 'blocked')`. `claim` only selects pending/retry or expired leased jobs (`worker.server.ts:100-103`), so the job cannot run after the provider control expires without a manual retry.
- **Required fix shape:** Distinguish unauthorized/terminal failures from global rate limits. For a global 429, preserve shared provider control and leave the job retryable with `next_attempt_at` at/after the provider cooldown; do not use the D04-local cooldown column. Apply consistently to every HTTP path.
- **Required regression:** Parameterize create/reconcile/inspect/restore/adopt/cleanup paths for global 429. Assert the provider control is set, event job is `retry` (not `blocked`), no immediate re-call occurs, and it becomes claimable after the cooldown.

### [HIGH] A stale inspect 404 directly mutates the binding without its lease/current-target guard

- **Location:** `src/modules/discord-events/worker.server.ts:285-294`
- **Contract:** IMPLEMENTATION-CONTRACT §5 requires late responses not to overwrite current binding state and requires result receipts to survive lease changes.
- **Reproduction:** Worker A starts inspect of remote `R1`; its lease expires and a newer worker/action repoints the binding to `R2` or completes a newer state. A's delayed `404` reaches lines 290-292 last. Unlike every guarded success path, it updates the binding solely by `id`, without `lockCurrentBindingForReceipt`, desired revision, or `provider_event_id=R1` predicate. It incorrectly reports the current binding as deleted/needs-attention.
- **Required fix shape:** Persist the 404 receipt first, then use the ordered current-binding lock and require the job lease plus matching current target/revision before changing observable state. If stale, leave current state untouched and mark the job obsolete/retain receipt.
- **Required regression:** Expire an inspect lease, rebind/update to a newer remote ID, then resolve the old GET as 404; assert the current binding state and ID remain unchanged while the old attempt records `not-found`.

### [MEDIUM] Several remote result receipts are discarded when the lease becomes stale

- **Location:** `src/modules/discord-events/worker.server.ts:297-302`, `319-323`, `335-346`
- **Contract:** IMPLEMENTATION-CONTRACT §5 makes attempt receipts independent of the lease and requires late remote observations to be durable even when they cannot update current business state.
- **Reproduction:** Let inspect, restore PATCH, or adopt GET complete after its lease is reclaimed. Each function calls `lockCurrentBindingForReceipt` before `recordAttempt`; a false return exits without recording the known result/candidate. Restore may already have changed Discord, but there is no durable result that lets a current worker reason about it.
- **Required fix shape:** Write outcome/candidate receipt in its own short transaction before obtaining the current binding/lease lock for all response branches. Then conditionally consume it only if the job/binding is current; route a stale actionable candidate through the normal reconciliation/cleanup path.
- **Required regression:** For each operation, expire/reclaim the lease while the provider promise is held, then resolve it. Assert an attempt outcome/candidate exists and the stale completion does not mutate current binding state.

## Clear coverage gaps in the reviewed snapshot

The existing D04 tests cover one late create/cancel cleanup and basic client global-429 classification, but no focused regression was found for: stale reconcile primary replacement, absent-binding adopt, restore after app/settings transition, recreate release audit, global-429 retryability for worker operations, stale inspect 404, or stale receipt persistence for inspect/restore/adopt. These are required before executable final verification.
