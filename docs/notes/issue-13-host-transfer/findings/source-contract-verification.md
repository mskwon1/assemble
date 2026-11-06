# T13 source / contract verification — 2026-11-05

## Verdict

**PASS (pre-implementation contract only; implementation start remains gated).**

The latest T13 PRD, TDD, TASKS, WEB-CONTRACT, ADRs, README, and INDEX agree on AC1–AC4.  The clarified route and DTO contracts fit the observed source at T12 commit `30385db`; they do not disclose transfer data to unrelated actors, do not bypass the server-only boundary, and preserve the one-current-host/current-participation rule.  This is not implementation, database, browser, provider, or merge proof.

## Claim and acceptance criteria reviewed

1. **AC1:** current host alone retains management authority until the exact target accepts; acceptance atomically makes exactly that current participant the one host and leaves the former host participating.
2. **AC2:** reject, replacement, stale requests, target leave/rejoin, duplicate commands, and accept/leave races cannot grant host to a non-current participant or create two hosts.
3. **AC3:** a host cannot leave before transfer; after transfer the former host can leave, while a one-person event uses cancellation rather than becoming hostless.
4. **AC4:** transfer preserves all five scheduling/recruitment shapes, responses, deadlines, final reservations, and routes later host-directed notices to the current host.
5. The web/DTO plan must preserve authorization and the TanStack Start server boundary; new transfer-job invalidation must neither replace existing leave/reminder cancellation nor omit transfer jobs.

## Evidence

| Check | Direct evidence | Result |
| --- | --- | --- |
| PRD ↔ TDD ↔ TASKS ↔ web contract | `PRD.md` AC1–AC4 are copied into `TASKS.md`; `TDD.md` §§6–9 supplies the lock/receipt, stale/race, leave, five-state preservation, outbox, and UI tests; `WEB-CONTRACT.md` covers current-host initiation, exact-target response, stale links, lost-response retry, 360px/keyboard, and actual session+PG flow. | PASS |
| ADR decisions | `ADR-0001-implementation-boundary.md` SHA-256 is identical to base `3ea8e66`.  `ADR-0002-current-participation-transfer.md` is byte-identical to the approved source in `/private/tmp/game-schedule-reminder-notes`; neither accepted ADR body changed in this clarification. | PASS |
| README/INDEX metadata | T13 README has the required six metadata lines, marks status `계획`, date `2026-11-05`, base `3ea8e66`, no commit/PR, and says app implementation has not started.  `docs/notes/INDEX.md` carries matching plan status, summary, date, and link. | PASS |
| Docs-only scope and whitespace | `git -C /private/tmp/game-schedule-host-transfer diff --name-only 3ea8e66` lists only T13 notes and `docs/notes/INDEX.md`; `git diff --check -- docs/notes/issue-13-host-transfer docs/notes/INDEX.md` exits 0. | PASS |
| Actual route/read model | At `30385db`, `src/routes/parties/$eventId.tsx` is the detail route through `getRecruitmentEvent`; `src/routes/index.tsx` is the home surface. `getEventDetail` in `src/modules/events/service.ts:125` uses one repeatable-read snapshot for summary and current participants. The TDD now names those actual routes and adds `EventDetail.pendingHostTransfer` to that same snapshot. | PASS |
| DTO privacy/authorization | TDD's `getHostTransfer` permits only the current host or the stored target member; `canRespond` additionally requires exact current target participation, pending status, current requester host, and non-cancelled event. A prior participation can therefore see only its own stale reason and cannot respond after leave/rejoin. `listHostTransferRequests` returns only the actor's pending entries. This meets the source's participation identity model (`event_participations.id`, current row is `left_at IS NULL`). | PASS |
| Server boundary | Current `src/server/events.functions.ts` gets session identity server-side and lazily imports `service.ts` through `createServerOnlyFn`. The planned `transfers.functions.ts` explicitly adopts the same wrapper/result shape, while routes consume the wrapper. No `pg`/Node module is proposed for browser routes. | PASS |
| Lock/receipt/host invariant | `30385db:src/modules/events/service.ts` locks the event before leave/cancel; `internal/command.server.ts` verifies active actor, exact `commandId`/normalized payload replay, and rejects changed payload reuse. `leaveEvent` already rejects the current host. TDD/ADR-0002 add exact transfer+participation checks under that same event lock, matching AC1–AC3. | PASS |
| Existing jobs versus transfer invalidation | `leaveEvent` already cancels the departed participant's availability/proposal jobs and calls `cancelScheduleReminders`; `cancelEvent` already broad-cancels recoverable event jobs; `internal/reminders.server.ts` limits reminder cancellation to its event/participation scope. TDD requires transfer-only request-job fencing on replacement/reject/accept/target leave and preserves schedule jobs/participant version. Because the planned transfer payload includes `eventId`, the existing cancel-event broad predicate will cover pending transfer jobs; transfer code must additionally mark transfer rows cancelled. This avoids duplicate leave/reminder cancellation and avoids omitting pending transfer jobs. | PASS, subject to implementation tests |
| Current-host notification routing | Existing `participant-left.v1` resolves `current-host:${eventId}` at send time in `events/notifications.ts`; worker `prepare` records the resolved member and delivery generation immediately before HTTP. TDD/ADR-0002 preserve that key for later former-host leave, add separate transfer request/change handlers to `eventNotificationHandlers`/`productionNotificationRegistry`, and require worker proof for a changed host/generation. | PASS, subject to implementation tests |

## Required implementation guardrails

- Keep transfer request invalidation scoped to `host-transfer-request.v1` and its transfer semantic key. Do not call `cancelScheduleReminders` or change `participant_version` during a successful transfer.
- On target leave, invoke the existing leave path once and additionally cancel only that pending transfer/request job. On event cancel, cancel transfer rows plus rely on the existing broad recoverable-event outbox cancellation; preserve delivered and `failed_terminal` history.
- Add `host-changed.v1` only for the acceptance-time roster and make its resolver require accepted transfer, current new host, recipient current participation, and a non-cancelled event. A later transfer fences recoverable older change notices; it must not duplicate `participant-left.v1`.
- Implement the declared discriminated `current`/`stale`/`forbidden`/missing transfer lookup so forbidden/missing responses expose no game, profile, participation, or stale-reason fields.

## Remaining gate and proof gaps

- **Hard gate — do not start T13 application work:** `30385db` is the verified T12 source but is **not an ancestor of main/base `3ea8e66`** (`git merge-base --is-ancestor 30385db 3ea8e66` exits 1). T12 must land on main first, then its landed source must be rechecked before T13 app implementation begins.
- T13's own documents also retain their stated T10a/T11 final-source comparison gate. This bounded review did not re-prove those two predecessors.
- No T13 application code, migration, database test, worker run, browser test, provider delivery, staging, commit, or merge was performed or claimed.
