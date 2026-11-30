# 이슈별 구현 순서

[#117 서버리스 배포](issue-117-serverless/README.md)는 기존 웹·작업자를 패키징해 AWS 계정과 Supabase 프로젝트 준비 후 운영 검증으로 이어간다.

[#111 후속 약속](issue-111-follow-up/README.md)은 확정 일정·모집 방식·시간 조율 경로를 사용한다.

11월 30일에는 [자유·초대 모집 #95](issue-95-recruitment-modes/README.md)와 실연동 결함 #96–104를 함께 검증했다. 각 이슈의 원래 증상, 수정 후 결과와 화면 증거는 [검증 기록](issue-95-recruitment-modes/VERIFICATION.md)에 있다.

> 최신 실행 지침: 2026-11-13 사용자의 재개 요청에 따라 W01은 PR #48, D02a는 PR #49로 병합했다. D03a의 로컬 구현과 독립 구현 R1 검증도 완료했으며 PR·CI·병합 후 실제 제공자 검증을 진행한다. Sesh 질의로 기능 범위를 확대하지 않는다.

T13·T05 실제 연동과 W01까지 11/20 작업을 완료했고 T10a를 PR #39, T11을 PR #40으로 병합했다. T10b 실제 예약 DM 검증은 열어 두고 T12를 PR #42로 병합했으며 T13도 PR #43/main `5380985`로 완료했다. D04a도 서버 253/253·브라우저 92/92와 독립 구현 R2 PASS로 로컬 구현·검증을 완료했다. T05b 실제 동기화·검색 검증은 PR #41로 완료했다. [T09 인계](issue-9-proposal-consent/HANDOFF.md)에 이전 중단과 재개 이력을 보존한다. #36의 D04a 로컬 구현은 완료했고 D04b 실제 제공자 검증이 남아 있어 이슈는 열린 상태다.

계획 변경 [#20](https://github.com/mskwon1/game-schedule-arrange/issues/20)과 [#36](https://github.com/mskwon1/game-schedule-arrange/issues/36)을 반영한 현재 계약이다. 상태는 각 README가 기준이다. T01–T15 번호는 유지하고 D01–D04/W01을 포함해 총 20개 작업을 관리한다.

| 계획 | 이슈 | 작업 기록 | 의존 |
| --- | --- | --- | --- |
| T01 | [#1 앱 실행·DB·검증 기반](https://github.com/mskwon1/game-schedule-arrange/issues/1) | [issue-1-runtime-foundation](issue-1-runtime-foundation/README.md) | 없음 |
| T02 | [#2 공통 UI와 앱 화면 틀](https://github.com/mskwon1/game-schedule-arrange/issues/2) | [issue-2-shared-ui](issue-2-shared-ui/README.md) | T01 |
| T03 | [#3 관리자 초대·Discord 단일 로그인](https://github.com/mskwon1/game-schedule-arrange/issues/3) | [issue-3-invited-kakao-members](issue-3-invited-kakao-members/README.md) | T01, T02 |
| T04 | [#4 Discord 수신 동의·DM 확인](https://github.com/mskwon1/game-schedule-arrange/issues/4) | [issue-4-discord-readiness](issue-4-discord-readiness/README.md) | T03 |
| T05 | [#5 Steam 게임 검색·선택](https://github.com/mskwon1/game-schedule-arrange/issues/5) | [issue-5-steam-search](issue-5-steam-search/README.md) | T03 |
| T06 | [#6 저장형 DM 발송 작업자](https://github.com/mskwon1/game-schedule-arrange/issues/6) | [issue-6-notification-worker](issue-6-notification-worker/README.md) | T01, T04, T05 |
| T07 | [#7 모집 만들기·참가·마감·취소](https://github.com/mskwon1/game-schedule-arrange/issues/7) | [issue-7-recruitment](issue-7-recruitment/README.md) | T05, T06 |
| T08 | [#8 가능한 시간 입력·공통 구간·기한 관리](https://github.com/mskwon1/game-schedule-arrange/issues/8) | [issue-8-availability](issue-8-availability/README.md) | T07 |
| T09 | [#9 시간 제안·전원 동의·거절 후 재조율](https://github.com/mskwon1/game-schedule-arrange/issues/9) | [issue-9-proposal-consent](issue-9-proposal-consent/README.md) | T08 |
| T10 | [#10 확정 캘린더·예약 리마인더](https://github.com/mskwon1/game-schedule-arrange/issues/10) | [issue-10-calendar-reminders](issue-10-calendar-reminders/README.md) | T09 |
| T11 | [#11 재모집과 확정 빈자리 충원](https://github.com/mskwon1/game-schedule-arrange/issues/11) | [issue-11-recruitment-reopen](issue-11-recruitment-reopen/README.md) | T10 |
| T12 | [#12 확정 시간 변경·이전 응답 무효화](https://github.com/mskwon1/game-schedule-arrange/issues/12) | [issue-12-reschedule](issue-12-reschedule/README.md) | T10 |
| T13 | [#13 방장 양도·수락·이전 방장 불참](https://github.com/mskwon1/game-schedule-arrange/issues/13) | [issue-13-host-transfer](issue-13-host-transfer/README.md) | T10 |
| D01 | [#21 Discord 명령 수신·인증·중복 처리](https://github.com/mskwon1/game-schedule-arrange/issues/21) | [issue-21-discord-interactions](issue-21-discord-interactions/README.md) | T03, T06 |
| D02 | [#22 Discord 모집 조회·생성·참가·마감](https://github.com/mskwon1/game-schedule-arrange/issues/22) | [issue-22-discord-recruitment-actions](issue-22-discord-recruitment-actions/README.md) | D01, T07, T11 |
| D03 | [#23 Discord 잠정 일정 동의·거절 버튼](https://github.com/mskwon1/game-schedule-arrange/issues/23) | [issue-23-discord-proposal-actions](issue-23-discord-proposal-actions/README.md) | D01, T04, T09, T12 |
| D04 | [#36 확정 약속의 Discord 예약 이벤트](https://github.com/mskwon1/game-schedule-arrange/issues/36) | [issue-36-discord-scheduled-events](issue-36-discord-scheduled-events/README.md) | a: T10–T13, b: a + 시험 서버 설정 |
| W01 | [#24 웹 전체 흐름·반응형·접근성 완성도 검증](https://github.com/mskwon1/game-schedule-arrange/issues/24) | [issue-24-complete-web-acceptance](issue-24-complete-web-acceptance/README.md) | T03, T04, T05, T06, T07, T08, T09, T10, T11, T12, T13, D04a |

T14 배포는 T11–T13, D01–D04(D04b 포함), W01 및 모든 실제 제공자 조건 이후다. T15는 이후 1주 관찰이며 두 작업의 기존 번호를 바꾸지 않는다.

T07은 서버/DB와 웹 UI 두 PR이다. D01a도 프로토콜과 저장형 실행을 두 PR로 나눌 수 있다. a 구현과 b 실제 제공자 검증을 분리하는 이슈는 b 전까지 닫지 않는다. D01b의 실제 명령 관찰은 D02a 등록 후 D02b와 함께 수행할 수 있다.

기본 실행 순서와 원 T04 미커밋 코드 보존은 [전환 HANDOFF](issue-20-discord-first-plan/HANDOFF.md)를 따른다. 이전 Kakao 구현은 history와 PR #19로 보존하며 현재 Discord 완료 근거로 세지 않는다.

추가 개선 #67: [한글·별칭과 Steam 인기도 검색](issue-67-steam-search/README.md). T05의 전체 이름 검색을 유지하면서 공유 검색을 확장한다. 실제 Discord 검증 중단과 별개로 로컬 자동완성 계약만 검증한다.

추가 개선 [#90 모집 초대 DM](issue-90-party-invites/README.md)은 T06 알림 워커와 T07 모집 상세를 사용한다.
