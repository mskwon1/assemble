# ADR-0002: 일정 단계 이름과 생성 명령의 중복 처리 기준

- **상태**: Accepted
- **날짜**: 2026-11-05
- **작업**: issue-7-recruitment · 브랜치 `feature/issue-7-recruitment`
- **관련**: [GitHub #7](https://github.com/mskwon1/game-schedule-arrange/issues/7)

## 맥락 (Context)

아키텍처의 일정 단계와 T07/T08의 작업 문서가 같은 상태를 서로 다른 이름으로 표현한다. 첫 event migration 전에 이름을 통일해야 후속 동의·확정·재모집에서 상태 변환이 늘어나지 않는다. 또한 공고 생성은 잠글 기존 event가 없으므로 다른 명령의 event-first 잠금 순서를 그대로 적용할 수 없다. Discord interaction에서 결정적으로 만드는 명령 ID도 웹의 UUID와 함께 저장할 형식이 필요하다.

## 결정 (Decision)

- 일정 단계는 아키텍처의 `uncoordinated`, `availability`, `proposed`, `final`, `cancelled`를 기준으로 한다. T07은 처음 두 단계와 취소만 생성하며 후속 단계의 동작을 미리 구현하지 않는다. 제품 문구는 공통 상태 표시에서 변환한다.
- command ID는 ASCII 정규식 `^[A-Za-z0-9_:-]{1,128}$`를 만족하는 1–128자의 영문·숫자·`_:-`로 제한한 불투명 문자열로 저장한다. 웹은 `crypto.randomUUID()`를 사용하고 Discord는 `discord:<applicationId>:<interactionId>`를 사용한다. 인증된 actor와 command ID의 고유 제약이 중복을 제어하며 명령 종류와 정규화한 전체 입력을 함께 비교한다.
- 기존 공고 명령은 event를 먼저 잠그고 receipt를 조회/점유한다. 생성 명령은 같은 트랜잭션에서 receipt를 먼저 삽입해 점유한 뒤 event·host participation·선택적 회차·outbox를 만든다. 동시 삽입의 고유 제약 충돌은 선행 트랜잭션이 끝난 뒤 이미 저장된 결과를 읽는다. 다른 종류나 입력이면 거절한다.
- 성공한 결과를 기록하기 전에 트랜잭션을 완료하지 않는다. 실패 또는 caller의 외부 rollback은 receipt와 모든 업무·알림 변경을 함께 없앤다. 재전송은 기존 결과를 반환하고 생성/발송 부작용을 반복하지 않는다.

## 고려한 대안 (Alternatives)

1. **상태마다 별칭 유지** — DB·DTO·handler에서 의미가 같은 이름을 반복 변환해야 한다.
2. **생성 후 receipt 기록만 사용** — 동시에 같은 생성 요청이 들어오면 event 두 개가 만들어질 수 있다.
3. **모든 명령 ID를 UUID로 제한** — Discord ID의 별도 결정적 UUID 변환 규칙이 필요하다. 길이를 제한한 문자열이면 기존 신원을 그대로 조합할 수 있다.

## 근거 · 증거 (Rationale & Evidence)

- [아키텍처](../../architecture.md)의 일정 상태와 공통 명령 계약.
- [T07 TDD](TDD.md)의 event/receipt/outbox 원자성, [D01 TDD](../issue-21-discord-interactions/TDD.md)의 interaction ID 기반 중복 처리.
- 독립 architect `t07_contract_preflight`가 이 두 항목만 좁은 구현 전 보완점으로 제시했다. 제품 정책은 다시 결정하지 않았다.

## 결과 (Consequences)

- **좋은 점**: 웹과 Discord가 같은 상태·중복 처리 명령을 사용한다. 동시 생성도 공고 하나로 수렴한다.
- **트레이드오프 / 위험**: 생성과 기존 공고의 잠금 시작점이 다르므로 별도 동시성·rollback 회귀가 필요하다. 문자열 ID는 서버 경계에서 길이·문자를 검증한다.
- **되돌리는 법 (rollback)**: 첫 event migration 전에는 문서 결정을 교체할 수 있다. 운영 데이터가 생긴 뒤 변경한다면 기존 receipt ID/phase를 보존하는 별도 migration과 새 ADR을 사용한다.
