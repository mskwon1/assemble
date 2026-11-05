# PRD — 확정 캘린더·예약 리마인더

- **작업**: issue-10-calendar-reminders
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-10-calendar-reminders` · 커밋 — · PR — · Dooray 업무 — · [GitHub #10](https://github.com/mskwon1/game-schedule-arrange/issues/10)

## 1. 문제 (Problem)

확정 약속을 찾아보고 시작 전 개인 DM을 받는다.

## 2. 배경 / 현재 동작 (Context)

[검토된 MVP 계획](../20261104-mvp-delivery/TASKS.md)의 T10를 독립 이슈로 실행한다. 문서 작성 시점에는 앱 구현 전이며 선행 작업은 #9다. 선행 작업의 구현 근거는 해당 이슈 노트에서 확인한다.

## 3. 목표 (Goals)

- 확정 약속을 찾아보고 시작 전 개인 DM을 받는다.

## 4. 비목표 (Non-goals)

- 외부 공개 캘린더·Google/카카오 캘린더 자동 등록·재모집.

## 5. 대상 사용자 / 페르소나 (Target / Personas)

- 초대된 친구와 방장, 개인 운영자. T01/T02의 직접 검증자는 개발자다.

## 6. 제약 (Constraints)

- 개인 github.com 저장소, 관리자 초대 전용, 한국 시간 표시. [현재 요구사항](../../requirements.md)을 따른다.
- 외부 자격 증명·실기기·실발송 확인은 로컬 대역 시험으로 완료 처리하지 않는다.

## 7. 요구사항 / UX (Requirements · Before → After)

| 구분 | Before | After |
| --- | --- | --- |
| T10 | 해당 기능과 검증 근거가 없음 | 확정 약속을 찾아보고 시작 전 개인 DM을 받는다. |

## 8. 수용 기준 (Acceptance)

- [ ] AC1: 초대된 활성 회원만 공용 캘린더를 조회하고 최종 확정 일정만 표시한다. 한국 시간·월/주/목록 이동에서 같은 일정으로 열린다.
- [ ] AC2: 확정 시점에 아직 도래하지 않은 하루 전·1시간 전 작업만 같은 트랜잭션으로 예약하며 지나간 안내를 뒤늦게 보내지 않는다.
- [ ] AC3: 전체 취소·참가 취소·약속 시작·현재 제안 불일치 시 리마인더가 발송되지 않는다. 같은 의미의 중복 예약을 차단한다.
- [ ] AC4: 시계 제어 테스트와 승인된 시험 계정 DM으로 예정 작업의 발송·실패 기록을 확인한다.

## 9. 성공 지표 (Success Metrics)

- AC1–AC4 각각에 재현 가능한 검증 근거를 남긴다. 미실행 항목은 별도로 표시한다.

## 10. 미해결 / 후속 (Open questions / Follow-ups)

- 후속 범위는 [전체 계획](../20261104-mvp-delivery/TASKS.md)에서 추적한다. 이번 실행 요청은 T13까지다.
- T03/T04/T05/T10의 실제 제공자 연동은 개인 앱 설정 확보 후 검증한다. 설정값을 Git에 저장하지 않는다.

## 11. 결정 로그 (Decisions)

- [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md): 확정 캘린더는 현재 일정 상태를 읽고 알림은 미래만 예약한다.
- [ADR-0002-calendar-query-and-reminder-delivery.md](ADR-0002-calendar-query-and-reminder-delivery.md): 현재 확정 원본의 기간 조회, 엄격한 미래 예약, 발송 시 현재 참여와 수신 준비 재검사를 구체화한다. 별도 문서 검토와 T09 병합 소스 대조를 마쳤다.
