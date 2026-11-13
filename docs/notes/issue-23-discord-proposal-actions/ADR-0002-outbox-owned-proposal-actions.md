# ADR-0002: 제안 DM의 버튼 소유권과 조회 전용 재클릭을 구분한다

- **상태**: Accepted
- **날짜**: 2026-11-13
- **작업**: issue-23-discord-proposal-actions · 브랜치 feature/issue-23-proposal-actions
- **관련**: [D02 계약](../issue-22-discord-recruitment-actions/IMPLEMENTATION-CONTRACT.md), [T09 기한 정책](../issue-9-proposal-consent/ADR-0002-proposal-transitions.md)

## 맥락 (Context)

D02는 interaction 응답이 발행한 binding을 소유하고 소비된 버튼을 거절한다. D03의 원문 DM은 notification outbox가 발행하며, 한 번 답한 버튼의 재클릭에는 현재 결과 안내가 필요하다. Provider HTTP와 DB commit 사이의 crash도 다뤄야 한다.

## 결정 (Decision)

source_outbox_id와 outbox/purpose unique key로 두 pending custom IDs를 전송 전에 준비한다. 전송 후 lease를 재검사해 message/channel activation과 outbox delivered를 한 transaction으로 저장한다. Payload/actor/ID는 retry에서 바꾸지 않고 같은 snapshot의 pending expiry만 현재 기한에 맞춰 조정할 수 있다.

D03 두 purpose의 consumed/expired 버튼에만 조회 전용 status 경로를 명시적으로 주입한다. Inbox의 component_mode는 status→action으로 올라가지 않으며, status는 업무 명령·binding retirement·새 action 발행을 하지 않는다. D02의 기본 거절 정책은 유지한다.

Fresh 답변은 기존 answerProposal과 caller transaction을 재사용하고 optional expectedDeliveryGeneration을 event lock 이후 확인한다. T09의 기한 이후 웹 reject/재조율 정책은 유지한다. 원문 DM 버튼 제거는 transaction 밖 best-effort이며 실패가 업무 결과를 바꾸지 않는다.

## 고려한 대안 (Alternatives)

1. 소비된 버튼을 모두403으로 끝내기 — 현재 결과 안내가 없어 D03 요구를 충족하지 못한다.
2. binding을 소비하지 않고 업무 idempotency만 사용하기 — 서로 다른 interaction과 반대 답변의 intent를 구분하지 못한다.
3. 전송 성공 뒤 새 custom ID 발행 — 이미 보낸 메시지의 버튼과 DB authority를 연결할 수 없다.
4. D03 도입과 함께 웹의 늦은 거절을 막기 — T09 Accepted 정책과 명시적 재조율 복구를 깨므로 기각한다.
5. 알림·업무 모듈을 대규모 재구성하기 — 필요한 leaf helper와 type-only 참조로 경계를 지킬 수 있어 이번 범위에 넣지 않는다.

## 근거 · 증거 (Rationale & Evidence)

- [구현 계약](IMPLEMENTATION-CONTRACT.md), [검증 매트릭스](TEST-MATRIX.md).
- [공식 API](API-RESEARCH.md): nonce는 최근 몇 분 중복 완화이며 영속 한 번 전달을 보장하지 않는다.
- 현재 알림 worker는 HTTP 밖 prepare/finish 경계를 이미 제공하고, D02는 atomic claim과 receipt 복구를 제공한다.

## 결과 (Consequences)

- **좋은 점**: 안정된 버튼 ID와 source 소유권으로 재시도를 복구하고, 사용자 재클릭을 mutation 없이 안내한다.
- **트레이드오프 / 위험**: mode와 두 registry, source별 retirement 시험이 추가된다. 실제 DM 표시·nonce UI는 D03b에서 확인한다.
- **되돌리는 법 (rollback)**: D03 purpose/status policy와 발행 descriptor를 비활성화한다. 기존 웹 답변·D02 명령은 유지하며 applied migration은 삭제하지 않는다.
