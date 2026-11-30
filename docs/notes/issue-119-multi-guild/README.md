# issue-119-multi-guild — 서버별 하면하지

- **상태**: 구현중
- **갱신일**: 2026-11-30
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-119-multi-guild` · **커밋**: — · **PR**: —
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#119](https://github.com/mskwon1/game-schedule-arrange/issues/119)

## 한 줄 요약

Discord 서버마다 운영 채널을 설정하고 회원·모집·일정·발송을 분리한다.

## 문서

[PRD](PRD.md) · [ADR](ADR-0001-workspaces.md) · [TDD](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

공통 로그인과 Steam 원천 데이터를 공유하고, 서버별 회원 행이 권한과 참가 이력을 소유한다.

## 진행 / 다음 할 일

두 번째 독립 설계 검토를 통과해 구현 중이다.
