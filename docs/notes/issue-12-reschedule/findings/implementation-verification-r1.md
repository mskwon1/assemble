## Verdict

- **PASS** — T12’s PRD AC1–AC4 and the adopted ADR-0002 / WEB-CONTRACT behavior have fresh, independent evidence on the assigned PostgreSQL fixture and browser server. No implemented acceptance criterion lacked proof.

## Claim and acceptance criteria

The implementation must replace a current final schedule only through a host-authorized, exact-current-proposal command; preserve the old proposal/history; create a new current consent set; invalidate old recoverable notifications and calendar visibility; serialize reschedule with refill/join commands; and provide the contracted web flow without client-to-server boundary leakage.

## Evidence

All database commands below used exactly `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test`. They were executed sequentially while this verifier held the fixture lease. Full stdout/stderr and terminal exit status are retained in `/private/tmp/t12-r1-*.log`.

| Check | Result | What it proves |
| --- | --- | --- |
| `pnpm exec vitest run tests/reschedule.integration.test.ts tests/reschedule-races.integration.test.ts` | PASS — 2 files, 17/17; `/private/tmp/t12-r1-focused-pg.log` | AC1–AC3 directly: host-only/current-final checks; strict offset ISO, 30-minute, future, different-start and duration/period bounds; historical old start recovery; solo finalization; exact receipt replay; rollback; real blocked-PID ordering for refill→change, change→old join, and two changes. It also proves a refill winner supplies no old availability or replacement vote. |
| `pnpm test` | PASS — 25 files, 182/182; `/private/tmp/t12-r1-full-pg.log` | Full backend regression on the same real PostgreSQL fixture. |
| Focused Playwright reschedule suite | PASS — 5/5; `/private/tmp/t12-r1-focused-e2e.log` | AC4 and end-to-end AC1/AC2: host changes an open-recruitment final, stale old link leads to current link, calendar removes old schedule until guest re-consents, UTC/Los Angeles preserve the same KST instant, lost response retry has one proposal/receipt/request, SSR/reload/client navigation, hydration lock, 360px scroll/keyboard/focus behavior. The fixture derives the next KST Monday and seven-day period dynamically rather than using a stale 2099 client clock. |
| Full Playwright suite | PASS — 77/77; `/private/tmp/t12-r1-full-e2e.log` | Browser regression with the actual server on port 3100 and the assigned fixture. The log contains non-failing Vite `ResizeObserver`/route warnings, including an intentional lost-response fetch failure; it ends with exit 0 and 77 passed. |
| Notification/state assertions in `tests/reschedule.integration.test.ts` | Exercised by the 17/17 run | Old final status and votes remain immutable; all six recoverable outbox states are cancelled with lease cleared while terminal history remains; three old notification kinds are guarded by the worker with HTTP sends = 0; new confirmations/reminders arise only after unanimity, deadline is `min(now+24h,newStart)`, and only future 24h/1h reminder boundaries are queued. |
| `pnpm typecheck`; `pnpm lint`; `pnpm build` | PASS; `/private/tmp/t12-r1-{typecheck,lint,build}.log` | Both application and worker types compile; lint reports 0 warnings/errors; production client and server build succeeds. |
| `pnpm verify:production` | PASS; `/private/tmp/t12-r1-production.log` | Production verification started and cleanly stopped two local listeners. The first sandbox-only IPC attempt was denied before application execution; the permitted rerun passed. |
| `python3 scripts/sync_design.py --check` | PASS — 2 artifacts, 18 tokens; `/private/tmp/t12-r1-design.log` | Generated design artifacts match `DESIGN.md`. |
| Worktree whitespace and public-bundle checks | PASS; `/private/tmp/t12-r1-diffcheck.log`, `/private/tmp/t12-r1-client-boundary.log` | `git diff --check` plus explicit `--no-index --check` for the untracked T12 files found no whitespace errors. Built `.output/public` has no `DATABASE_URL`, test DB URL, auth/Discord secrets, `node:crypto`, or `pg` import marker. |
| Source and contract inspection | PASS | `rescheduleEvent` locks the event before the current-final comparison; records an exact receipt after the new proposal/vote/jobs; closes recruitment; cancels old recoverable notifications; and calls the existing unanimous finalizer. `reschedule-dialog.tsx` uses opaque UUID command IDs keyed by the unchanged payload, retains retry input, estimates the KST deadline, and exposes a latest-state link. `proposals.functions.ts` uses the narrowed internal string `Final schedule is no longer current.` and maps it to the T12-specific Korean stale-final message; the pre-existing T09 pending-proposal message remains separate. |
| Artifact integrity/metadata inspection | PASS | README and INDEX both state `리뷰`, the same summary, and 2026-11-05; TASKS remains `[~]` under independent verification with all four ACs intact. Existing Accepted ADR-0001 body SHA-256 is unchanged from base `3ea8e66`. The only unrelated T05 change is its completed-status/CI/merge metadata. |

## AC reconciliation

- **AC1 — PASS.** Focused PG tests prove current host + exact current final proposal, old history preservation, new host-only agreement, closed recruitment, strict new-time validation, receipt behavior, solo finalization, and race ordering. Browser flow proves the host path from an open recruitment state.
- **AC2 — PASS.** Real DB assertions cover old calendar disappearance, old recoverable job cancellation/lease fencing and terminal-history preservation; the worker is driven against old jobs with zero HTTP sends. Re-consent restores one new calendar schedule and future-only reminders.
- **AC3 — PASS.** Separate PostgreSQL connections expose actual blocking PIDs. The three required causal orders pass, as do exact replay after rejection/state advance, conflicting-payload rejection, and browser lost-response deduplication.
- **AC4 — PASS.** The live server/browser tests cover KST old/new/end/duration/deadline presentation, stale/latest refresh, retry identity, old-link redirection, guest re-consent, calendar behavior, UTC/Los Angeles instants, SSR/reload/client navigation, hydration, and 360px keyboard/scroll actions. Calendar remains display-only in the exercised flow.

## Gaps

- None for T12’s implemented local acceptance criteria.
- Actual third-party provider DM delivery, full notification-catalog behavior beyond the three T12 kinds, and deployment/CI status were not run or claimed; local tests deliberately use the notification boundary/fake sender where required.

## Risks

- The full browser log has non-failing `ResizeObserver` and TanStack route warning output. The suite’s exit status is 0 and all assertions pass, but those diagnostics remain general UI-runtime noise worth tracking separately.
- This report does not stage, commit, merge, or claim any remote CI result.
