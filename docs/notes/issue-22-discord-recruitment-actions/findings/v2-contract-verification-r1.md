# D02a v2 구현 계약 독립 검증 R1

- 검증일: 2026-11-13
- 대상: PRD·TDD·ADR-0001·TASKS, `IMPLEMENTATION-CONTRACT.md`, `TEST-MATRIX.md`, 이전 R2 FAIL 기록과 merged D01a source (`0210991`, D01 merge `8d9b61a` 포함)
- 판정: **PASS — D02a를 구현할 준비가 된 계약이다.** 이 판정은 D02a 구현/실제 Discord 제공자 성공이 아니라, 이전 R2의 purpose dispatch 공백을 해소한 계획의 준비성 판정이다.

## 이전 R2 차단 사항

이전 FAIL은 binding purpose가 DB에 생겨도 ingress, inbox, worker, handler 중 어디가 그 값을 권위 있게 전달·검증하는지 정하지 않은 점이었다. v2는 한 경로로 고정했다.

1. ingress가 lock한 binding의 `purpose`를 inbox `command_name`에 저장한다.
2. 같은 트랜잭션에서 binding ID, raw custom ID, 저장 purpose와 서버 payload를 digest에 묶는다.
3. worker가 binding을 다시 lock해 ID·actor·source·message·expiry·consumption과 `binding.purpose === inbox.command_name`을 확인한다.
4. 검증을 통과한 command_name만 component registry key로 사용하고, handler에는 immutable actionBindingId/bindingPurpose를 전달한다.

따라서 raw custom ID는 admission/digest 용도이며 dispatch key가 아니다. nullable legacy/unknown purpose 및 변조된 raw custom ID·actor·scope의 거절과, binding purpose가 수신 뒤 바뀌는 경우의 worker terminal 처리도 matrix에 명시돼 있다. 이는 현재 D01의 `receive`가 raw custom ID를 command_name에 저장하고 worker가 그 이름을 registry key로 쓰는 지점(`src/modules/discord/interactions.server.ts:215-241`, `317-340`)을 D02에서 필요한 방향으로 정확히 전환한다.

## 수용 기준과 구현 가능성

| 기준 | 판정 | 근거 |
| --- | --- | --- |
| AC1 공통 업무 명령 | 충족 | D02는 `createEvent`, `joinEvent`, `leaveEvent`, `closeEvent`, `acceptFinalTime`에 inbox-owned PoolClient를 전달한다. 현재 `EventCommandContext.client`/`withEventTransaction`이 caller transaction을 재사용한다. |
| AC2 현재 권한·ready·마지막 자리 | 충족 | 기존 event functions는 event row lock·ready·capacity 검사를 한다. 실제 PG의 웹/Discord 마지막 자리 경합을 matrix에 요구한다. |
| AC3 오래된 카드 | 충족 | proposal ID, expectedParticipationId, host/current state 재검사 및 stale binding matrix가 있다. `leaveEvent`의 expected participation ID 추가와 stable idempotency payload 포함도 명시돼 있다. |
| AC4 ephemeral·안전한 링크 | 충족 | type5/flags64, structured receipt, allowed_mentions 빈 목록, 검증된 `BETTER_AUTH_URL` origin만 쓰는 링크 정책과 설정 부재 처리 경계가 구체적이다. D02b 실연동은 별도다. |
| 예상 오류 원자성 | 충족 | outer binding claim 뒤 SAVEPOINT, EventError만 rollback-to-savepoint 후 failure receipt, 다른 오류/receipt 오류 전체 rollback을 정했다. 이는 current `existingCommand`가 결과 placeholder를 먼저 만드는 동작과 맞는다. |
| response/binding lifecycle | 충족 | type5 component response의 새 ephemeral message와 source message를 구분하고, PATCH 결과 message ID 검증·pending binding 활성화·source retirement·inbox completion을 lease-fenced 하나의 후속 transaction으로 묶었다. crash는 receipt로 PATCH만 재시도한다. |
| 목록/자동완성/등록 | 충족 | page size 4·stable cursor, caller-client game search 최대20·ACK transaction autocomplete, owned-only individual command registration dry-run/`--apply` 경계가 있다. 기존 웹 전체 목록의 동작을 축소하지 않는 점도 명시돼 있다. |

## 직접 확인한 현재 기반

- `src/modules/discord/interactions.server.ts`의 inbox에는 action binding ID·source message·command name이 이미 있고, worker는 caller-owned DB transaction 안에서 handler와 receipt를 처리한다. D02 contract의 additive migration/type transition은 그 저장형 모델과 충돌하지 않는다.
- 현재 schema/migration은 `guild_component`, binding purpose/source, response activation을 아직 갖지 않는다. 계약은 이를 기존 applied migration 변경이 아닌 additive migration으로 한정한다. 따라서 이는 현재 구현 결함 판정이 아니라 D02 구현 산출물이다.
- `src/routes/api/discord/interactions.ts`와 `src/worker/index.ts`는 지금 기본 registry를 호출한다. composition root를 만들고 route/worker 모두에 동일 명령/purpose registry를 명시 주입한다는 계약이 있어 D01 core→D02 runtime cycle을 요구하지 않는다.
- `pnpm typecheck` — PASS. 이 결과는 현재 D01 merged source의 타입 기준선이며, 계획된 D02 interface migration의 완료 증거는 아니다.

## 한계와 다음 게이트

- `guild_component` admission, versioned receipt/message ID, purpose columns, event adapters, registration CLI는 아직 구현되지 않았다. 이 문서는 그 구현을 시작할 수 있다는 판정일 뿐이다.
- D02a 구현 때 TEST-MATRIX의 actual PostgreSQL/HTTP fake tests를 수행하고, 구현자와 다른 verifier가 다시 acceptance gate를 판정해야 한다.
- D02b의 실제 app/guild/HTTPS interaction, command registration, provider UI 동작은 D02a PASS와 별개로 미완료다.
