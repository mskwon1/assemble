# 20261104-mvp-delivery — 초대 기반 게임 약속 MVP

- **상태**: 구현중
- **갱신일**: 2026-11-06
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-13-host-transfer` (base `main` `9bdb22d`) · **커밋**: [084f685](https://github.com/mskwon1/game-schedule-arrange/commit/084f685473b7b303466bbf8ca03c8e5791642c27) · **PR**: [#43](https://github.com/mskwon1/game-schedule-arrange/pull/43)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

Discord 단일 로그인·완성형 웹·빠른 명령을 포함한 20개 작업의 의존성·산출물·완료 조건을 정의한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | 첫 버전의 목표·비목표와 수용기준 AC01–AC15 |
| [TDD.md](TDD.md) | 작업 의존도, 모듈·상태·알림의 소유권과 검증 연결 |
| [TASKS.md](TASKS.md) | T01–T15와 D01–D04/W01의 구현 단위·선행조건·측정 가능한 완료 기준 |
| [ADR-0001-delivery-slices.md](ADR-0001-delivery-slices.md) | 과거 15개 분할의 결정 (Superseded) |
| [ADR-0002-discord-web-delivery.md](ADR-0002-discord-web-delivery.md) | Discord·웹 작업 분할의 기존 결정 |
| [ADR-0003-scheduled-events-delivery.md](ADR-0003-scheduled-events-delivery.md) | D04 추가와 일시정지 유지 |

## 핵심 결정 (요약)

- **ADR-0002** — T01–T15 번호와 과거 이력을 유지하며 Discord 단일 신원과 D01–D03/W01을 추가한다. 웹 모든 기능을 완성하고 빠른 행동은 공통 명령을 재사용한다.

- **ADR-0003** — [D04](../issue-36-discord-scheduled-events/README.md)를 추가하고 W01/T14 검증에 연결한다. 기존 번호·완료 이력과 구현 일시정지를 유지한다.

## 진행 / 다음 할 일

- **현재 실행 지침**: 2026-11-06 사용자의 명시적 재개 요청으로 T13을 완료했고 D04a도 로컬 구현·독립 구현 R2 검증을 완료했다. 실제 시험 준비는 [D04 인계](../issue-36-discord-scheduled-events/HANDOFF.md)를 따른다. [T13 인계](../issue-13-host-transfer/HANDOFF.md)의 중단/재개 이력과 검증 범위를 따른다.

- 현재 목표 기준 구현은 **10/20**다. T01/T02/T05/T06/T07/T08/T09/T11/T12/T13를 완료했으며 T03/T04의 로컬 구현과 남은 실제 검증을 구분한다. 과거 Kakao T03a의 PR #19는 현재 Discord 목표의 완료로 세지 않는다.
- 2026-11-05 새 사용자 요청으로 T09부터 구현을 재개했다. [T09 HANDOFF](../issue-9-proposal-consent/HANDOFF.md)의 초기 코드와 T10 문서 초안을 보존한다. D04 계획 추가 당시의 중단 이후 별도 재개 요청을 받았다.
- T03a는 PR #27/29, T04a는 PR #28, T05a는 PR #30으로 병합했다. 실제 초대 로그인·세션 유지·본인 DM 수신/확인 저장과 수정 후 로그아웃·Discord 승인 취소 복귀를 확인했다. T06 작업자는 PR #31, T07 모집 서버·웹은 PR #32/33으로 병합했고 T08은 PR #34/35로 완료했다. T09–T13의 업무 규칙과 완전한 웹 UI는 재개 후 이어간다. 남은 실제 인증·알림 예외 흐름은 각 b 단계에 보존한다. Steam 실제 검증은 PR #41로 완료했다.
- D01 → D02/D03는 해당 웹 기능 이후 연결한다. D04a는 T10–T13 이후, D04b는 시험 서버 설정 이후다. W01은 D04a를 포함해 웹만으로 전체 흐름을 완주하고 T14는 D04b를 요구한다. T14는 전체 로컬/실연동·실기기·복구 조건 이후 출시하며 T15는 실제 1주 관찰이다.
- 실제 앱/봇/시험 서버·수신자·개발 HTTPS 주소·Steam 키는 실행 시 확보한다. 비밀값을 문서에 넣지 않는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 두 독립 검토 라운드의 판정, 수정 사항, 계획 검증과 실제 구현 검증의 구분.

- 2026-11-04 재개: 최신 main 기준 별도 작업 공간에서 T03 Discord 단일 로그인부터 진행한다. 원 T04 미커밋 소스는 보존하며 실제 제공자 미검증은 각 b 단계에 남긴다.

- T09 PR #38이 main `16af3b4`로 병합됐다. T10a의 준비 계약을 최신 main으로 옮기고 실제 finalizer/알림 무효화 경계를 대조했다. T10b 실제 DM 확인은 별도 조건으로 유지한다.

- T10a는 PR #39/main `1dfd7a5`로 병합했다(독립 PASS, PG 147·브라우저 65·CI SUCCESS). T10b는 별도 미완료다. T11 재모집·확정 빈자리 충원의 문서/최종 소스 대조를 마치고 서버·웹 구현을 시작했다.

- T11 재모집·확정 빈자리 충원은 PR #40/main `167b294`로 병합했고 #11을 닫았다. T05b 실제 동기화·검색도 후속 PR #41로 검증·병합해 완료했다.

- T05a/b는 PR #41/main `3ea8e66`까지 독립 검증·CI를 통과해 전체 완료했다. T12 확정 시간 변경의 서버·웹 구현과 검증을 진행한다.

- T12는 실제 PG 182/182·브라우저 77/77과 독립 구현/CI PASS 후 PR #42/main `9bdb22d`로 완료했다. T13은 보강 계약 검토와 선행 소스 대조를 거쳐 구현했으며, PG 202/202·브라우저 85/85와 독립 구현 R1/CI PASS 후 PR #43/main `5380985`로 완료했다. D04a도 PostgreSQL 253/253·브라우저 92/92와 독립 R2를 통과했다. D04b의 실제 서버 검증은 별도 조건으로 남는다.
