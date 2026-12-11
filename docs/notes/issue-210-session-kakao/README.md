# 로그인 유지와 카카오톡 링크 열기

- **상태**: 리뷰
- **갱신일**: 2026-12-10
- **대상 레포**: assemble
- **브랜치**: `feature/issue-210-login-recovery`
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#210](https://github.com/mskwon1/assemble/issues/210) 연관 후속 작업

## 한 줄 요약

모집 보기에서 Discord 서버 멤버가 한 번의 인증으로 가입하거나 로그인하고, 문제가 생기면 원인과 다음 행동을 안내받는다.

## 문서

[PRD](PRD.md) · [세션 ADR](ADR-0001-browser-session.md) · [로그인 복구 ADR](ADR-0002-login-recovery.md) · [모집 가입 ADR](ADR-0003-party-entry.md) · [TDD](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

Better Auth의 세션 갱신과 카카오톡의 외부 열기를 독립적으로 적용한다. Discord Activity와 앱 계정 전달은 #210에서 별도로 검토한다.

## 진행 / 다음 할 일

모집 진입과 오류 안내는 독립 설계 검토 및 로컬 OAuth·브라우저 검증을 통과했다. 실제 Discord 앱에서 신규 계정으로 가입하는 과정과 카카오톡 앱 전환은 기기별로 확인해야 한다.
