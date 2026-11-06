# D04a independent implementation verification R2

- **Verdict date**: 2026-11-06
- **Scope**: uncommitted D04a worktree on `feature/issue-36-discord-events`, base `main` `5380985`, documentation checkpoint `bcc2e95`.
- **Verdict**: **PASS for D04a / AC01–AC06.** The R1 blocking proof gap for AC03 is closed by a fresh real-PostgreSQL, application-command regression. **AC07 is not run and remains D04b; #36 must remain open.**

## Frozen source identity

- R1 manifest: `8ec1544a95aca64c3fcf196250831ae52f2d8edb484c393782df28076db89f09`.
- R2 manifest: `dd9736d3f0b56fc33dbb63280c44c9ef9417f6a52af1e4a83caf72b021d5d832`, 162 files. The manifest diff contains exactly one path: `tests/discord-events-state.integration.test.ts` (`8e7c…4ab8` → `9aac…c071`). No application, migration, browser, build, configuration, or E2E source changed after R1.
- I freshly checked every R2 manifest entry against the current worktree: **162/162 match**; no manifest drift. This permits use of R1's independently executed browser/build/production/client-boundary evidence for the identical application sources, but this R2 pass does not claim those checks were rerun.

## The former AC03 gap

`tests/discord-events-state.integration.test.ts` now contains the real PostgreSQL test named `preserves a published final binding through real refill, leave, and host-transfer commands without scheduling replacement Discord work`.

Its setup creates the event, joins the three initial members, closes recruitment, submits availability, proposes, and reaches unanimity through application commands (`createEvent`, `joinEvent`, `closeEvent`, `submitAvailability`, `proposeSchedule`, `answerProposal`). A scheduled binding with a provider event ID is then the controlled remote-state fixture; no fixture SQL changes the event lifecycle under test.

It executes, in sequence, real application commands:

1. `reopenRecruitment` then a new member's `acceptFinalTime` (refill);
2. `leaveEvent` for an ordinary active participant;
3. `requestHostTransfer` then `respondHostTransfer(... accept)`; and
4. `leaveEvent` for the former host.

After each completed AC03 transition it compares the baseline with **all** event bindings (binding ID, provider event ID, desired state, complete desired payload), current proposal ID, exact start/end timestamps, and event-wide create/cleanup job counts. It separately asserts the expected host and active-member count (4, 3, 3, 2). This directly supplies the TEST-MATRIX observation that was missing in R1: actual commands preserve the existing time and remote ID and do not schedule replacement work. A real Discord HTTP response is intentionally outside this local-D04a test and remains AC07/D04b, not a weakened substitute for the state assertion.

## Acceptance-criterion verdicts

| Criterion | Verdict | Direct and inherited evidence |
| --- | --- | --- |
| AC01 — future current final only | PASS | R1 independently exercised finalization, disabled/past/rollback and race paths in its full 252-test PostgreSQL run. Application sources are byte-identical in R2; fresh full suite is 253/253. |
| AC02 — cancellation/reschedule and late cleanup | PASS | R1 directly exercised transaction cleanup, late-create receipt, predecessor cleanup and new-final race paths. Those sources are byte-identical; fresh full suite is 253/253. |
| AC03 — refill/leave/transfer preserve time and ID; Interested independent | PASS | Fresh targeted real-PostgreSQL state run: 11/11, including the named command-driven preservation scenario; fresh full suite: 33 files / 253 tests. The new assertion is stronger than R1's static path review because it snapshots every binding/provider ID/payload, time/proposal, and create/cleanup counts after each transition. Interested remains deliberately outside app participation/consent paths under the immutable R1 application source review; live Interested behavior is AC07. |
| AC04 — durable attempt/recovery | PASS | R1's independently executed worker/state/race coverage verified durable attempt receipts, reconcile-only ambiguous create, lease recovery, marker 0/1/many, operator release and late-ID cleanup. Source is unchanged; fresh full suite passes. |
| AC05 — limits/errors, DM independence, web states | PASS | R1 independently executed HTTP-worker controls (401/403/404/429/5xx, local/global controls, retry budget and DM-loop independence) plus 92/92 Playwright covering failures, stale refresh, permissions, keyboard, mobile and SSR/client navigation. Relevant sources are byte-identical; fresh local suite/typecheck/lint pass. |
| AC06 — admin/public boundary | PASS | R1 independently executed server/admin authorization and 92/92 browser checks; source review verified minimal payload and server-only boundary. R1's built-public-output scan found no Node/database/Discord-secret imports. Relevant application/browser sources are byte-identical; fresh typecheck/lint/design/diff gates pass. |
| AC07 — real Discord guild | **NOT RUN (D04b)** | No Discord HTTP, token, guild, or production provider was used in R2. `LIVE-VERIFICATION.md` remains the required evidence source. This is not a D04a failure, but it prevents closing #36. |

## Fresh R2 commands and results

All PostgreSQL work used only the user-approved task-created container endpoint `postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test`; no actual `55432`, IPv4 `55433`, real Discord HTTP, or credentials were used.

- `TEST_DATABASE_URL='…@[::1]:55433/game_schedule_test' pnpm test` — exit 0; **33 files, 253/253 tests PASS**, 29.76 s. Log: `/private/tmp/d04-verifier-r2-test.log`.
- `TEST_DATABASE_URL='…@[::1]:55433/game_schedule_test' pnpm exec vitest run tests/discord-events-state.integration.test.ts --reporter=verbose` — exit 0; **1 file, 11/11 PASS**, including the named AC03 scenario. Log: `/private/tmp/d04-verifier-r2-ac03.log`.
- `pnpm typecheck` — exit 0. Log: `/private/tmp/d04-verifier-r2-typecheck.log`.
- `pnpm lint` — exit 0; **0 warnings, 0 errors**. Log: `/private/tmp/d04-verifier-r2-lint.log`.
- `python3 scripts/sync_design.py --check` — exit 0; **2 artifacts, 18 color tokens**. Log: `/private/tmp/d04-verifier-r2-design.log`.
- `git diff --check` — exit 0. Log: `/private/tmp/d04-verifier-r2-diffcheck.log`.

R1's unchanged-source evidence, inspected from `/private/tmp/d04-verifier-r1-*.log`, remains: backend **33 files / 252 PASS**, Playwright **92/92 PASS**, build exit 0, production verification exit 0, and typecheck/lint exit 0. R2 did not rerun build, production smoke, client-boundary scan, or Playwright because the R1→R2 source manifest proves their application/browser/config inputs unchanged; the sole test-file addition is covered by the fresh R2 suite.

## Remaining risks / stop condition

- The full suite still emits pg's existing warning about concurrent `client.query()` calls becoming unsupported in pg 9. It does not fail these tests, but remains a future compatibility risk.
- Actual Discord API permissions, External-event visibility, provider rate-limit behavior, real create/cancel/reconfirm, and Interested separation require the D04b live-guild procedure. Do not claim actual-provider success and do not close #36 until its recorded AC07 evidence passes.
