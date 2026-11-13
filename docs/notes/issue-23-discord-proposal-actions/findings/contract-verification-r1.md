# D03a 상세 구현 계약 검증 R1

검증일: 2026-11-13
범위: 구현 전 상세 계획만. 애플리케이션·마이그레이션·DB·Discord 제공자는 실행하거나 변경하지 않았다.

## 판정

**PASS — D03a 구현을 시작할 계약이 충분히 닫혀 있다.**

이번 판정은 이전 일반 계획 검토와 별개로, D02a 병합 기준 `main422dd9f`의 실제 흐름과 D03a의 outbox 소유 binding, status 경로, 업무 명령 경계 및 검증 계획을 대조한 결과다. 구현 완료나 실제 Discord 제공자 성공을 뜻하지 않는다.

## 검증 기준과 근거

| 기준 | 근거 | 판정 |
| --- | --- | --- |
| Pending binding의 소유권·재시도·활성화가 durable한가 | `IMPLEMENTATION-CONTRACT.md`의 Migration0015와 “Pending 발행과 알림 완료”가 `source_outbox_id`, 부분 unique, immutable snapshot, HTTP 밖 전송, 동일 lease+outbox+pending-binding 원자 완료를 명시한다. 현 `src/modules/notifications/service.ts`는 prepare transaction 뒤 HTTP 전송, 별도 finish 구조이므로 이를 확장해야 하는 정확한 경계도 맞는다. | PASS |
| lease 교체/기한/크래시가 stale activation을 막는가 | 계약은 완료 시 `id+lease+leased+unexpired` 재검사, preference→outbox→binding lock 순서, invalid snapshot의 비활성 취소/재평가, HTTP 성공 후 crash 시 stable custom ID/nonce 재시도를 정한다. `TEST-MATRIX.md`가 lease 교체, 강제 rollback, malformed 2xx, duplicate source ID를 각각 검증 대상으로 둔다. Discord nonce가 persistent exactly-once가 아님도 명시했다. | PASS |
| consumed/expired DM만 read-only status로 안전하게 분기되는가 | 계약은 D03 두 purpose만 status policy/registry에 주입하고, DB가 정한 `component_mode`만 사용하며, exact duplicate는 저장 mode를 유지하고 status→action upgrade를 금지한다. 현 D02 type-3/worker는 active/unexpired/unconsumed binding만 허용하는 strict 흐름이므로 D03 범위를 별도 정책으로 한정한 설계가 필요조건을 충족한다. status의 `answerProposal`/claim/retire/new components 금지와 무변경 DB 검증도 매트릭스에 있다. | PASS |
| D02 기본 거절 정책이 보존되는가 | 계약은 기본 D02 policy가 empty/strict이고 unknown purpose·wrong actor/message/channel·inactive binding이 status를 우회할 수 없다고 정한다. D03 purpose 외 policy 확장은 없다. | PASS |
| Discord action이 수신 동의 상태 변화와 원자적으로 결합되는가 | 계약은 `ProposalAnswerInput.expectedDeliveryGeneration`을 optional으로 두되 Discord adapter에서는 필수, 웹은 생략으로 정하고 event lock 뒤 preference `FOR SHARE` generation/ready 상태를 검사한다. 현 `src/modules/identity/discord-delivery.ts`는 consent 변경 시 generation 증가와 confirmation 제거를 수행하므로 이 guard의 필요성과 ordering이 실제 코드와 일치한다. payload에는 제공된 generation만 포함해 기존 웹 idempotency 형태도 보존한다. | PASS |
| T09 기한 이후 정책의 권위가 보존되는가 | `IMPLEMENTATION-CONTRACT.md`, `TEST-MATRIX.md`, Proposed ADR-0002가 모두 "expired DM은 status-only, 웹의 명시적 late reject는 유지, agree/final은 deadline/start 이전"을 명시한다. 이는 T09 Accepted ADR-0002와 `docs/requirements.md`의 정책을 그대로 따른다. architect 제안에 따라 웹 정책을 바꾸는 여지는 남아 있지 않다. | PASS |
| source message retirement와 best-effort UI 정리가 업무 결과를 오염시키지 않는가 | 계약은 inbox owner와 outbox owner를 구분하여 동일 source sibling만 retire하고, 성공 fresh만 retireSource, status는 무retire로 제한한다. 원문 DM `components=[]` PATCH는 commit 뒤 optional injected updater로만 실행하고 실패를 rollback/retry trigger로 쓰지 않는다. | PASS |
| 필요한 구현·회귀 증명이 계획에 들어 있는가 | `TEST-MATRIX.md`는 실제 PG/서명 ingress/worker/HTTP band 범위에서 pending, retry, deadline extension, activation atomicity, crash, permission, status no-mutation, command races, late-web-reject, source retirement, migration/reset fixture와 full regression을 연결한다. 실제 DM/HTTPS/flags UI 증명은 D03b로 명시적으로 유보했다. | PASS |

## 확인한 현재 구현 경계

- `src/modules/notifications/service.ts`의 현재 `finish()`는 outbox만 delivered로 바꾸므로, D03은 계약대로 이를 binding activation과 함께 수행하는 새 completion transaction으로 교체/분기해야 한다. 이는 누락이 아니라 계약과 테스트 매트릭스가 직접 요구한 구현 작업이다.
- 현재 notification handler 결과는 content만 반환하고 Discord client는 components를 전송하지 않으므로, action descriptor와 legacy components 전달은 D03 범위의 명시적 변경이다.
- 현재 interaction admission은 consumed/expired를 거절하므로, status registry는 ingress와 worker 양쪽에서 DB persisted mode를 전달받아야 한다. 계약이 원본 source 검증, mode persistence, worker recheck, no-upgrade를 모두 정했으므로 일반 모듈 추출이나 별도 제품 의존성은 필요하지 않다.
- `getProposalWith`는 caller client에서 read-only status를 만들기 위한 필요한 extraction이며, 계약은 기존 웹 wrapper의 반환형과 동작을 유지하도록 제한한다.

## 구현 전 고정할 사항 (차단 아님)

다음은 새 API 이름을 정하라는 요구가 아니라, 구현 PR에서 계약을 그대로 코드/테스트에 투영했는지 확인할 체크포인트다.

1. completion의 readiness 판정은 generation 일치뿐 아니라 현재 consent와 confirmation 유효성을 같은 transaction에서 확인해야 한다. 계약의 “recipient/generation 확인” 및 fresh/status의 “consent generation” 문장을 이 SQL predicate로 구현한다.
2. ingress와 worker 모두 저장된 `component_mode`를 사용해야 한다. raw custom ID, request payload, 실행 시점의 다시-live 여부로 status를 action으로 되돌려서는 안 된다.
3. event lock 후 preference read lock은 현재 revoke가 preference write lock을 잡는 흐름과 역전되지 않도록 계약의 preference→outbox→binding completion 순서를 유지한다. prepare에 preference write lock을 추가하지 않는다.

## 검증 한계

- 이 라운드는 문서/정적 소스 대조다. migration, 실제 worker 동작, PostgreSQL lock interleaving, signed Discord ingress, client navigation, Discord DM UI는 아직 실행 증거가 없다.
- 따라서 구현 후에는 계약의 매트릭스에 따라 승인된 격리 테스트 DB에서 새 테스트와 기존 CI 범위를 다시 실행하고, D03b에서 실제 제공자 UI 차이를 별도로 판정해야 한다.
