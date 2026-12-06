# issue-147-party-presentation — 모집 목록과 상세

- **상태**: 운영
- **갱신일**: 2026-12-06
- **대상 레포**: assemble (개인 github.com)
- **브랜치**: feature/issue-147-member-actions
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#147](https://github.com/mskwon1/assemble/issues/147)

## 한 줄 요약

모집 상세와 내 약속 카드에서 참가자 본인에게 필요한 다음 행동을 연다.

## 문서

[요구사항](PRD.md) · [결정](ADR-0001-party-controls.md) · [설계](TDD.md) · [태스크](TASKS.md) · [검증 결과와 스크린샷](VERIFICATION.md)

## 핵심 결정 (요약)

한 모달에서 DM 가능 회원과 검색이 필요한 서버 멤버 초대를 지원한다. 방장 혼자일 때 전체 취소의 확인창에서 이유를 안내한다.

## 진행 / 다음 할 일

모집 상세에 참가자를 한 줄씩 표시하고 방장을 왕관으로 구분한다. [PC·휴대폰 검증 화면](VERIFICATION.md#모집-상세-참가자-명단)

A13 참가자별 바로가기를 구현했다. [실제 화면과 검증 결과](VERIFICATION.md#참가자별-다음-행동)를 기록했다.

[PR #154](https://github.com/mskwon1/assemble/pull/154)를 운영에 배포했다. 게임 찾기 카드 여백, 모집 제목 옆 Steam 아이콘과 가격, 서버 선택, 열린 모집 필터, 웹과 Discord의 시간 단위 입력을 확인했다. [후속 검증과 화면](VERIFICATION.md#게임-카드와-모집-입력-후속)을 참고한다.

[PR #151](https://github.com/mskwon1/assemble/pull/151)의 화면 변경 `9bb811b`를 운영에 배포했다. 한판하자 서버에서 모집 상세·목록과 게임 검색 후 선택 카드를 확인했다. [PC·모바일 비교](VERIFICATION.md#stitch-화면-검토-후속)에 캡처와 여백 측정 결과를 기록했다.

[PR #148](https://github.com/mskwon1/assemble/pull/148)을 병합했다. 2026-12-03 운영 배포본 `95ebaa7`에서 게임 검색·모집 초안·명단·상세·초대 모달을 확인했다.

[후속 PR #149](https://github.com/mskwon1/assemble/pull/149) 배포 후 실제 모집의 표지 정렬과 게임 찾기의 두 카드를 운영에서 확인했다. [검증 결과와 화면](VERIFICATION.md#표지와-관심-카드-후속-검증)에 기록했다.

모집 상세 표지의 위·왼쪽 여백과 진행 바까지의 간격을 맞췄다. [수정 전후 화면](VERIFICATION.md#모집-상세-카드-안쪽-여백)을 비교할 수 있다.
