# T11 독립 구현 검증 — Round 1

- **검증일**: 2026-11-05
- **기준**: `1dfd7a5` 이후 `feature/issue-11-recruitment-reopen` 작업 트리
- **판정**: PASS
- **범위**: PRD AC1–AC5, TDD §6·§9, ADR-0002, WEB-CONTRACT 및 변경 소스·시험

이 검증은 구현자가 보고한 결과를 근거로 삼지 않고, verifier가 별도 `TEST_DATABASE_URL`의 PostgreSQL `127.0.0.1:55433`과 Playwright `127.0.0.1:3100`에서 다시 실행했다. 실제 Discord 제공자 DM(T10b)은 이번 T11 판정의 조건이 아니며 완료로 기록하지 않는다.

## 수용 기준 대조

| 기준 | 독립 확인 근거 | 결과 |
| --- | --- | --- |
| AC1 — 탈퇴 자동 재오픈 금지, 방장만 빈자리 재오픈, 취소·시작·기간 종료 거절 | `leaveEvent`는 모집 상태를 바꾸지 않고, `reopenRecruitment`는 event lock 뒤 host/closed/cancelled/period/current proposal start/capacity를 확인한다. focused PG 18개와 전체 backend 165개가 통과했다. | PASS |
| AC2 — 이전 round/proposal/request 종료, draft 보존, 재마감 때만 새 24시간 round와 동일 participation draft 복사 | `reopenRecruitment`가 closed round와 recoverable request만 종료하고 `uncoordinated/open`으로 전환한다. `beginAvailabilityRound`가 새 round·24시간 기한을 만들고 활성 동일 participation의 `draft`만 복사한다. old round save, old proposal `answerProposal`, rejoin 새 participation 및 terminal outbox 보존을 real PG 시험이 검증했다. focused browser는 재오픈 직후 request 없음과 재마감 뒤 request 생성을 실제 UI로 검증했다. | PASS |
| AC3 — final 재오픈/수동 재마감이 시간·동의·calendar·기존 outbox를 보존하고 새 사람만 정확한 proposal에 동의 | `open/final` 수동 close는 모집 상태만 닫고, 별도 `acceptFinalTime`이 lock 후 current final proposal·future start·readiness·capacity를 검사한다. 실제 PG snapshot 시험이 final proposal/time, old vote, calendar, old retry/attempt fields를 보존하고 새 participation의 agree/job만 추가함을 확인했다. | PASS |
| AC4 — 정원 도달은 모집만 닫고, 새 참가자에게만 확정 안내·미래 24h/1h reminder | `acceptFinalTime`은 participation/vote/update/outbox를 한 transaction에서 저장하고 finalizer를 호출하지 않는다. strict 25h/exact-24h/exact-1h boundary tests, manual close snapshot, and focused/browser final-refill flows all passed. | PASS |
| AC5 — stale proposal, last-slot/concurrent close-cancel, exact receipt, rollback, existing notification non-resend | race suite uses two real PG connections, held `FOR UPDATE`, and requires `pg_blocking_pids` to observe the blocked contender before release. It passed last-slot, both close/cancel orders, exact replay/different payload rejection, and trigger-induced rollback snapshots including receipt/version/jobs/outbox attempt fields. | PASS |

## Fresh execution evidence

- `TEST_DATABASE_URL=<127.0.0.1:55433/game_schedule_test> pnpm exec vitest run tests/recruitment-reopen.integration.test.ts tests/recruitment-reopen-races.integration.test.ts` — PASS, 2 files / 18 tests. The first non-escalated attempt was sandbox-blocked before a test body could connect; the recorded PASS is the permitted isolated-DB rerun.
- `pnpm exec playwright test tests/e2e/recruitment-reopen.spec.ts` — one initial run had 6/7 PASS and one display assertion race; a fresh targeted rerun passed, then the same scenario passed 5 consecutive `--repeat-each=5` runs.
- `pnpm test` with the same assigned `TEST_DATABASE_URL` — PASS, 23 files / 165 tests.
- `pnpm exec playwright test --reporter=dot` — PASS; Playwright's generated `test-results/.last-run.json` records `{ "status": "passed", "failedTests": [] }` for the fresh full 72-test run.
- `pnpm typecheck` — PASS.
- `pnpm lint` — PASS, 0 warnings/errors.
- `pnpm build` — PASS. A post-build targeted scan found no `node:fs`, `node:crypto`, `node:net`, `node:tls`, `node:child_process`, `pg`, `database-url`, or event service references in `.output/public`.
- `pnpm verify:production` — PASS; two temporary production server start/stop smoke cycles passed.
- `python3 scripts/sync_design.py --check` — PASS, 2 artifacts / 18 color tokens.
- `git diff --check 1dfd7a5` — PASS. Task README metadata and INDEX both show `리뷰`, 2026-11-05, and the identical one-line summary; ADR-0001 has no diff. Diff inspection found no credential material. There is no separate notification-attempt-history table; current schema fields are preserved directly by the rollback snapshot test.

## Source and UI boundary confirmation

- `src/server/events.functions.ts` validates the explicit `proposalId` and keeps the dynamic event-module import behind `createServerOnlyFn`; public client output was scanned after production build.
- `getEventDetail` uses `REPEATABLE READ` for final summary and roster. The invited nonparticipant only receives `finalSchedule` and the explicit accept action; the participant-only proposal link remains hidden.
- The shown `finalSchedule.proposalId` is retained for retries. Server/network errors keep the dialog open, show an error/latest-refresh path, and all mutations are disabled before hydration and while any mutation is pending.
- `ScheduleTimeFacts` is shared by proposal and final-refill views, displaying KST start/end dates and overnight endings. Fresh browser coverage includes SSR, reload, client navigation, 360px overflow, dialog keyboard/focus restoration, and UTC/Los Angeles parity.

## Residual risk

The first full focused browser run did not find the expected closed-roster text on either of two stale final-vacancy pages after the database assertion had already proved exactly one winner. The same exact scenario then passed once and in five consecutive repeat runs; the fresh complete 72-test suite also passed. This is not a current blocker, but it is a potential display-refresh timing flake worth watching in CI.

## Stop condition

T11 implementation acceptance is independently verified. Repository workflow remains correctly at **리뷰** until the main owner completes PR/CI/merge; actual provider DM verification remains a separate T10b item.
