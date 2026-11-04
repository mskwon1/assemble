# Task List — 공통 UI와 앱 화면 틀

- **작업**: issue-2-shared-ui
- **작성일**: 2026-11-04
- **입력 문서**: TDD.md · PRD.md · ADR-0001-implementation-boundary.md · ADR-0002-native-ui-primitives.md
- **진행**: 1/1 완료

## 개요

[GitHub #2](https://github.com/mskwon1/game-schedule-arrange/issues/2) 단위로 구현·검증·PR을 추적한다. 선행 이슈: #1. 계획의 수용기준을 줄이지 않는다. T07은 두 PR로 나누며 전체 기준 통과 후 1/1이 된다.

## 태스크

### T02 — 공통 UI와 앱 화면 틀
- **상태**: [x] 완료
- **설명(Overview)**: 첫 사용자 흐름에 필요한 기본 UI와 일관된 탐색을 제공한다.
- **산출물(Deliverable)**: 생성 CSS 토큰 연결, Button/Field/Card/Badge/Avatar/Dialog, 로딩·빈 결과·오류 패턴, 모집·내 약속·캘린더 탐색 틀.
- **의존(Dependencies)**: T01.
- **수용기준(Acceptance)**:
  - [x] 기본 요소의 정상·오류·로딩·비활성·포커스 상태를 한 검토 화면에서 확인한다. 실제 사용하는 요소만 만든다.
  - [x] 360·390·430px과 PC에서 대표 레이아웃을 확인하고 키보드로 폼·Dialog를 열고 닫아 포커스가 복귀한다.
  - [x] DESIGN.md 생성 검사에 통과하고 화면마다 임의 색·버튼을 복제하지 않는다. 집중 입력 화면에는 하단 탭과 행동 바를 겹치지 않는다.
- **참조(References)**: 이 폴더 TDD §1–11 · PRD AC1–AC3 · ADR-0001, ADR-0002. 원래 소유 범위는 전체 계획의 T02.
- **범위 밖(Out of scope)**: 모든 제품 카드·캘린더 편집기·앱 업무 로직.
- **팁(Tips)**: 제품 조합은 T07–T09의 첫 사용에서 추가한다. 화면 틀은 인증 없이 회원 데이터를 보여 주지 않는다.

## 검증 (Task List가 TDD를 완전히 덮는가)

- [x] TDD §1–11과 PRD AC 전체가 이 작업의 구현·독립 검증에 포함된다.
