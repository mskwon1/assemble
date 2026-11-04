# PRD — 저장형 DM 발송 작업자

- **작업**: issue-6-notification-worker
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-6-notification-worker` · 커밋 — · PR — · Dooray 업무 — · [GitHub #6](https://github.com/mskwon1/game-schedule-arrange/issues/6)

## 1. 문제 (Problem)

업무 변경과 함께 저장된 알림을 재시작 후에도 안전하게 처리한다.

## 2. 배경 / 현재 동작 (Context)

[검토된 MVP 계획](../20261104-mvp-delivery/TASKS.md)의 T06를 독립 이슈로 실행한다. 문서 작성 시점에는 앱 구현 전이며 선행 작업은 #1, #4, #5다. 선행 작업의 구현 근거는 해당 이슈 노트에서 확인한다.

## 3. 목표 (Goals)

- 업무 변경과 함께 저장된 알림을 재시작 후에도 안전하게 처리한다.

## 4. 비목표 (Non-goals)

- 모집·제안·양도별 유효성 구현 전체, 리마인더 일정 계산.

## 5. 대상 사용자 / 페르소나 (Target / Personas)

- 초대된 친구와 방장, 개인 운영자. T01/T02의 직접 검증자는 개발자다.

## 6. 제약 (Constraints)

- 개인 github.com 저장소, 관리자 초대 전용, 한국 시간 표시. [현재 요구사항](../../requirements.md)을 따른다.
- 외부 자격 증명·실기기·실발송 확인은 로컬 대역 시험으로 완료 처리하지 않는다.

## 7. 요구사항 / UX (Requirements · Before → After)

| 구분 | Before | After |
| --- | --- | --- |
| T06 | 해당 기능과 검증 근거가 없음 | 업무 변경과 함께 저장된 알림을 재시작 후에도 안전하게 처리한다. |

## 8. 수용 기준 (Acceptance)

- [ ] AC1: 롤백된 업무 트랜잭션의 알림은 남지 않고 같은 의미 키의 중복 예약은 하나로 제한된다.
- [ ] AC2: 작업자 재시작·임대 만료·중복 작업자 실행·429·일시 오류·DM 거부를 시험한다. 외부 호출 중 DB 트랜잭션을 열어두지 않는다.
- [ ] AC3: 발송 직전에 수신 동의·수신 동의 세대와 사건별 유효성을 검사한다. 수신 재확인 후 유효한 향후 작업만 새 대상으로 갱신하며 이전 대상에게 발송하지 않는다.
- [ ] AC4: 정상 조건의 발송 시도 지연을 기록하고 웹에서 수신 실패를 확인한다. 정확히 한 번 도착을 보장한다고 표현하지 않는다.
- [ ] AC5: 느린 Steam 페이지 동기화와 만기 DM 작업을 함께 실행해 알림이 동기화 완료를 기다리지 않는지 확인한다. 제어된 정상 시험에서 예정 시각 1분 안의 발송 시도 목표를 검사하고 우선 처리/DB 접근이 동기화에 막히지 않도록 한다.

## 9. 성공 지표 (Success Metrics)

- AC1–AC5 각각에 재현 가능한 검증 근거를 남긴다. 미실행 항목은 별도로 표시한다.

## 10. 미해결 / 후속 (Open questions / Follow-ups)

- 후속 범위는 [전체 계획](../20261104-mvp-delivery/TASKS.md)에서 추적한다. 이번 실행 요청은 T13까지다.
- T03/T04/T05/T10의 실제 제공자 연동은 개인 앱 설정 확보 후 검증한다. 설정값을 Git에 저장하지 않는다.

## 11. 결정 로그 (Decisions)

- [ADR-0002-delivery-boundaries.md](ADR-0002-delivery-boundaries.md): 공통 runner와 실제 알림 종류의 소유 범위, 동적 수신자, 전달 cycle과 제공자 제어를 구체화한다.

- [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md): 업무 변경과 알림 예약을 한 트랜잭션으로 저장한다.

- [ADR-0003-delivery-consent-generation.md](ADR-0003-delivery-consent-generation.md): 단일 신원 전환 후 현재 수신 동의 세대.
