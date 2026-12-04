# issue-2-shared-ui — 공통 UI와 앱 화면 틀

- **상태**: 완료
- **갱신일**: 2026-12-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/assemble) (이 저장소 루트)
- **브랜치**: `feature/issue-2-single-gnb` (기준 `main` `8e7c9a2`) · **기존 공통 UI 커밋**: [b96e8fa](https://github.com/mskwon1/assemble/commit/b96e8facc56f89242ffdd4df588426699c0f80d2) · **PR**: [#18](https://github.com/mskwon1/assemble/pull/18)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

모집·게임·캘린더를 한 줄로 탐색하고, 프로필에서 내 약속과 계정·서버 메뉴를 연다.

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

- PR #18 병합과 원격 CI 성공을 확인했다. 다음 구현은 T03a 초대·카카오 로그인이다.
- [GitHub #2](https://github.com/mskwon1/assemble/issues/2) · T02 · 선행 이슈 #1.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.
- [구현 발견 사항](findings/executor.md) — 구현 결정·시험 근거·후속 범위.
- 화면 확인: [모바일](render-preview/mobile-390.png), [PC](render-preview/desktop-1280.png), [모바일 Dialog](render-preview/dialog-390.png).

## 단일 상단 탐색

[Stitch 검토 프로젝트](https://stitch.google.com/projects/9723984342428622658) · [검증 기록](VERIFICATION.md)
