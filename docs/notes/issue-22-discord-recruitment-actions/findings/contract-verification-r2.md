# D02a 구현 계약 독립 검증 R2

- 검증일: 2026-11-13
- 대상: D02a PRD/TDD/ADR/TASKS, `IMPLEMENTATION-CONTRACT.md`, `TEST-MATRIX.md`, R1 기록과 현재 D01a source snapshot
- 판정: **FAIL** — R1의 message lifecycle, page retirement, canonical origin 문제는 구체화됐다. 그러나 guild component의 신뢰된 `purpose`를 registry handler까지 전달하는 데이터 흐름이 아직 정의되지 않아, 현재 계약만으로는 raw `custom_id` dispatch를 금지하면서 실제로 목적별 handler를 선택할 수 없다. D01a 최종 PASS·merge도 여전히 별도 선행 조건이다.

## R1 보완 확인

| R1 항목 | 판정 | 직접 근거 |
| --- | --- | --- |
| inbox/source context | 충족 | 계약 16행은 inbox ID와 source scope를 `InboxJob → execute → handler`로 immutable 전달하도록 정한다. 현재 D01의 `InteractionCommand`는 아직 actor/command/payload/client만 받으므로 이는 D02의 명시적 interface 전이이다. |
| response message activation | 충족 | 계약 28–34행은 type 5 component response가 새 ephemeral response라는 전제, PATCH 성공 message ID 검증, pending binding 활성화·inbox 완료의 lease-fenced 단일 transaction, crash 재PATCH를 명시한다. 공식 근거도 `API-RESEARCH.md`에 남아 있다. |
| 이전 페이지 폐기 | 충족 | 계약 32행과 matrix 14행이 source inbox binding retire, 예상 업무 실패 시 다른 버튼 유지, 이미 접수된 이전 inbox의 worker-time 거절을 명시한다. |
| canonical link | 충족 | 계약 53행과 matrix 19행은 기존 `notifications.ts`와 같은 `BETTER_AUTH_URL` origin validation, userinfo/protocol/Host/options 주입 거절, 미설정 link 생략을 요구한다. |

## FAIL — 목적 dispatch 경로가 미결정

현재 D01 source의 component admission은 `custom_id`를 `command_name`으로 저장하고 (`src/modules/discord/interactions.server.ts:202–231`), `execute`는 그 `command_name`으로 registry handler를 고른다 (`:328–330`). `InboxJob`에는 `actionBindingId`가 있지만 handler input에는 포함되지 않는다 (`:20–27`, `:304–330`). D02 계약은 action binding에 `purpose`를 추가하고 “raw custom ID가 아니라 DB의 신뢰된 purpose”로 dispatch한다고 요구한다 (계약 17·24행). 하지만 16행의 새 handler input에는 purpose도 actionBindingId도 없고, ingress가 DB binding purpose를 읽어 `command_name`에 저장한다는 규칙도 없다.

그러므로 구현자는 다음 중 어느 것을 authoritative dispatch key로 쓸지 결정할 수 없다.

1. ingress가 actor/scope/active binding을 lock한 뒤 binding purpose를 읽어 inbox `command_name`에 저장하고 raw custom ID/binding ID를 digest에만 남길지;
2. inbox에 별도 immutable `binding_purpose`를 저장해 `InboxJob`과 `InteractionCommand`에 전달할지; 또는
3. actionBindingId를 handler input에 전달하고 handler가 outer transaction의 locked binding purpose를 읽을지.

각 선택은 duplicate comparison, worker-time revalidation, unknown-purpose denial, registry key와 receipt replay에 영향을 준다. 현재 입력에는 raw custom ID도 binding ID도 purpose도 없으므로 handler가 안전하게 보완 조회할 수도 없다. 이는 AC1 component action과 matrix의 “wrong purpose” 시험을 구현 불가능하게 만드는 설계 공백이다.

필수 보완은 한 authoritative 경로를 계약에 고정하는 것이다. 권장 최소안은 ingress가 binding row에서 purpose와 binding ID를 함께 읽고, `command_name=purpose` 및 raw `custom_id`/binding ID 포함 digest를 원자적으로 저장하는 방식이다. `InboxJob`과 `InteractionCommand`에는 `actionBindingId`와 `bindingPurpose`를 immutable으로 전달하고, worker는 locked binding의 purpose가 stored purpose와 같은지도 재검사한다. migration, unknown/NULL purpose deny, exact duplicate와 altered custom ID/purpose의 결과를 matrix에 추가해야 한다.

## 근거와 한계

- `src/modules/events/service.ts:74,91,92,107,119`는 caller-owned `PoolClient`와 event locking을 제공하므로 SAVEPOINT와 web/Discord last-slot race 계획의 기반은 있다.
- `src/modules/events/internal/command.server.ts:16–28`은 placeholder result를 만들므로 계약 19행의 EventError savepoint가 필요하며 matrix 10행이 이를 실제 PG로 요구한다.
- 이 검토는 문서/현재 source의 정합만 확인했다. DB, HTTP provider, Discord API 호출 및 실제 구현 검증은 수행하지 않았다.

## 다음 게이트

R2가 두 번째 공식 설계 검증이다. 위 목적 dispatch 결정을 계약과 matrix에 반영한 뒤에는 추가 verifier round가 아니라 D02 계획을 다시 수립해야 한다. 그 뒤에도 D01a 독립 PASS 및 merge 전에는 D02a 구현을 시작할 수 없고, D02b 실제 제공자 검증은 완료로 세지 않는다.
