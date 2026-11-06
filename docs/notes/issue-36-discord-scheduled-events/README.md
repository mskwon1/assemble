# issue-36-discord-scheduled-events — Discord 예약 이벤트 연동

- **상태**: 구현중
- **갱신일**: 2026-11-06
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-36-discord-events` (base main `5380985`) · **커밋**: [a71ca79](https://github.com/mskwon1/game-schedule-arrange/commit/a71ca793ff0bfca3c89ee162dfc8a90e8c7e9841) · **PR**: [#44](https://github.com/mskwon1/game-schedule-arrange/pull/44)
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

- [이슈 #36](https://github.com/mskwon1/game-schedule-arrange/issues/36), **1/2**. D04a의 저장형 동기화·웹 상세/관리·복구를 구현하고 독립 구현 R2 PASS를 받았다. 앱 소스 [a71ca79](https://github.com/mskwon1/game-schedule-arrange/commit/a71ca793ff0bfca3c89ee162dfc8a90e8c7e9841)을 [#44](https://github.com/mskwon1/game-schedule-arrange/pull/44)로 제출했다. 최종 head의 CI와 병합 상태는 PR에서 확인한다. D04b 실제 검증 전에는 이슈를 닫지 않는다.
- 최종 서버 회귀 **253/253**, 브라우저 **92/92**, 타입·린트·빌드·프로덕션·디자인 검사를 통과했다. R1의 AC03 실행 증거 공백을 실제 충원·개인 취소·양도 명령의 binding/시간/작업 보존 시험으로 보완했다. R2에서는 그 시험 외 앱/브라우저 소스가 동일함을 확인했다. PR CI의 재조율 브라우저 시험 1건 재시도 통과는 로컬 결과와 구분해 VERIFICATION과 W01에 기록했다.
- 전원 동의/기존 DM 유지, 한 친구 서버에 게임명·시간·링크를 게시하는 관리자 노출 동의 계약은 그대로다. Sesh 질의에 따른 기능 확대는 없다.
- D04b에는 시험 서버 ID·Create Events 권한·접근 가능한 HTTPS 주소와 관리자 게시 설정이 필요하다. 실제 이벤트·봇 권한·개발 DB는 이 구현 검증에서 변경하지 않았다. T14 유료 배포가 먼저 필요하지 않다.

## 부속 산출물 (선택)

- [API-RESEARCH.md](API-RESEARCH.md) — 공식 API와 기존 DM 구현 조사, 사실·설계·미검증 구분.
- [VERIFICATION.md](VERIFICATION.md) — 독립 검토와 실행 검증 근거.
- [LIVE-VERIFICATION.md](LIVE-VERIFICATION.md) — 아직 실행하지 않은 실제 시험의 준비·순서·결과 기록.
- [HANDOFF.md](HANDOFF.md) — 작업 checkout·시험 DB 승인 범위·남은 검증.
- [TEST-MATRIX.md](TEST-MATRIX.md) — 구현 계약의 실행 증거 대응표.

- [BOT-COMPARISON.md](BOT-COMPARISON.md) — 사용자 요청에 따라 국내 픽가드와 해외 Sesh/Apollo/Raid-Helper를 공식 문서로 비교한 참고 조사.
