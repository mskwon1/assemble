# Discord 로그인 보안 보강

- **상태**: 리뷰
- **갱신일**: 2026-12-02
- **대상 레포**: assemble
- **브랜치**: `feature/issue-139-discord-oauth`
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#139](https://github.com/mskwon1/assemble/issues/139)

## 한 줄 요약

Discord 로그인에 PKCE와 발급자 검증을 적용하고 인증 응답의 저장과 참조 주소 전달을 제한한다.

## 문서

[PRD](PRD.md) · [ADR](ADR-0001-discord-callback.md) · [TDD](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

Discord가 등록 주소로 보내는 GET 응답만 처리하고 같은 Discord 계정과 서버 측 state를 유지한다.

## 진행 / 다음 할 일

보강 검증과 Chrome 차단 해제 여부를 별도로 기록한다.
