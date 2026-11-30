# issue-108-guild-recruitment — 서버 멤버 초대와 카드 갱신

- **상태**: 완료
- **갱신일**: 2026-11-30
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-108-guild-recruitment` · **커밋**: `d0eabfa` · **PR**: [#110](https://github.com/mskwon1/game-schedule-arrange/pull/110)
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#108](https://github.com/mskwon1/game-schedule-arrange/issues/108) · [#109](https://github.com/mskwon1/game-schedule-arrange/issues/109)

## 한 줄 요약

방장이 서버 멤버에게 가입과 모집을 함께 초대하고, Discord 카드에서 현재 모집 상태를 확인한다.

## 문서

[PRD](PRD.md) · [ADR](ADR-0001-guild-invite.md) · [TDD](TDD.md) · [TASKS](TASKS.md) · [검증](VERIFICATION.md) · [실연동 결과](LIVE.md)

## 핵심 결정 (요약)

가입과 모집 초대는 선택한 Discord 계정에 귀속한다. 참가·DM 동의는 본인이 결정한다.

## 진행 / 다음 할 일

실제 서버 검색과 Discord OAuth 가입·모집 복귀, 초대 DM 상태 전이, 개인 카드 원본 갱신을 확인했다. 독립 구현 검토, 타입 검사, 린트, 빌드·배포 모드 기동, 자동 테스트 496건, 개발 브라우저 154건과 배포 브라우저 1건이 통과했다. GitHub CI와 병합 기록은 PR #110에서 확인할 수 있다.
