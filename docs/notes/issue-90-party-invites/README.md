# issue-90-party-invites — 모집 초대 DM

- **상태**: 완료
- **갱신일**: 2026-11-26
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-90-party-invites` · **커밋**: `163b07a` · **PR**: [#91](https://github.com/mskwon1/game-schedule-arrange/pull/91)
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#90](https://github.com/mskwon1/game-schedule-arrange/issues/90)

## 한 줄 요약

방장이 친구에게 Discord 멘션과 모집 링크가 담긴 개인 초대를 보낸다.

## 문서

[PRD](PRD.md) · [ADR](ADR-0001-invitation.md) · [TDD](TDD.md) · [TASKS](TASKS.md) · [검증](VERIFICATION.md)

## 핵심 결정 (요약)

초대 DM에는 방장의 Discord 계정을 표시한다. 수신자가 직접 참가한다.

## 진행 / 다음 할 일

모집 상세에서 보낸 개인 초대에 방장의 Discord 계정, 모집 인원, 링크가 포함된다. 전체 회귀와 독립 검토를 마치고 main에 병합했다. 실제 Discord 앱에서 표시 이름 확인은 남아 있다.

11월 26일 보완으로 방장이 정한 플레이 시점을 초대 DM에 함께 표시한다.
