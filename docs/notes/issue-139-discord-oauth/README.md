# Discord 로그인 보안 보강

- **상태**: 운영
- **갱신일**: 2026-12-02
- **대상 레포**: assemble
- **브랜치**: `feature/issue-139-discord-oauth` · **운영 커밋**: `6b981f8` · [PR #144](https://github.com/mskwon1/assemble/pull/144)
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#139](https://github.com/mskwon1/assemble/issues/139)

## 한 줄 요약

Discord 로그인에 PKCE와 발급자 검증을 적용하고 인증 응답의 저장과 참조 주소 전달을 제한한다.

## 문서

[PRD](PRD.md) · [ADR](ADR-0001-discord-callback.md) · [TDD](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

Discord가 등록 주소로 보내는 GET 응답만 처리하고 같은 Discord 계정과 서버 측 state를 유지한다.

## 진행 / 다음 할 일

운영에서 실제 Discord 로그인과 회원 홈 복귀를 확인했다. 일반 Chrome 표준 보호에서는 같은 콜백의 경고가 재현돼 [이슈 #139](https://github.com/mskwon1/assemble/issues/139)를 열어 두었다.
