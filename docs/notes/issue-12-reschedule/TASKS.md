# Task List — 확정 시간 변경·이전 응답 무효화

- **작업**: issue-12-reschedule
- **작성일**: 2026-11-04
- **입력 문서**: TDD.md · PRD.md · ADR-0001-implementation-boundary.md · ADR-0002-final-time-reproposal.md · WEB-CONTRACT.md
- **진행**: 1/1 완료

## 개요

[GitHub #12](https://github.com/mskwon1/game-schedule-arrange/issues/12) 단위로 구현·검증·PR을 추적한다. 선행 이슈: #10. 계획의 수용기준을 줄이지 않는다.

## 태스크

### T12 — 확정 시간 변경·이전 응답 무효화
- **상태**: [x] 독립 구현·CI PASS · PR #42 병합
- **설명(Overview)**: 이미 정한 시간을 바꿀 때 현재 참가자가 새 시간에 다시 동의하도록 한다.
- **산출물(Deliverable)**: 방장 재제안 명령·변경 안내, 이전 캘린더/동의/알림 무효화, 최신 일정 유도.
- **의존(Dependencies)**: T10a, T11.
- **착수 조건**: 구체화 문서 독립 PASS는 확보했다. main `167b294`의 finalizer/reminder/충원 API 대조를 마쳤다. 기존 old-confirmation 취소 helper 부재는 TDD의 구현 범위에 기록했다.
- **직접 검증 계약**: TDD §6 전이와 §9의 실제 PG 잠금 순서·current/old rows·HTTP0·동일 command retry, WEB-CONTRACT의 실제 웹 경로를 포함한다.
- **수용기준(Acceptance)**:
  - [x] 추가 모집 중이어도 시간 변경은 모집을 닫고 현재 참가자 대상 새 잠정 제안으로 전환한다. 방장 자신의 동의만 새 제안에 기록한다.
  - [x] 이전 확정 일정은 캘린더에서 빠지고 이전 동의·예약 알림이 새 시간에 적용되지 않는다. 재확정 후 새 리마인더를 예약한다.
  - [x] 시간 변경과 참가/동의가 경합할 때 사용자가 보았던 proposal ID를 검사해 잘못된 시간의 신청·동의를 성공시키지 않는다.
  - [x] 방장의 시간 변경 화면과 참가자의 이전 DM 링크 모두 최신 상태로 안내한다. 캘린더 드래그만으로 시간을 확정 변경하지 않는다.
- **참조(References)**: 이 폴더 TDD §1–11 · PRD AC1–AC4 · ADR-0001. 원래 소유 범위는 전체 계획의 T12.
- **범위 밖(Out of scope)**: 게임·플레이 시간 변경, 자동 일정 추천.
- **팁(Tips)**: T11과 같은 이벤트 명령·마이그레이션을 수정하면 순차로 병합한다. T10의 조회/알림 함수를 재사용한다.

## 검증 (Task List가 TDD를 완전히 덮는가)

- [x] TDD §1–11과 PRD AC 전체가 이 작업의 구현·독립 검증에 포함된다.
