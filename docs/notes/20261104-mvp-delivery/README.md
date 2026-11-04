# 20261104-mvp-delivery — 초대 기반 게임 약속 MVP

- **상태**: 구현중
- **갱신일**: 2026-11-05
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `docs/mvp-delivery-plan` (base `main`) · **커밋**: [823918f](https://github.com/mskwon1/game-schedule-arrange/commit/823918ffc7227ce8f0744c0a5a312df15e6d748e) · **PR**: [#14](https://github.com/mskwon1/game-schedule-arrange/pull/14)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

Discord 단일 로그인·완성형 웹·빠른 명령을 포함한 19개 작업의 의존성·산출물·완료 조건을 정의한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | 첫 버전의 목표·비목표와 수용기준 AC01–AC14 |
| [TDD.md](TDD.md) | 작업 의존도, 모듈·상태·알림의 소유권과 검증 연결 |
| [TASKS.md](TASKS.md) | T01–T15와 D01–D03/W01의 구현 단위·선행조건·측정 가능한 완료 기준 |
| [ADR-0001-delivery-slices.md](ADR-0001-delivery-slices.md) | 과거 15개 분할의 결정 (Superseded) |
| [ADR-0002-discord-web-delivery.md](ADR-0002-discord-web-delivery.md) | 현재 Discord·웹 작업 분할 |

## 핵심 결정 (요약)

- **ADR-0002** — T01–T15 번호와 과거 이력을 유지하며 Discord 단일 신원과 D01–D03/W01을 추가한다. 웹 모든 기능을 완성하고 빠른 행동은 공통 명령을 재사용한다.

## 진행 / 다음 할 일

- 현재 목표 기준 구현은 **4/19**다. T01/T02/T06/T07을 완료했으며 T03/T04/T05의 로컬 구현과 남은 실제 검증을 구분한다. 과거 Kakao T03a의 PR #19는 현재 Discord 목표의 완료로 세지 않는다.
- 계획 변경 #20의 문서/이슈 갱신을 마쳤고 사용자 요청으로 구현을 재개했다. 현재 실행은 [HANDOFF](../issue-20-discord-first-plan/HANDOFF.md)를 따른다.
- T03a는 PR #27/29, T04a는 PR #28, T05a는 PR #30으로 병합했다. 실제 초대 로그인·세션 유지·본인 DM 수신/확인 저장과 수정 후 로그아웃·Discord 승인 취소 복귀를 확인했다. T06 작업자는 PR #31, T07 모집 서버·웹은 PR #32/33으로 병합했고 T08–T13의 업무 규칙과 완전한 웹 UI를 이어간다. 남은 실제 예외 흐름과 Steam 키 검증은 각 b 단계에 보존한다.
- D01 → D02/D03는 해당 웹 기능 이후 연결한다. W01은 웹만으로 전체 흐름을 완주한다. T14는 전체 로컬/실연동·실기기·복구 조건 이후 출시하며 T15는 실제 1주 관찰이다.
- 실제 앱/봇/시험 서버·수신자·개발 HTTPS 주소·Steam 키는 실행 시 확보한다. 비밀값을 문서에 넣지 않는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 두 독립 검토 라운드의 판정, 수정 사항, 계획 검증과 실제 구현 검증의 구분.

- 2026-11-04 재개: 최신 main 기준 별도 작업 공간에서 T03 Discord 단일 로그인부터 진행한다. 원 T04 미커밋 소스는 보존하며 실제 제공자 미검증은 각 b 단계에 남긴다.
