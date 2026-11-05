# R1 경계 시험 보강

- **일자**: 2026-11-05
- **범위**: 제안 명령의 PostgreSQL 경계 회귀 시험
- **변경 시험**: `tests/proposals.boundaries.integration.test.ts`

## 직접 근거

- `revives only the current unanswered expired request while a deadline extension preserves every excluded row`는 같은 이벤트에서 이전 제안을 거절해 새 회차·새 제안을 만든 뒤 기한을 연장한다. 현재 미응답자의 `cancelled/expired` 요청만 scheduled로 복원하며, 응답 완료·탈퇴·delivered·terminal failure·다른 취소 사유와 이전 제안의 요청은 행 전체 snapshot이 바뀌지 않는지 검사한다.
- `keeps proposal start and deadline caps strict at equality, but host reject reopens after either boundary`는 기본 기한의 정확히 24시간 cap, 시작 시각 cap, 기한/시작 동시 경계에서 agree/final 차단, 그리고 방장의 deadline 후·start 후 재조율을 실제 명령으로 검사한다.
- `serializes last agree, reject, leave, and cancel with receipts matching returned results and a valid finalization`는 네 명령의 실제 경합 결과와 성공 receipt의 저장 JSON 동등성, 실패 명령의 receipt 부재, 실제 event/proposal/활성 동의 집계 및 확정 안내 semantic uniqueness를 검사한다.
- `creates one valid final notice per current recipient when duplicate last agrees race a departure`는 동일 마지막 agree 명령을 동시에 재시도하고 동의한 참여자의 탈퇴를 함께 실행한다. 최종 current roster의 전원 동의와 recipient별 한 개의 확정 안내를 검사한다.
- `deduplicates concurrent identical proposals and rolls event pointers back with the proposal transaction`는 동일 propose 명령의 반환값/제안/방장 vote/요청/receipt 단일성을 검사하고, 호출자 rollback 뒤 event phase·proposal pointer·round pointer와 모든 관련 행이 원복되는지 검사한다.

## 검증 기록

- `pnpm exec tsc --noEmit --pretty false` — 통과.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm vitest run tests/proposals.boundaries.integration.test.ts` — 1 파일, 5 tests 통과.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm test` — 20 파일, 137 tests 통과.
- `pnpm lint` — 0 warnings/errors.
- `git diff --check -- tests/proposals.boundaries.integration.test.ts docs/notes/issue-9-proposal-consent/findings/boundary-r1-fixes.md` — 통과.

## R2 보정

처음 보강한 동시 final/탈퇴 시험은 `Promise.all`의 실제 순서를 고정하지 못했는데도 전체 확정 안내 행 수를 2개로 단정했다. final이 먼저 잠금을 얻으면 당시 현재 인원 3명에게 만든 이력 행은 남고, 탈퇴한 수신자의 행은 worker의 `event-confirmed.v1` handler가 `stale_confirmation`으로 취소하는 것이 올바른 계약이다.

보정 시험은 두 PostgreSQL client와 event row lock으로 순서를 고정한다. final 뒤 leave는 이력 3개·현재 2개를 확인한 뒤 실제 production handler와 외부 Discord adapter stub을 통해 탈퇴자에게는 전송하지 않고 `stale_confirmation` 취소되는지 확인한다. leave 뒤 final은 현재 인원 2명에게만 각 1개의 확정 안내를 만드는지 확인한다. 동일 last-agree command의 재호출도 같은 저장 receipt를 반환한다.

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm vitest run tests/proposals.boundaries.integration.test.ts` — R2 보정 후 1 파일, 6 tests 통과.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm test` — R2 보정 후 20 파일, 138 tests 통과.
- `pnpm typecheck`, `pnpm lint`, `git diff --check` — R2 보정 후 통과.
