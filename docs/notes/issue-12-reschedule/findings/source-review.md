## Code Review Summary

**Scope:** T12 source against `167b294` (current worktree snapshot)

**Files Reviewed:** 16 (the five changed source files; T12 PRD/TDD/ADR-0002/WEB-CONTRACT; and the relevant event-command, calendar, notification, reminder, proposal-route, KST, and server-boundary helpers)
**Total Issues:** 3

### By Severity

- CRITICAL: 0 (must fix)
- HIGH: 1 (should fix)
- MEDIUM: 2 (consider fixing)
- LOW: 0 (optional)

### Findings

[HIGH] Reschedule dialog generates a command ID that the server validator rejects on every normal submission.

File: `src/components/scheduling/reschedule-dialog.tsx:87`; `src/server/proposals.functions.ts:6,9,12`

Issue: `nextStartAt` comes from `Date#toISOString()`, therefore contains milliseconds (for example, `2026-11-10T09:00:00.000Z`).  The dialog builds `reschedule:<old-proposal-uuid>:<nextStartAt>`, but the server permits only `[A-Za-z0-9_:-]`; `.` is excluded.  The validation error occurs before the server handler's normal error envelope, so the dialog reports it as a generic network failure and cannot create a proposal.

Impact / exact counterexample: after selecting a valid future KST 30-minute slot, pressing “변경하고 다시 동의받기” always submits a command ID containing `.000Z` and is rejected.  This blocks AC1–AC4 from the shipped UI.

Fix: generate a validator-compliant opaque ID (for example `crypto.randomUUID()`) while keeping a payload fingerprint in the ref so retries of the unchanged `{ oldProposalId, startAt }` reuse that ID; or deliberately extend the shared command-ID grammar and its callers/tests.  The former is narrower and preserves the existing command-ID contract.

[MEDIUM] A stale reschedule is reported as an invalid availability-time error and offers no latest-state action.

File: `src/modules/events/proposals.ts:61`; `src/server/proposals.functions.ts:17`; `src/components/scheduling/reschedule-dialog.tsx:100-110,135-161`

Issue: the stale expected-proposal case (`event.currentProposalId !== old.id`) is merged into `Proposal time is invalid.`.  The wrapper maps that to “현재 공통 가능한 시간…”—a condition intentionally not used by rescheduling—and the dialog only puts the text under the input.  It has neither a distinct stale explanation nor a reload/current-proposal control.

Impact / exact counterexample: host A opens the P1 dialog; another valid reschedule commits P2; host A submits P1.  The server correctly rejects the mutation, but the UI describes an irrelevant common-availability problem and cannot take the user to current state, contrary to WEB-CONTRACT.md:9 and AC4.

Fix: branch the expected-ID/current-final checks to a distinct `Proposal is no longer current.` error before time validation, map it to a stale-specific response, and render an explicit refresh/latest-state action in the dialog.  Do not replace P1 with P2 and resubmit automatically.

[MEDIUM] The dialog does not show the new response deadline required by the web contract.

File: `src/components/scheduling/reschedule-dialog.tsx:127-156`

Issue: the old and proposed KST schedule facts and duration are rendered, but no response deadline is displayed.  `finalSchedule` also intentionally has no deadline, while the server calculates the new deadline as `min(now + 24h, startAt)` in `src/modules/events/proposals.ts:64`.

Impact: before confirming a change, the host cannot see the deadline promised by WEB-CONTRACT.md:5, 7.  A near-term slot makes this material because the deadline becomes the start time rather than 24 hours later.

Fix: render a clearly labelled KST provisional deadline calculated from the entered start (and submit-time/current clock), or expose a server-calculated preview.  Keep the server calculation authoritative and preserve the returned deadline as the post-submit value.

### Positive Evidence / Scope Checks

- `rescheduleEvent` locks the event before validating the expected final proposal, preserves the old proposal/votes, captures one `now` for its deadline, closes recruitment, creates only the host agreement, and uses the existing exact-command receipt path.
- The new notification invalidator covers all three requested kinds and all six recoverable states, clears lease fencing, runs before new requests, and preserves terminal history.  Worker handlers also re-check current proposal/phase before external delivery.
- The current calendar query selects only `events.current_proposal_id` where both event and proposal are final; it therefore removes the old final schedule while the replacement is proposed.  Calendar UI is non-editable.
- Parent `busy` includes hydration and the dialog's pending state, so the reviewed source does lock competing detail actions during a submission.  KST schedule facts include full date, weekday, and time.
- Root-cause guard: no broad fallback or silent success path was introduced in the reviewed source.  The stale-error issue should be repaired at the primary error classification/UI path, not hidden with a generic failure message.

### Diagnostics

- `pnpm exec oxlint --deny-warnings` on all five changed source files: passed (0 warnings/errors).
- `pnpm exec tsc --noEmit`: not clean because concurrently authored `tests/reschedule.integration.test.ts` has two unused locals (lines 9 and 38).  This review did not attribute that in-progress test failure to the T12 source implementation.
- `git diff --check 167b294`: passed.

### Recommendation

REQUEST CHANGES — source changes needed before approval.

## Source-freeze Re-review — 2026-11-05

**Scope:** the frozen current source, limited to verification of the three findings above plus adjacent command/error/UI regressions.  This is a code-review follow-up, not a formal-verifier round.

**Current remaining issues:** 0

### Resolved Findings

1. **Command ID (previous HIGH) — resolved.** `reschedule-dialog.tsx:95-108` now holds an opaque `crypto.randomUUID()` with a `{proposalId,startAt}` fingerprint.  UUIDs conform to the shared command grammar, an unchanged retry keeps the same ID, and a changed start creates a new receipt identity.  ISO punctuation is no longer embedded in the command ID.
2. **Stale classification and recovery (previous MEDIUM) — resolved.** `proposals.ts:62-64` separates host authorization, current-final/expected-proposal validation, and time validation.  The wrapper maps stale state and T12-specific time failures distinctly (`proposals.functions.ts:17`).  The dialog preserves inputs/retry identity and renders an explicit latest-state reload action after a failed response or network error (`reschedule-dialog.tsx:110-122,156`).  It does not substitute a new proposal ID automatically.
3. **Response deadline (previous MEDIUM) — resolved.** `reschedule-dialog.tsx:42-45,157-169` calculates and labels the client-side `min(now + 24h, start)` estimate and displays it through the full KST date/time formatter.  The label correctly says it is an estimate; the server remains authoritative at `proposals.ts:67`.

### Regression Checks

- The event lock, exact receipt, new-roster query, old-notification cancellation/lease fencing, current-pointer calendar filtering, server-only import boundary, and immutable pending/retry behavior remain intact.
- Root-cause guard: the change fixes validation and stale-state classification at their primary paths; it introduces no fallback that masks a failed command.
- `pnpm exec oxlint --deny-warnings` for all five changed source files: passed (0 warnings/errors).
- `pnpm exec tsc --noEmit`: passed.
- `git diff --check 167b294`: passed.

### Recommendation

SOURCE APPROVE — no remaining source-level findings in this review scope.  DB/lease/browser execution and independently authored test coverage remain outside this read-only re-review.
