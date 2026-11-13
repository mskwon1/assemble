# W01 local acceptance-plan verification R1 — 2026-11-13

## Verdict

- **FAIL —** the plan preserves the W01 scope and correctly separates local web proof from Discord/T14/provider proof, but it does not yet make AC2's four-width claim auditable for all required web entry points. Correct the coverage matrix before application implementation.

## Claim and criteria

The plan must turn PRD AC1--AC4, TDD §7/§9, and `docs/surfaces.md` into a local-browser execution plan that:

1. covers the full web-only flow without treating provider verification as local proof;
2. gives reproducible evidence for 360/390/430/1280px, keyboard/manual input, 44px targets, overflow, sticky-action overlap, long game names, and avatar failure;
3. connects each loading/error/stale/draft/permission condition to an actual test or a named addition;
4. keeps real PostgreSQL, production verification, design generation, SSR/client navigation, evidence, and independent verification in the completion gate; and
5. does not mark W01 or an external `b` condition complete in advance.

## Evidence

- `ACCEPTANCE-PLAN.md` — explicitly retains provider, real-device, and deployment proof for D01--D04 `b`/T14; it does not claim W01 completion.
- `ACCEPTANCE-PLAN.md` steps 1, 4, and 5 — require a coverage artifact, fresh `CI=true`/retry-free browser execution against PostgreSQL, backend/type/lint/build/production/design checks, screenshots, and a separate verifier.
- `docs/surfaces.md` and `docs/notes/issue-24-complete-web-acceptance/TDD.md` — require the broader behavior cited by the plan: web-only completion, all four widths, keyboard/manual entry, status/error recovery, SSR/client navigation, and local/provider separation.
- `tests/e2e/ui.spec.ts` — proves the existing 360/390/430/1280 loop is home-only, as the plan states.
- Existing feature evidence is substantial and suitable for reuse: `identity.spec.ts`, `discord-delivery.spec.ts`, `games.spec.ts`, `recruitment*.spec.ts`, `availability*.spec.ts`, `proposals.spec.ts`, `calendar.spec.ts`, `reschedule.spec.ts`, `host-transfer.spec.ts`, and `discord-events.spec.ts` contain real-browser flows rather than static mockups.
- `git diff --check` — passes for the planning changes.

## Required correction

Before implementation, revise the AC1--AC4 table or the step-1 coverage-artifact requirements to include an auditable row for every required surface and state. At minimum:

1. Replace the ambiguous/nonexistent `discord-settings` label with the actual `discord-delivery.spec.ts` and include `notifications.spec.ts` for DM failure visibility.
2. Add `games.spec.ts` and the three availability suites to the AC1/AC3 source list; identify the exact planned row for search loading/empty/error, profile image fallback, draft preservation, and each relevant permission/stale/expiry condition.
3. For AC2, list each omitted required entry point—login/invitation administration, recruitment creation/home, detail, availability editor, proposal response, calendar, settings/DM readiness, final-vacancy/reopen, host transfer, and publication administration—and either assign four-width/keyboard/touch evidence or document the shared component/previous test that provides equivalent proof. The current “representative 5 screens × 4 widths” does not demonstrate that all web-required actions are visible and operable at every required width.
4. State how the planned 44px measurement selects every required action on each representative screen, and name the test artifact/selector convention. Role-based clicking alone does not prove target size.
5. Name the planned screenshot directory and the route/state captured for AC4, including long game name and avatar fallback, so generated design checks and browser evidence remain distinguishable.

## Gaps

- No browser/database command was run: this is a pre-implementation document gate and the shared test DB/browser lease remains with D01.
- The plan names `findings/web-coverage.md` as a future artifact but currently lacks the exact row-level traceability needed to prove all AC1--AC4 conditions.

## Risks

- Starting implementation from the current representative-screen list could leave responsive regressions in invitation, creation, final-vacancy, transfer, or publication screens unmeasured while reporting AC2 as complete.
- This report does not review app behavior or the prior calendar PR; it only rejects the current W01 continuation plan until its coverage contract is complete.
