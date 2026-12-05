# issue-152-multi-invite — 한 번에 여러 명 초대

- **상태**: 운영
- **갱신일**: 2026-12-05
- **대상 레포**: assemble (개인 github.com)
- **브랜치**: feature/issue-152-multi-invite
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#152](https://github.com/mskwon1/assemble/issues/152)

## 한 줄 요약

방장이 모집 상세에서 여러 친구를 골라 한 번에 초대하고 각 사람의 결과를 확인한다.

## 문서

[요구사항](PRD.md) · [결정](ADR-0001-recipient-selection.md) · [설계](TDD.md) · [태스크](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

두 목록의 같은 Discord 계정은 선택 한 건으로 취급하고 계정별 DM·가입 링크 규칙을 따른다.

## 진행 / 다음 할 일

[PR #153](https://github.com/mskwon1/assemble/pull/153)을 운영에 배포했다. 테스트 환경에서 두 명 초대와 실패한 사람 재시도를 확인했고, 운영에서는 방장 계정으로 초대 창과 서버 멤버 검색을 확인했다. [모바일 선택 화면](selected-360.png) · [검증 기록](VERIFICATION.md)

친구 프로필 사진을 표시한다. 서버 목록을 열면 미가입자를 포함해 초대 가능한 멤버가 최대 10명 보이며 이름·Discord ID로 자동 검색한다.
