# issue-2-shared-ui — 공통 UI와 앱 화면 틀

- **상태**: 리뷰
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-2-shared-ui` (base `main`) · **커밋**: [9636faa](https://github.com/mskwon1/game-schedule-arrange/commit/9636faa6bba9e0f21b99b9adc4b7a04596f1ef5e) · **PR**: [#18](https://github.com/mskwon1/game-schedule-arrange/pull/18)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

첫 사용자 흐름에 필요한 기본 UI와 일관된 탐색을 제공한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T02 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 디자인 토큰과 접근 가능한 기본 컴포넌트를 공유한다 |
| [ADR-0002-native-ui-primitives.md](ADR-0002-native-ui-primitives.md) | 로컬 UI와 브라우저 Dialog를 사용하고 실제 접근성을 검증 |

## 핵심 결정 (요약)

- **ADR-0001** — DESIGN.md에서 생성된 CSS 변수를 사용하고 Button/Field/Card/Badge/Avatar/Dialog 및 앱 탐색 틀을 한 번 구현한다.
- **ADR-0002** — 첫 기본 UI는 로컬 소스로 관리하고 Dialog는 브라우저 내장 기능을 감싼다. shadcn 생성물로 표기하지 않는다.

## 진행 / 다음 할 일

- 구현 검증은 2라운드 PASS, 코드 리뷰는 APPROVE다. GitHub PR과 원격 CI 확인 후 병합한다.
- [GitHub #2](https://github.com/mskwon1/game-schedule-arrange/issues/2) · T02 · 선행 이슈 #1.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 실제 연동이 필요한 작업은 개인 설정과 승인된 시험 계정을 확보하고 검증한다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.
- [구현 발견 사항](findings/executor.md) — 구현 결정·시험 근거·후속 범위.
- 화면 확인: [모바일](render-preview/mobile-390.png), [PC](render-preview/desktop-1280.png), [모바일 Dialog](render-preview/dialog-390.png).
