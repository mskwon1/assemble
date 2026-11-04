# PRD — 공통 UI와 앱 화면 틀

- **작업**: issue-2-shared-ui
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-2-shared-ui` · 커밋 — · PR — · Dooray 업무 — · [GitHub #2](https://github.com/mskwon1/game-schedule-arrange/issues/2)

## 1. 문제 (Problem)

첫 사용자 흐름에 필요한 기본 UI와 일관된 탐색을 제공한다.

## 2. 배경 / 현재 동작 (Context)

[검토된 MVP 계획](../20261104-mvp-delivery/TASKS.md)의 T02를 독립 이슈로 실행한다. 문서 작성 시점에는 앱 구현 전이며 선행 작업은 #1다. 선행 작업의 구현 근거는 해당 이슈 노트에서 확인한다.

## 3. 목표 (Goals)

- 첫 사용자 흐름에 필요한 기본 UI와 일관된 탐색을 제공한다.

## 4. 비목표 (Non-goals)

- 모든 제품 카드·캘린더 편집기·앱 업무 로직.

## 5. 대상 사용자 / 페르소나 (Target / Personas)

- 초대된 친구와 방장, 개인 운영자. T01/T02의 직접 검증자는 개발자다.

## 6. 제약 (Constraints)

- 개인 github.com 저장소, 관리자 초대 전용, 한국 시간 표시. [현재 요구사항](../../requirements.md)을 따른다.
- 외부 자격 증명·실기기·실발송 확인은 로컬 대역 시험으로 완료 처리하지 않는다.

## 7. 요구사항 / UX (Requirements · Before → After)

| 구분 | Before | After |
| --- | --- | --- |
| T02 | 해당 기능과 검증 근거가 없음 | 첫 사용자 흐름에 필요한 기본 UI와 일관된 탐색을 제공한다. |

## 8. 수용 기준 (Acceptance)

- [ ] AC1: 기본 요소의 정상·오류·로딩·비활성·포커스 상태를 한 검토 화면에서 확인한다. 실제 사용하는 요소만 만든다.
- [ ] AC2: 360·390·430px과 PC에서 대표 레이아웃을 확인하고 키보드로 폼·Dialog를 열고 닫아 포커스가 복귀한다.
- [ ] AC3: DESIGN.md 생성 검사에 통과하고 화면마다 임의 색·버튼을 복제하지 않는다. 집중 입력 화면에는 하단 탭과 행동 바를 겹치지 않는다.

## 9. 성공 지표 (Success Metrics)

- AC1–AC3 각각에 재현 가능한 검증 근거를 남긴다. 미실행 항목은 별도로 표시한다.

## 10. 미해결 / 후속 (Open questions / Follow-ups)

- 후속 범위는 [전체 계획](../20261104-mvp-delivery/TASKS.md)에서 추적한다. 이번 실행 요청은 T13까지다.
- T03/T04/T05/T10의 실제 제공자 연동은 개인 앱 설정 확보 후 검증한다. 설정값을 Git에 저장하지 않는다.

## 11. 결정 로그 (Decisions)

- [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md): 디자인 토큰과 접근 가능한 기본 컴포넌트를 공유한다.
- [ADR-0002-native-ui-primitives.md](ADR-0002-native-ui-primitives.md): 첫 공통 UI를 로컬 소스와 브라우저 Dialog로 구성한다.
