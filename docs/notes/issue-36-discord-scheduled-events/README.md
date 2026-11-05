# issue-36-discord-scheduled-events — Discord 예약 이벤트 연동

- **상태**: 계획
- **갱신일**: 2026-11-05
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-36-discord-scheduled-events-plan` (base `main`, 검토된 T09 계획 포함) · **커밋**: [0a96fb7](https://github.com/mskwon1/game-schedule-arrange/commit/0a96fb7) · **PR**: [#37](https://github.com/mskwon1/game-schedule-arrange/pull/37)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

웹에서 전원 동의로 확정한 약속을 Discord 예약 이벤트로 게시하고 재조율·취소를 반영한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | 사용자 범위·공개 경계·AC01–AC07 |
| [TDD.md](TDD.md) | 동기화 작업·원격 결과 조정·웹 상태·검증 |
| [TASKS.md](TASKS.md) | D04a 로컬 구현과 D04b 실제 제공자 검증 |
| [ADR-0001-one-way-events.md](ADR-0001-one-way-events.md) | 앱 기준 단방향·External 이벤트와 DM 분리 |

## 핵심 결정 (요약)

- 전원 동의 후 생성하고 재조율·전체 취소 때 이전 이벤트를 종료한다. 재확정은 새 이벤트다. 충원·개인 취소·방장 양도는 기존 시간과 이벤트를 유지한다.
- Interested는 앱 참가·동의를 대신하지 않는다. 하루 전·1시간 전 개인 DM은 유지한다.
- 첫 구현 기본안은 한 친구 서버의 External 이벤트다. 서버 전체에 제목·시간·웹 링크를 게시한다는 안내와 관리자 활성화를 거친다. 참가자 프로필·가능 시간은 게시하지 않는다.

## 진행 / 다음 할 일

- [이슈 #36](https://github.com/mskwon1/game-schedule-arrange/issues/36). 구현 진행 0/2. 계획 추가 당시에는 **구현 일시정지를 유지**했다. 이후 2026-11-05 별도 재개 요청에 따라 T09부터 순서대로 진행하며 D04는 선행 작업 이후다. 실제 이벤트·설정·DB를 변경하지 않았다. 독립 문서 검토 R2 PASS 후 새 ADR을 Accepted로 전환했다.
- 사용자 재개 요청 후 T09–T13의 실제 계약을 완성하고 D04a를 구현한다. 이후 공개 가능한 시험 웹 주소·guild 설정·봇 권한을 준비해 D04b를 검증한다. T14 배포를 먼저 할 필요는 없다.
- 현재 UI는 설계뿐이다. 실제 동기화·웹 화면·Discord 가시성은 아직 검증하지 않았다.

## 부속 산출물 (선택)

- [API-RESEARCH.md](API-RESEARCH.md) — 공식 API와 기존 DM 구현 조사, 사실·설계·미검증 구분.
- [VERIFICATION.md](VERIFICATION.md) — 독립 문서 검토와 정적 검증, 실제 구현 미검증 범위.

- [BOT-COMPARISON.md](BOT-COMPARISON.md) — 사용자 요청에 따라 국내 픽가드와 해외 Sesh/Apollo/Raid-Helper를 공식 문서로 비교한 참고 조사.
