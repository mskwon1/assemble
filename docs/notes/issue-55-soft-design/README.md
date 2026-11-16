# issue-55-soft-design — 부드러운 게임 약속 디자인과 일관된 레이아웃

- **상태**: 완료
- **갱신일**: 2026-11-16
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange)
- **브랜치**: `feature/issue-55-soft-design` (base `e74cda1`) · **커밋**: `49acd66` · **PR**: [#56](https://github.com/mskwon1/game-schedule-arrange/pull/56) (merge `828f2646`)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

Discord를 닮은 어두운 테마와 Steam 커버, 둥근 공통 UI와 일관된 여백으로 게임 약속 화면을 정리한다.

## 문서

[PRD](PRD.md) · [ADR-0001](ADR-0001-soft-design-system.md) · [ADR-0002](ADR-0002-discord-dark.md) · [TDD](TDD.md) · [TASKS](TASKS.md) · [VERIFICATION](VERIFICATION.md)

## 핵심 결정 (요약)

기존 컴포넌트와 업무 동작을 유지하고 DESIGN.md 토큰·공통 CSS를 먼저 정리한다. Stitch는 시각적 참고이며 가상 기능/데이터는 실제 화면에 옮기지 않는다.

## 진행 / 다음 할 일

[이슈 #55](https://github.com/mskwon1/game-schedule-arrange/issues/55). 밝은 초안과 다크 변경안의 계획 검토를 마쳤고, 다크 테마·Steam 커버와 레이아웃을 구현했다. 서버 365개·브라우저 120개 및 타입/린트/빌드/production/design 검사 통과. 독립 구현 검토와 GitHub CI PASS, PR #56 main 병합 완료. 로컬 localhost:3000에도 검증된 빌드를 반영했다.

## 부속 산출물 (선택)

VERIFICATION.md에 시안 출처·수용/제외 결정·검증 결과와 캡처 위치를 기록한다.
