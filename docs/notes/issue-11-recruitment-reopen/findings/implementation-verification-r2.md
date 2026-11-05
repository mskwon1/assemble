# T11 독립 구현 검증 — Round 2

- **검증일**: 2026-11-05
- **기준**: main `1dfd7a5` 이후 `feature/issue-11-recruitment-reopen` 작업 트리
- **판정**: PASS
- **범위**: Round 1 뒤 마지막 자리 브라우저 경쟁 assertion 보정, PRD AC1–AC5, TDD §6·§9 및 필수 repository gate

## Round 2 변경 경계

`implementation-verification-r1.md`에 기록된 최초 focused-browser 실패(두 stale page의 즉시 DOM count가 `[0,0]`)와 그 원인은 그대로 보존되어 있다. Round 2에서 검토한 후속 변경은 `tests/e2e/recruitment-reopen.spec.ts`의 그 assertion뿐이다. 앱 source의 T11 변경 파일은 R1 기록 시각보다 앞서고, 이 E2E 파일만 뒤에 갱신되었다.

보정한 시험은 두 stale final-vacancy page에서 같은 버튼과 확인 action을 `Promise.all`로 동시에 실행하는 원래 경쟁을 보존한다. 이어서 실제 PostgreSQL에서 정확히 2 active participants, 2 agree votes, final phase, 2 reminders를 확인한다. 그 뒤 DB가 반환한 실제 신규 participant member ID로 승자 page를 고르고 roster `2/2명` 표시를 기다리며, 반대 page의 열린 dialog에는 최신 상태 오류가 보여야 한다. 따라서 새 대기는 성공을 재시도하거나 DB/one-winner/stale proposal 조건을 약화하지 않고, commit 뒤 browser reload가 끝나기 전 DOM을 읽던 race만 제거한다.

## 수용 기준 대조

| 기준 | Round 2 직접 근거 | 결과 |
| --- | --- | --- |
| AC1 | full backend 23 files/165 tests와 focused browser의 leave → host-only reopen flow가 자동 재오픈 없이 명시적 재오픈을 확인한다. 현재 source의 `reopenRecruitment`는 event lock 뒤 host, closed, cancelled, 기간, 시작 시각, capacity를 검사한다. | PASS |
| AC2 | focused browser 3회 반복에서 pre-final reopen은 reopen 시 request를 추가하지 않고, join/close 뒤에만 새 request를 만든다. backend 전체 회귀와 `beginAvailabilityRound` source 검토는 closed original round의 active current participation draft만 새 round로 복사하는 경계를 확인한다. | PASS |
| AC3 | full backend와 focused final-refill browser가 final proposal/time 및 기존 agreement를 보존한 새 participant agree를 확인한다. `acceptFinalTime`은 locked current final proposal ID를 검사하고 participation/vote/outbox를 한 transaction에 저장한다. | PASS |
| AC4 | focused final-refill browser가 capacity 도달 후 closed/final과 정확히 2 reminders를 확인한다. source상 final open의 manual close는 recruitment status만 closed로 만들고 finalizer를 호출하지 않으며, 신규 participation ID만 reminder enqueue filter로 전달한다. | PASS |
| AC5 | 보정한 stale-page race를 포함한 focused browser 3회 반복(21/21)과 full browser 72/72가 통과했다. 경쟁 assertion은 DB winner를 oracle로 사용하고 성공 roster와 패자 stale-state dialog를 모두 기다린다. backend full suite도 165/165다. source의 event `FOR UPDATE`, current proposal ID comparison, exact command receipt path를 확인했다. | PASS |

## Fresh execution evidence

- `pnpm exec playwright test tests/e2e/recruitment-reopen.spec.ts --repeat-each=3 --reporter=list` — **PASS, 21/21**. Assigned browser server `127.0.0.1:3100` and isolated PostgreSQL `127.0.0.1:55433`; stdout: `/private/tmp/t11-r2-focused.log`.
- `pnpm exec playwright test --reporter=list` — **PASS, 72/72** in 53.8s. This is the final full-suite result, read from captured stdout rather than `.last-run.json`: `/private/tmp/t11-r2-full-e2e.log`.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm test` — **PASS, 23 files / 165 tests**; stdout: `/private/tmp/t11-r2-backend.log`.
- `pnpm typecheck` — PASS.
- `pnpm lint` — PASS, 0 warnings/errors.
- `pnpm build` — PASS. Post-build scan of `.output/public` found no scanned Node builtin, `pg`, database-url, or event-service reference, confirming the server-function dynamic import boundary remains out of the client bundle.
- `pnpm verify:production` — PASS; two local production start/stop smoke cycles completed.
- `python3 scripts/sync_design.py --check` — PASS, 2 artifacts / 18 color tokens.
- `git diff --check 1dfd7a5` — PASS. `git diff --name-status 1dfd7a5` shows the expected uncommitted T11 implementation/docs/tests plus no `.env`, runtime environment, or provider-credential file. Accepted ADR-0001 has no diff. Task README and INDEX both remain `리뷰`, dated 2026-11-05, with the same one-line summary.

The browser tests use local sessions, the product server functions, and the assigned real PostgreSQL database. They make no actual Discord/provider DM call. T10b provider-DM verification remains a separate, deliberately uncompleted item.

## Non-blocking observations

- The full browser stdout still contains pre-existing dev-server `ResizeObserver` and intentional aborted-request (`ECONNRESET`) diagnostic lines. All 72 Playwright assertions passed; this report does not claim an error-free dev-server log.
- The successful test correction removes the observed display-refresh flake in three fresh repetitions. Timing-sensitive browser rendering should still be watched in CI, but no current T11 acceptance failure was reproduced.

## Stop condition

The second and final independent implementation-verification round is **PASS**. No application source, test source, primary task document, staging area, or commit was modified by this verifier; this findings file is the sole Round 2 artifact. Repository state remains **리뷰** until the owner handles PR/CI/merge.
