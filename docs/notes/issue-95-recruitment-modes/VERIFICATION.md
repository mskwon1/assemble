# 모집 방식 검증

## 2026-11-30 독립 설계 검토

**판정 PASS** · 검토 대상은 PRD, ADR-0001, TDD, TASKS, README와 작업 색인이다. 설계 시점의 검토이며 구현 검증은 T4에서 실행한다.

| 수용 기준 | 설계·태스크와 대조한 근거 |
| --- | --- |
| A1 | TDD 6·7과 T1은 DB 기본값과 기존 생성 명령의 재시도 호환을 다룬다. 기존 서비스의 stableCreatePayload와 생성 경로를 확인했다. |
| A2 | TDD 1·8과 T3은 목록·상세 내용을 공개하고 참가 가능 여부만 바꾼다. 웹과 Discord가 공통 읽기 모델을 소비한다. |
| A3 | TDD 4·6·8과 T2는 방장 초대·알림을 한 트랜잭션에서 저장하고 참가와 확정 후 충원에서도 모집과 계정 복합키를 검사한다. 두 명령이 모두 모집 행을 잠그는 것을 확인했다. |
| A4 | TDD 7–9와 T2·T4는 전달받은 링크·낡은 버튼을 통한 요청도 서버에서 같은 기준으로 검사한다. 명령 재시도와 정원은 기존 정책을 따른다. |

사용자의 공개 범위 결정, 기존 직접 초대 및 DM 수신 준비 계약, README 메타 6줄, INDEX의 계획 상태·요약·날짜, 문서 템플릿과 로컬 링크를 확인했다. 검토 중 PRD의 현행 제품 및 직접 초대 참조가 추가됐다.

근거는 [현재 제품 요구사항](../../requirements.md), [이전 초대 기능](../issue-90-party-invites/README.md), [참가·충원·조회 서비스](../../../src/modules/events/service.ts), [초대 서비스](../../../src/modules/events/invitations.server.ts), [Discord 명령](../../../src/modules/discord/commands/production.server.ts), [설계](TDD.md)와 [태스크](TASKS.md)다.

[PR #105](https://github.com/mskwon1/game-schedule-arrange/pull/105)의 [GitHub CI](https://github.com/mskwon1/game-schedule-arrange/actions/runs/46280639013)가 통과한 뒤 `main`의 `372cb06`으로 병합했다. 기능 이슈 #95, 연동 결함 #96–104, 취소 후 탐색 #106의 종료 상태를 각각 확인했다.

## 웹·Discord·Steam 실연동 재검증

2026-11-30 KST. 허용된 테스트 채널, 두 계정의 봇 DM, 테스트 서버 예약 이벤트를 사용했다. 앱 테스트는 공개 HTTPS를 경유했다. 아래의 시각과 결과는 [실행 관측값](findings/live-checks.json)에서 대조할 수 있다.

| 이슈 | 사용자 흐름 | 수정 후 관측 |
| --- | --- | --- |
| [#95](https://github.com/mskwon1/game-schedule-arrange/issues/95) | 자유 모집·초대 모집 | 실제 Discord 명령으로 초대 모집을 만들었다. 초대 전에는 회원이 상세를 읽을 수 있고 서버가 참가를 거절했다. 같은 계정이 초대 DM을 받은 뒤 공개 HTTPS 웹에서 참가해 2/2로 마감됐다. 자유 모집 기본값과 확정 후 충원 권한은 PostgreSQL 및 브라우저 시험에서도 통과했다. |
| [#96](https://github.com/mskwon1/game-schedule-arrange/issues/96) | 재조율 후 새 예약 게시 | 시간을 바꾼 뒤 테스트 서버에 이전 예약이 사라지고 새 ID의 예약 한 건만 정확한 시각에 올라왔다. |
| [#97](https://github.com/mskwon1/game-schedule-arrange/issues/97) | 삭제된 Discord 예약 복구 | 실제 예약을 삭제한 뒤 앱이 누락으로 표시했고, 관리자의 재생성으로 새로운 Discord 예약 ID를 받았다. |
| [#98](https://github.com/mskwon1/game-schedule-arrange/issues/98) | 취소 후 남던 정리 작업 | 이전 점검에서 남은 여섯 건을 복구했다. 신규 두 건을 포함한 여덟 건이 모두 성공으로 끝났고 테스트 서버 예약은 0건이었다. 생성 응답이 늦은 경합은 PostgreSQL에서 재현해 실 ID 정리와 최종 상태를 검사했다. |
| [#99](https://github.com/mskwon1/game-schedule-arrange/issues/99) | Discord 명령 옵션 동기화 | Windows에서 명령 등록 도구를 실행한 뒤 서버의 /약속 만들기 정의와 앱 정의가 일치했다. 기간 미정·설명·자유 모집·초대 모집 옵션을 확인했다. |
| [#100](https://github.com/mskwon1/game-schedule-arrange/issues/100) | Steam 카탈로그 마지막 페이지 | Steam이 마지막 페이지에서 빈 응답을 반환한 뒤 실제 워커가 동기화를 완료하고 다음 실행을 24시간 뒤로 예약했다. 첫 페이지의 잘못된 응답은 회귀 테스트에서 계속 오류로 처리했다. |
| [#101](https://github.com/mskwon1/game-schedule-arrange/issues/101) | 게임 자동완성 첫 요청 | 수정 후 Discord에서 처음 입력한 ‘스타듀’에 Stardew Valley가 표시됐다. 개발 DB에서 빈 검색·한 글자·한국어·영어 검색이 19~234ms에 끝났다. 최초 실패의 단일 원인은 특정되지 않았다. |
| [#102](https://github.com/mskwon1/game-schedule-arrange/issues/102) | 초대 DM의 방장 이름 | 실제 수신자 DM에서 Discord가 멘션을 ‘알수없는-사용자’로 표시한 경우에도, 그 아래 별도 줄에 정확한 방장 이름이 보였다. 원래 멘션과 모집 링크도 유지했다. |
| [#103](https://github.com/mskwon1/game-schedule-arrange/issues/103) | 미가입자의 명령 안내 | 기존 테스트 계정으로 지정 채널에서 /약속 목록을 실행했다. 회원이 없는 격리 DB를 연결한 실제 앱이 가입 초대·웹 로그인 안내를 본인 전용 메시지로 응답했다. 이후 회원·수신함·모집이 각각 0건임을 확인하고 원래 개발 DB로 복귀했다. |
| [#104](https://github.com/mskwon1/game-schedule-arrange/issues/104) | 만료된 모집 카드 | 이전 점검에서 실패했던 실제 개인용 모집 카드의 버튼을 다시 눌렀다. Discord가 /약속 목록을 다시 실행하라는 본인 전용 안내를 표시했고, 모집 상태는 유지됐다. |

### 수용 기준과 화면 증거

- A1. 기존 행과 유형을 생략한 명령은 자유 모집으로 처리했다. 이전 명령의 재시도에서도 같은 모집을 반환했다. 웹과 Discord로 두 모집 방식을 생성하는 회귀가 통과했다.
- A2. 초대 전에도 회원이 [공유 링크로 초대 모집 상세와 참가 제한 안내](findings/not-invited.png)를 볼 수 있었다. 공개 목록·상세와 참가 조건은 두 계정 브라우저 시험에서 확인했다.
- A3. 초대받은 계정은 [실제 Discord 초대 DM](findings/invitation-dm.png)을 받아 [웹에서 정원을 채웠다](findings/joined.png). 별도의 확정된 모집에서는 초대 전 수락이 거절되고, 초대 후 같은 계정이 공개 HTTPS에서 [확정 시각을 확인하고 충원에 동의](findings/accept-final.png)했다. 2/2명으로 마감되고 기존 확정 시각이 유지됐다.
- A4. 초대 전 참가 요청, 다른 회원에게 전달한 링크, 다른 모집의 초대, 반복 명령에서 참가 자격과 정원을 검사했다. [실제 가입 전 명령 응답](findings/nonmember.png)은 서비스 가입과 모집 초대가 별개임을 보여준다.

### 자동 검증

PostgreSQL을 사용하는 Vitest 62개 파일 491개, 개발 브라우저 154개, 빌드된 서버 브라우저 1개가 통과했다. 타입 검사, 린트, 빌드 및 프로덕션 실행 검사도 통과했다. 예약 이벤트 생성과 취소가 겹칠 때, 실제 ID가 확인될 때까지 다음 등록을 막고 정리가 끝난 뒤 다시 진행하는 경합을 검사했다.

## 취소 직후 웹 탐색 재검증

독립 브라우저 검토에서 추가 발견한 [#106](https://github.com/mskwon1/game-schedule-arrange/issues/106)은 모집을 취소한 직후 ‘내 약속’을 눌러도 상세 화면에 머무는 현상이다. 취소 자체는 정상적으로 저장됐다. 전체 문서를 다시 불러오던 모집 명령은 성공 후 현재 라우트의 데이터를 새로 읽도록 바꿨다. 서버 재시도에 쓰는 명령 ID는 성공 확인까지 유지한다. 브라우저 회귀는 취소가 표시된 뒤에도 같은 문서에서 ‘내 약속’으로 바로 이동하여 종료 목록을 확인한다.

공개 HTTPS에서 방장 계정으로 별도 자유 모집을 취소한 뒤 ‘내 약속’을 눌렀다. [종료 목록 화면](findings/cancelled.png)에 해당 모집의 제목과 전체 취소 상태가 표시됐고 개발 DB에서도 취소가 저장됐다.

[실제 Discord 게임 자동완성 화면](findings/autocomplete.png)에서 입력값과 반환된 Steam 앱 번호를 함께 확인할 수 있다.

## 2026-11-30 독립 구현 검증

**판정 PASS.** 방장이 초대한 계정, 초대받지 않은 계정, 기존 자유 모집을 기준으로 웹 조회와 두 참가 명령을 대조했다. 검증 담당은 로컬 테스트 PostgreSQL과 Chrome을 사용했다.

| 확인 범위 | 독립 실행 결과 |
| --- | --- |
| 데이터와 참가 자격 | Node 22.18.0에서 서버·통합 테스트 62개 파일, 491/491 통과. 유형을 생략한 생성 재시도, 비초대 회원의 열람, 일반 참가·확정 시간 수락의 권한 검사, Discord 회원·현재 메시지 확인 후 안내를 검토했다. |
| 예약 게시·취소 경합 | PostgreSQL 경합 테스트 4/4 통과. 생성 POST 중 취소 → 늦은 원격 ID 수신 → 그 ID의 취소 한 번 → 다음 폴링에서 빈 대상 작업과 바인딩이 종료되는 것을 확인했다. 원격 생성 결과를 모르는 동안에는 다음 게시가 보류된다. |
| 모집·초대·재모집 브라우저 | Chrome에서 원본 23개를 재시도 없이 실행해 23/23 통과. 취소 후 ‘내 약속’으로 이동하는 같은 시나리오를 따로 3회 실행해 3/3 통과. |
| 타입·빌드 | 타입 검사, 린트(오류·경고 0), 배포 빌드, verify:production과 빌드된 서버의 인증 세션·내비게이션·쓰기 canary 1/1 통과. |
| 실제 Discord 증거 대조 | 구현 담당이 저장한 [초대 DM](findings/invitation-dm.png)에는 Discord 멘션이 해석되지 않은 경우에도 방장 이름이 별도 줄에 보인다. [참가 완료](findings/joined.png)에는 초대 모집, 2/2명, 모집 마감이 표시됐다. |

독립 검증 중 기존 경합 테스트를 확장했을 때 원격 취소 후에도 `cleanup:unknown`이 영구 차단되는 현상을 재현했다. 보완의 첫 실행에서는 INSERT의 revision 타입 추론이 PostgreSQL 오류를 일으켰다. 두 문제를 수정한 소스에서 경합 테스트와 서버 전체를 다시 실행한 결과가 위 표에 반영되어 있다.

[#106](https://github.com/mskwon1/game-schedule-arrange/issues/106)은 앞선 브라우저 묶음 두 번에서 전체 취소 저장 뒤 ‘내 약속’ 이동이 시간 초과된 사례다. 모집 명령 성공 후 같은 문서에서 데이터를 새로 읽게 변경한 뒤, 문서의 timeOrigin 보존과 ‘종료된 약속’ 도달을 기존 테스트에서 확인했다.

재실행할 때는 Node 22.18.0과 로컬 테스트 DB를 사용해 `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm verify:production`을 실행한다. 웹 회귀 파일은 `tests/e2e/recruitment.spec.ts`, `recruitment-invites.spec.ts`, `recruitment-reopen.spec.ts`이며, 배포 canary는 `production-canary.spec.ts`다.
