# 이슈별 구현 순서

T01–T13 실행 요청의 이슈·노트·브랜치 연결이다. 상태는 각 README가 기준이다. T14 배포와 T15 1주 관찰은 후속 범위다.

| 계획 | 이슈 | 작업 기록 | 의존 |
| --- | --- | --- | --- |
| T01 | [#1 앱 실행·DB·검증 기반](https://github.com/mskwon1/game-schedule-arrange/issues/1) | [issue-1-runtime-foundation](issue-1-runtime-foundation/README.md) | 없음 |
| T02 | [#2 공통 UI와 앱 화면 틀](https://github.com/mskwon1/game-schedule-arrange/issues/2) | [issue-2-shared-ui](issue-2-shared-ui/README.md) | #1 |
| T03 | [#3 관리자 초대·카카오 로그인](https://github.com/mskwon1/game-schedule-arrange/issues/3) | [issue-3-invited-kakao-members](issue-3-invited-kakao-members/README.md) | #1, #2 |
| T04 | [#4 Discord 연결·DM 수신 준비](https://github.com/mskwon1/game-schedule-arrange/issues/4) | [issue-4-discord-readiness](issue-4-discord-readiness/README.md) | #3 |
| T05 | [#5 Steam 게임 검색·선택](https://github.com/mskwon1/game-schedule-arrange/issues/5) | [issue-5-steam-search](issue-5-steam-search/README.md) | #3 |
| T06 | [#6 저장형 DM 발송 작업자](https://github.com/mskwon1/game-schedule-arrange/issues/6) | [issue-6-notification-worker](issue-6-notification-worker/README.md) | #1, #4, #5 |
| T07 | [#7 모집 만들기·참가·마감·취소](https://github.com/mskwon1/game-schedule-arrange/issues/7) | [issue-7-recruitment](issue-7-recruitment/README.md) | #5, #6 |
| T08 | [#8 가능한 시간 입력·공통 구간·기한 관리](https://github.com/mskwon1/game-schedule-arrange/issues/8) | [issue-8-availability](issue-8-availability/README.md) | #7 |
| T09 | [#9 시간 제안·전원 동의·거절 후 재조율](https://github.com/mskwon1/game-schedule-arrange/issues/9) | [issue-9-proposal-consent](issue-9-proposal-consent/README.md) | #8 |
| T10 | [#10 확정 캘린더·예약 리마인더](https://github.com/mskwon1/game-schedule-arrange/issues/10) | [issue-10-calendar-reminders](issue-10-calendar-reminders/README.md) | #9 |
| T11 | [#11 재모집과 확정 빈자리 충원](https://github.com/mskwon1/game-schedule-arrange/issues/11) | [issue-11-recruitment-reopen](issue-11-recruitment-reopen/README.md) | #10 |
| T12 | [#12 확정 시간 변경·이전 응답 무효화](https://github.com/mskwon1/game-schedule-arrange/issues/12) | [issue-12-reschedule](issue-12-reschedule/README.md) | #10 |
| T13 | [#13 방장 양도·수락·이전 방장 불참](https://github.com/mskwon1/game-schedule-arrange/issues/13) | [issue-13-host-transfer](issue-13-host-transfer/README.md) | #10 |

T07은 서버/DB와 UI 두 PR, 나머지는 원칙적으로 이슈별 한 PR이다. 외부 연동 검증 미완료는 이슈를 열어 둔다.
