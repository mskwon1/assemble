# issue-61-input-ux — 입력 UX 개선

- **상태**: 계획
- **갱신일**: 2026-11-17
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-61-input-ux` (base `main`) · **커밋**: — · **PR**: —
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#61](https://github.com/mskwon1/game-schedule-arrange/issues/61)

## 한 줄 요약
공통 날짜·시간 선택기와 프리셋으로 모집·시간 입력·일정 제안의 반복 입력을 줄인다.

## 문서
- [PRD](PRD.md): 요구사항·수용기준
- [ADR-0001](ADR-0001-input-controls.md): 공통 입력 컴포넌트 결정
- [TDD](TDD.md): 값 계약과 연결·검증 설계
- [TASKS](TASKS.md): 구현 순서와 완료 조건

## 핵심 결정 (요약)
- React Aria 날짜 선택과 프로젝트 공통 입력을 사용한다. KST 문자열/API 계약은 유지한다.
- 가능 시간은 시작/종료로 자유롭게 입력한다. 플레이 시간은 최소 연속 길이일 뿐 가능 시간의 상한이 아니다.

## 진행 / 다음 할 일
- 계획 독립 검증 2차 PASS. 공통 컨트롤 → 화면 적용 → 회귀·독립 검증 → PR 병합.
- Discord 실제 채널 검증은 사용자 요청으로 중단 상태를 유지한다.

## 부속 산출물 (선택)
- VERIFICATION.md: 독립 계획/구현 검토 결과 (작성 예정).
