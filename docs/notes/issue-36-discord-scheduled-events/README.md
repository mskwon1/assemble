# issue-36-discord-scheduled-events — Discord 예약 이벤트 연동

- **상태**: 계획
- **갱신일**: 2026-11-06
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-36-discord-events` (base main `5380985`) · **커밋**: — · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

웹에서 전원 동의로 확정한 약속을 Discord 예약 이벤트로 게시하고 재조율·취소를 반영한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | 사용자 범위·공개 경계·AC01–AC07 |
| [TDD.md](TDD.md) | 동기화 작업·원격 결과 조정·웹 상태·검증 |
| [IMPLEMENTATION-CONTRACT.md](IMPLEMENTATION-CONTRACT.md) | 현재 소스·저장/잠금/API/웹·검증의 실행 계약 |
| [ADR-0002](ADR-0002-durable-attempts-and-server-settings.md) | durable attempt와 서버 설정 구체화 |
| [TASKS.md](TASKS.md) | D04a 로컬 구현과 D04b 실제 제공자 검증 |
| [ADR-0001-one-way-events.md](ADR-0001-one-way-events.md) | 앱 기준 단방향·External 이벤트와 DM 분리 |

## 핵심 결정 (요약)

- 전원 동의 후 생성하고 재조율·전체 취소 때 이전 이벤트를 종료한다. 재확정은 새 이벤트다. 충원·개인 취소·방장 양도는 기존 시간과 이벤트를 유지한다.
- Interested는 앱 참가·동의를 대신하지 않는다. 하루 전·1시간 전 개인 DM은 유지한다.
- 첫 구현 기본안은 한 친구 서버의 External 이벤트다. 서버 전체에 제목·시간·웹 링크를 게시한다는 안내와 관리자 활성화를 거친다. 참가자 프로필·가능 시간은 게시하지 않는다.

## 진행 / 다음 할 일

- [이슈 #36](https://github.com/mskwon1/game-schedule-arrange/issues/36), 0/2. 최초 계획은 PR #37과 독립 문서 R2 PASS로 기록했다. 이후 사용자가 구현을 재개했고 T13은 PR #43/main `5380985`로 완료했다.
- 2026-11-06 실제 공통 finalizer·취소 경계·provider control·worker를 대조하고 구현 계약과 ADR-0002 초안을 작성했다. 별도 소스/계약 R1 PASS를 받아 ADR-0002를 채택했다. D04a 상태/서버·transport/worker·웹 구현에 착수한다. 실제 앱 검증은 아직 없다.
- 한 친구 서버 External 게시, 전원 동의/기존 DM 유지와 관리자 노출 동의 계약은 그대로다. Sesh 질의는 기능 추가로 취급하지 않는다.
- D04b에는 시험 guild·Create Events 권한·HTTPS 앱 주소와 관리자 게시 설정이 필요하다. 실제 이벤트·봇 권한은 아직 변경하지 않았다. T14 유료 배포가 먼저 필요하지 않다.

## 부속 산출물 (선택)

- [API-RESEARCH.md](API-RESEARCH.md) — 공식 API와 기존 DM 구현 조사, 사실·설계·미검증 구분.
- [VERIFICATION.md](VERIFICATION.md) — 독립 문서 검토와 정적 검증, 실제 구현 미검증 범위.

- [BOT-COMPARISON.md](BOT-COMPARISON.md) — 사용자 요청에 따라 국내 픽가드와 해외 Sesh/Apollo/Raid-Helper를 공식 문서로 비교한 참고 조사.
