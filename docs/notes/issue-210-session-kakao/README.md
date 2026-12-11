# 로그인 유지와 카카오톡 링크 열기

- **상태**: 리뷰
- **갱신일**: 2026-12-10
- **대상 레포**: assemble
- **브랜치**: `feature/issue-210-party-server-icon`
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#210](https://github.com/mskwon1/assemble/issues/210) 연관 후속 작업

## 한 줄 요약

모집 보기 카드에 대상 Discord 서버 아이콘을 표시하고 한 번의 인증으로 가입과 로그인을 처리한다.

## 문서

[PRD](PRD.md) · [세션 ADR](ADR-0001-browser-session.md) · [로그인 복구 ADR](ADR-0002-login-recovery.md) · [모집 가입 ADR](ADR-0003-party-entry.md) · [TDD](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

Better Auth의 세션 갱신과 카카오톡의 외부 열기를 독립적으로 적용한다. Discord Activity와 앱 계정 전달은 #210에서 별도로 검토한다.

## 진행 / 다음 할 일

[모집 진입과 오류 안내](https://github.com/mskwon1/assemble/pull/212)는 운영에 반영했다. R7은 로컬 운영용 빌드에서 실제 서버 아이콘 표시, 이미지가 없을 때의 처리와 로그인 버튼 정렬을 확인했다.
