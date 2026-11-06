# PRD — 방장 양도·수락·이전 방장 불참

- **작업**: issue-13-host-transfer
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-13-host-transfer` · 커밋 `084f685` · PR [#43](https://github.com/mskwon1/game-schedule-arrange/pull/43) · Dooray 업무 — · [GitHub #13](https://github.com/mskwon1/game-schedule-arrange/issues/13)

## 1. 문제 (Problem)

방장이 불참해도 다른 참가자가 약속을 이어갈 수 있다.

## 2. 배경 / 현재 동작 (Context)

[검토된 MVP 계획](../20261104-mvp-delivery/TASKS.md)의 T13를 독립 이슈로 실행한다. 문서 작성 시점에는 앱 구현 전이며 선행 작업은 #10다. 선행 작업의 구현 근거는 해당 이슈 노트에서 확인한다.

## 3. 목표 (Goals)

- 방장이 불참해도 다른 참가자가 약속을 이어갈 수 있다.

## 4. 비목표 (Non-goals)

- 관리자 강제 양도·공동 방장·역할 체계 확대.

## 5. 대상 사용자 / 페르소나 (Target / Personas)

- 초대된 친구와 방장, 개인 운영자. T01/T02의 직접 검증자는 개발자다.

## 6. 제약 (Constraints)

- 개인 github.com 저장소, 관리자 초대 전용, 한국 시간 표시. [현재 요구사항](../../requirements.md)을 따른다.
- 외부 자격 증명·실기기·실발송 확인은 로컬 대역 시험으로 완료 처리하지 않는다.

## 7. 요구사항 / UX (Requirements · Before → After)

| 구분 | Before | After |
| --- | --- | --- |
| T13 | 해당 기능과 검증 근거가 없음 | 방장이 불참해도 다른 참가자가 약속을 이어갈 수 있다. |

## 8. 수용 기준 (Acceptance)

- [x] AC1: 현재 참가자에게 요청하고 수락 전까지 기존 방장만 관리 권한을 가진다. 수락하면 새 방장 한 명으로 바뀌고 이전 방장은 일반 참가자로 남는다.
- [x] AC2: 거절·오래된 요청·대상 참가 취소에는 방장이 바뀌지 않는다. 수락/탈퇴 경합과 중복 수락 후에도 유일한 활성 방장 조건을 만족한다.
- [x] AC3: 이전 방장은 양도 완료 뒤 자유롭게 불참할 수 있다. 양도 대상이 없으면 전체 취소로 안내하며 활성 약속을 방장 없이 남기지 않는다.
- [x] AC4: 모집·시간 입력·잠정·확정·재모집에서 시간/동의/기한이 유지된다. 이후 방장 대상 DM은 현재 방장에게 보내고 양도 요청의 유효성을 재검사한다.

## 9. 성공 지표 (Success Metrics)

- AC1–AC4 각각에 재현 가능한 검증 근거를 남긴다. 미실행 항목은 별도로 표시한다.

## 10. 미해결 / 후속 (Open questions / Follow-ups)

- 후속 범위는 [전체 계획](../20261104-mvp-delivery/TASKS.md)에서 추적한다. 이번 실행 요청은 T13까지다.
- T03/T04/T05/T10의 실제 제공자 연동은 개인 앱 설정 확보 후 검증한다. 설정값을 Git에 저장하지 않는다.

## 11. 결정 로그 (Decisions)

- [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md): 방장 양도는 현재 참가자의 명시적 수락으로 끝낸다.

- [ADR-0002-current-participation-transfer.md](ADR-0002-current-participation-transfer.md): 현재 참여에 묶인 요청·명시적 수락·권한 전환·알림의 구체화.
