# 로그인 유지와 카카오톡 링크 열기

- **상태**: 리뷰
- **갱신일**: 2026-12-10
- **대상 레포**: assemble
- **브랜치**: `feature/issue-210-session-kakao`
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#210](https://github.com/mskwon1/assemble/issues/210) 연관 후속 작업

## 한 줄 요약

어셈블 로그인을 30일간 유지하고 카카오톡에서 로그인이 필요한 링크를 기본 브라우저로 연다.

## 문서

[PRD](PRD.md) · [ADR](ADR-0001-browser-session.md) · [TDD](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

Better Auth의 세션 갱신과 카카오톡의 외부 열기를 독립적으로 적용한다. Discord Activity와 앱 계정 전달은 #210에서 별도로 검토한다.

## 진행 / 다음 할 일

독립 설계 검토, 로컬 DB와 브라우저 검증을 통과했다. 카카오톡 앱에서 직접 전환되는지는 기기별로 확인해야 한다.
