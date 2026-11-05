# T09 구현 독립 검증 1라운드

- **일자**: 2026-11-05
- **검토자**: `t09_final_verifier_r1` (구현과 분리)
- **대상**: `de1c488` 이후의 T09 미커밋 변경
- **판정**: **FAIL** — 구현과 자동 게이트는 대체로 통과했지만, 승인된 TDD/웹 계약의 직접 실행 근거가 일부 빠져 있다.

## 수용기준 대조

| 기준 | 판정 | 근거 |
| --- | --- | --- |
| 방장만 현재 회차의 전원 제출·공통 후보·미래 30분 시각을 제안하고 방장 동의를 기록한다 | 충족 | `proposals.ts`의 event lock·current roster 재계산·slot/duration 검사와 `tests/proposals*.integration.test.ts`의 host/slot/round/1인 경계가 실제 PG에서 통과했다. |
| 현재 참여자 전원 동의가 final을 만들고 최소 인원은 권고값이며 1인도 final 가능하다 | 충족 | 공통 finalizer가 현재 `left_at IS NULL` 인원과 agree를 비교한다. 1인/leave final과 동의 흐름을 실제 PG와 브라우저에서 확인했다. |
| 거절은 새 입력 회차와 초안만 남기고 stale·기한·취소 경계를 보존한다 | 부분 충족 | reject/reopen/stale/expired agree/UI는 실제 경로로 확인했으나, 브라우저 재조율 사례는 제목과 달리 참가자가 먼저 agree하지 않은 상태에서 reject한다. 방장 자동 agree의 "시간이 어려워졌어요" 경로를 직접 증명하지 않는다. |
| 동시 명령·receipt·deadline/leave finalizer가 일관되다 | 부분 충족 | event row lock, post-lock clock, exact replay, rollback은 실제 PG에서 실행했다. 그러나 race test는 단일 proposal에서 `final <= 1`, receipt `<= 4`만 확인해 성공/실패 결과와 최종 row·outbox의 정확한 조합을 판별하지 않는다. |
| outbox가 원자적이고 무효 DM은 보내지 않으며 홈 요청을 보인다 | 부분 충족 | rollback/no HTTP, worker의 rejected request cancellation, home request 영역은 실행됐다. 다만 deadline 복구의 여섯 상태를 모두 보존한다는 직접 증거가 부족하다. |

## 보강이 필요한 직접 시험

1. **교차 시간대의 제안과 기한** — `tests/e2e/proposals.spec.ts`의 UTC host / Los Angeles guest 사례는 host가 제안하고 LA 사용자가 동의할 뿐이다. 두 browser timezone에서 같은 KST 시작과 기한을 입력하고 DB의 `starts_at`/`deadline_at`가 동일 instant인지 각각 검증해야 한다. 기존 availability의 교차 시간대 시험을 proposal 입력/기한 변경에 그대로 대체할 수 없다.
2. **hydration·응답자·terminal 화면** — 360px 사례는 hydration 전에 버튼이 비활성인지 검사하지 않는다. proposal focus route에 대한 nonparticipant/탈퇴 participation 접근도 없다. "pending or final" 취소 테스트는 pending만 만들고 final 취소를 만들지 않는다. 각각 실제 SSR/direct URL/reload 또는 browser session으로 보강한다.
3. **재조율 사용자 흐름** — UI 테스트에서 guest는 proposal을 agree하지 않은 채 reject한다. 이미 agree한 참가자와 방장 자동 agree가 명시적으로 재조율하는 화면·명령을 확인한다.
4. **deadline 복구의 상태 보존/제외** — acceptance test는 leased job의 token을 before/after 비교하지 않고 `expect.any(String)`만 쓴다. attempt/next-attempt/lease expiry 등 보존 필드도 확인하지 않는다. 또한 delivered, permanent failure, 다른 취소 사유, answered recipient, old proposal이 expired cancellation이라도 revive되지 않는 직접 PG 사례가 없다. TDD §9의 보존/복원 표를 각 대상 row와 함께 검사한다.
5. **current roster 후보** — post-leave candidate 시험의 모든 참여자가 같은 범위를 제출하므로, 떠난 참여자의 범위가 이전 교집합을 좁혔다가 탈퇴 뒤 넓어진 후보를 방장이 제안할 수 있다는 인과를 보이지 않는다. 서로 다른 submitted ranges로 보강한다.
6. **경합 결과** — agree/reject/leave/cancel 동시 호출은 각 결과, event/proposal 상태, responses, outbox, receipts의 허용된 최종 조합을 검사해야 한다. 단순 상한 count는 final/outbox 중복·잘못된 성공 응답을 충분히 배제하지 못한다.

## 실행 게이트

- `pnpm typecheck` — 통과.
- `pnpm lint` — 통과, 0 warnings/errors.
- `python3 scripts/sync_design.py --check` — 통과, 2 artifacts/18 color tokens.
- `git diff --check` — 통과.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm test` — 19 files, 132 tests 통과.
- `pnpm test:e2e` — 56 tests 통과. `ResizeObserver`와 aborted request 관련 dev-server 로그는 있었으나 Playwright failure는 없었다.
- `pnpm build` — 통과.
- `pnpm verify:production` — 두 로컬 production smoke server 통과.
- `.output/public`에서 `pg`, `node:`, `fs`, `path`, `crypto` import/require 검색 — 결과 없음.

## 경계와 다음 단계

실제 Discord 제공자 전송은 T09 범위 밖이며 여기서 성공으로 주장하지 않았다. 위 보강 테스트를 구현한 뒤, 변경하지 않은 새 verifier가 PostgreSQL·E2E·build 게이트를 다시 실행해야 한다. 이 판정은 소스 결함의 단정이 아니라, TDD가 요구한 직접 수용 증거가 아직 없다는 의미다.
