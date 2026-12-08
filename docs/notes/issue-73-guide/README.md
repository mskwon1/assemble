# issue-73-guide — 서비스 이용 가이드

- **상태**: 완료
- **갱신일**: 2026-12-09
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-73-guide` · **커밋**: 구현 `218000c`, main `3fa7b7b` · **PR**: [#74](https://github.com/mskwon1/assemble/pull/74)
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#73](https://github.com/mskwon1/assemble/issues/73)

## 한 줄 요약
웹과 Discord의 실제 화면으로 모집 생성·참가, 시간 제출, 일정 확정과 DM 알림을 안내한다.

## 문서
[PRD](PRD.md) · [ADR](ADR-0001-member-guide.md) · [TDD](TDD.md) · [TASKS](TASKS.md)

## 핵심 결정 (요약)
홈과 내 설정에서 찾아가는 회원 전용 가이드로 제공한다.

## 진행 / 다음 할 일
PR #74의 기존 가이드에 실제 화면 8장과 역할별 조율 흐름도를 추가했다. 운영 웹과 지정 채널의 `/약속 도움말` 개인 응답에서 확인했다. [검증 기록](VERIFICATION.md)

Discord 명령 입력과 개인 참가 버튼을 촬영한 두 장을 추가했다. 운영에 등록된 하위 명령과 생성 옵션을 대조했다.

웹·Discord 탭을 주소로 공유할 수 있다. Discord 도움말은 해당 탭을 열고 시간표 입력은 웹 탭으로 연결한다.
