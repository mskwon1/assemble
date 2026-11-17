# ADR-0001: 명시적 미정 기간과 조율 시작 경계

- **상태**: Accepted
- **날짜**: 2026-11-17
- **작업**: issue-64-undated-recruitment · 브랜치 `feature/issue-64-undated-recruitment`
- **관련**: 커밋 — · PR —

## 맥락 (Context)
현재 periodFor와 events 저장은 실제 주/월을 전제하고, beginAvailabilityRound는 마감과 요청 발행을 결합한다. 사용자는 날짜 미정 생성과 마감 후 기간 지정 대기를 선택했다.

## 결정 (Decision)
기간을 `undecided` 또는 실제 `week/month`로 구분한다. 미정은 DB 경계 두 개가 NULL이며 DTO는 날짜 필드가 없는 분기다. 기존 phase=uncoordinated와 recruitmentStatus=closed 조합으로 기간 대기를 표현한다. 기간 지정 명령은 현재 방장 권한과 모집 행 잠금을 확인하고, 이미 마감됐으면 기간 저장·회차 생성·요청 outbox를 같은 transaction에 넣는다. 열린 상태면 기간만 저장한다.

## 고려한 대안 (Alternatives)
1. 가짜 먼 미래 날짜 — 기존 타입 변경이 작지만 표시·만료·입력 범위·알림에 잘못된 날짜가 스며들어 기각.
2. 새 waiting-period phase — 구별은 명시적이나 기존 uncoordinated+closed+undecided로 표현 가능하고 상태 전이와 소비자 확장을 줄이기 위해 기각.
3. 미정일 때 마감 금지 — 정원 도달 자동 마감과 사용자 선택에 어긋나 기각.

## 근거 · 증거 (Rationale & Evidence)
- src/db/schema.ts events: 주/월 kind check와 경계 NOT NULL.
- src/modules/events/service.ts: beginAvailabilityRound, createEvent, joinEvent, closeEvent, reopenRecruitment, eventDto의 기간 전제.
- src/modules/events/availability.ts getAvailability: 실제 기간을 읽어 summary를 구성하므로 미정은 조기 반환해야 한다.
- 사용자 답변: 기간을 정할 때까지 조율 대기. 지정 기간 안에서 참가자 가능 시간을 받는다는 확인.

## 결과 (Consequences)
- **좋은 점**: 가짜 날짜 없이 기존 일정 흐름과 DB 보존을 유지한다.
- **트레이드오프 / 위험**: DTO의 모든 날짜 소비자 분기와 실제 기간 단계의 불변 조건을 검증해야 한다. 이전 서버 바이너리는 미정 데이터를 이해하지 못한다.
- **되돌리는 법 (rollback)**: UI/명령의 신규 미정 생성만 비활성화할 수 있다. 생성된 미정 데이터가 있으면 이전 바이너리/NOT NULL 스키마로 바로 되돌리지 않고 이 호환 버전을 유지한다. 데이터 삭제·임의 날짜 채우기는 하지 않는다.
