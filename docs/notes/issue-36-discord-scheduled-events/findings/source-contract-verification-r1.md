# D04 source / implementation-contract verification — R1

- **Date**: 2026-11-06
- **Scope**: D04a implementation readiness only. This review is read-only for application, database, provider, and credentials.
- **Verdict**: **PASS** — the proposed D04a contract is concrete enough to begin implementation. It does not prove D04a or D04b functionality.

## Acceptance and traceability

| PRD acceptance criterion | Executable contract and verification shape | Verdict |
| --- | --- | --- |
| AC01 | Only the common unanimous-finalization transition records a future publication intent; settings, current proposal, time, and revision are rechecked. Unconfigured, provisional, past, and pre-existing final events do not create publication work. | PASS |
| AC02 | Reschedule and cancellation fence the previous binding; a predecessor/uncertain-create gate prevents a new POST until prior cleanup is resolved. The plan specifies `SCHEDULED → CANCELED`, `ACTIVE → COMPLETED`, late receipts, and a new binding/ID for a new finalization. | PASS |
| AC03 | Reopen, personal leave, and host transfer intentionally preserve the final-time binding; the contract requires provider-ID-preservation tests and keeps Interested separate from application participation. | PASS |
| AC04 | Durable pre-POST attempts, lease-independent receipts, 0/1/many/marker-damaged reconciliation, no automatic POST after uncertain results, and an acknowledged explicit recreate/adopt path are specified. | PASS |
| AC05 | The contract distinguishes 401/global 429 (shared provider control), D04-local non-global 429, 403/404, timeout/5xx, remote drift, and worker fairness. It requires HTTP-stub, PostgreSQL race, and browser tests. | PASS |
| AC06 | Active-admin-only settings/actions, exposure acknowledgement, a single configured guild, credential-free non-loopback HTTPS public origin, server-owned URL snapshots, safe DTOs, and no client Node/DB import are explicit. | PASS |
| AC07 | TASKS keeps real Discord validation as D04b with an external guild, Create Events permission, HTTPS origin, and observed create/cancel/re-finalize/visibility/Interested evidence. It is not replaced by D04a mocks. | PASS |

PRD AC01–AC07 is mapped to TDD §4/§6–§9, the implementation contract §2–§8, and D04a/D04b checklists in TASKS. Task metadata remains `계획`, `0/2`, and is mirrored in `docs/notes/INDEX.md`; no document represents the contract review as application completion.

## Source-contract reconciliation

- The confirmed central finalizer is `finalizeProposalIfUnanimous` in `src/modules/events/internal/proposal-transitions.server.ts:26`. Calls from proposal create, reschedule, answer, deadline extension, and proposed-event leave are present in `src/modules/events/proposals.ts:46,74,93,104` and `src/modules/events/service.ts:118`. Contract §1 and §4 therefore name a real, shared final-publication hook instead of inventing a parallel finalization path.
- Existing reschedule and cancel operations hold the event transaction/lock (`src/modules/events/proposals.ts:49` and `src/modules/events/service.ts:119`). Contract §1/§4 assigns their cleanup-intent hooks in that transaction and explicitly leaves reopen, personal leave in an already-final event, and host transfer without a publication mutation.
- The existing shared failure surface is real: `discordProviderBlocked` and `recordDiscordProviderFailure` are exported by `src/modules/notifications/service.ts:190-204`. Contract §1/§5 reuses it only for 401/global 429; it does not force an unnecessary notification-module refactor or make local event buckets block DM.
- The current worker has independent notification and Steam execution paths (`src/worker/index.ts:51-77`). Contract §6 specifies a separately injected third event loop, bounded batch/concurrency/timeout/poll behavior, and an explicit fairness test rather than assuming the current two lanes provide it.
- The schema/journal ends at `0009_host_transfers` (`drizzle/meta/_journal.json`), so contract §1/§3’s next `0010` migration is available. No Discord scheduled-event table or adapter currently exists.

## High-risk semantics reviewed

- Contract §4 requires event → settings `FOR SHARE` → binding → job/attempt locking for finalizer/worker; disable is settings `FOR UPDATE` → binding/job and never inversely locks the event. It correctly rejects `KEY SHARE`, ends the worker claim transaction before this sequence, and prohibits HTTP under DB locks.
- Contract §5 treats a late lease receipt as immutable evidence, not authority to overwrite current work. A missing result is never interpreted as permission to re-POST: marker reconciliation has explicit 0/1/many/marker-damaged outcomes, and a recreate requires duplicate-risk acknowledgement.
- Automatic adoption requires the same guild, verified owning bot, no other binding, and a marker or stored attempt ID. Marker-damaged manual recovery additionally records the administrator’s game/time confirmation, actor, remote ID, and acknowledgement. This closes the former marker-only ownership ambiguity.
- Contract §2 separates activation consent from connection proof; it verifies the bot identity before remote writes. It snapshots guild/origin, blocks new creation or restoration on environment change, permits only old stored-binding cleanup, rejects request-host URL construction, and prohibits retroactive publication.
- Contract §6/§7 keeps auth/session checks in server functions and module boundaries, returns DB-only ordinary reads, schedules provider inspection rather than performing it in a loader, and keeps raw remote responses/tokens/leases out of browser DTOs.

## Static evidence

- `git diff --check` — PASS.
- `python3 scripts/sync_design.py --check` — PASS (`Checked 2 artifacts; 18 color tokens.`).
- `git diff --name-only 53809855181c5a47e032724754e6f79a49af9c05 -- src tests drizzle package.json pnpm-lock.yaml playwright.config.ts` — no output. D04 application, migration, dependency, and test implementation has not been introduced.
- `git diff --exit-code 0a96fb7 -- docs/notes/issue-36-discord-scheduled-events/ADR-0001-one-way-events.md` — PASS. The Accepted ADR body is unchanged; ADR-0002 is correctly `Proposed`.

## Boundaries and remaining proof

- No D04a tests, migration, HTTP calls, database operations, or browser checks were run because implementation has not started. T13’s prior PostgreSQL/browser evidence is baseline regression evidence only, not proof of D04 behavior.
- D04b remains conditional on a test guild, the bot’s Create Events permission, a reachable HTTPS public origin, administrator exposure acknowledgement, and live create/cancel/re-finalize/link/visibility/Interested observations. These are not prerequisites for beginning D04a.
- The implementation verifier must still prove the contract with real PostgreSQL race/rollback tests, controlled HTTP response-loss/reconcile tests, client-navigation/SSR bundle-boundary checks, full regression/build checks, and then record D04b live-provider evidence separately.
