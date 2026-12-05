# 검증 기록

계획 변경 #20의 독립 문서 검토 대상이다. 아직 현재 변경본의 판정은 없으며 앱 구현·실제 제공자 검증은 수행하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 2026-11-13 D03a 상세 구현 계획

D02a main422dd9f를 기준으로 상세 구현 계약·시험 매트릭스·Proposed ADR-0002를 작성했다. Architect의 읽기 전용 조언을 참고했지만 별도 계획 승인으로 사용하지 않는다. 공통 reject에도 기한을 강제하자는 조언은 T09 Accepted ADR와 requirements112의 명시적 재조율 정책에 반하므로 채택하지 않았다. 대신 만료 DM의 status 경로와 웹 재조율 링크를 명시했다. 불필요한 알림 모듈 대규모 이동도 제외했다.

Fresh plan verifier R1 판정 전에는 앱 구현을 시작하지 않는다. 실제 DM/HTTPS 시험은 D03b다.

## 2026-11-13 상세 계획 R1 PASS와 구현 착수

새 verifier가 [상세 계약 검증](findings/contract-verification-r1.md)을 PASS로 판정했다. 전달 완료 시 consent·confirmation·generation을 함께 확인하고, 저장된 component_mode를 입구/worker에서 유지하며, preference→outbox→binding 잠금 순서를 구현 체크포인트로 남겼다. ADR-0002 상태만 Accepted로 전환했다. 알림 전달·응답 처리·통합 시험을 독립 파일 소유권으로 배정하고 실제 제공자 호출 없이 D03a를 진행한다.

구현 잠금 점검: 현재 setDiscordConsent는 member→preference를 잠근다. Completion이 member도 잠글 때에는 member→preference→outbox→binding 순서를 사용하고 preference 뒤 member 잠금으로 역전하지 않는다. 이는 기존 계약의 preference→outbox→binding 상대 순서를 보존하는 구현 체크포인트다.

## 2026-11-13 D03a 작성자 구현·회귀 검증

- 알림 outbox가 두 pending 버튼을 소유하고, 전송 성공 후 현재 수신 동의·확인·generation과 lease를 다시 검사해 활성화와 delivered를 원자적으로 저장한다. 실패 재시도는 custom ID와 nonce를 유지한다.
- 서명 ingress와 worker에서 D03에만 action/status 모드를 적용한다. status는 action으로 승격되지 않으며, 조회 응답은 업무 명령·새 버튼·retirement를 만들지 않는다. 기존 D02 기본 거절 정책은 유지한다.
- fresh 응답은 SAVEPOINT와 기존 answerProposal을 사용한다. 전원 동의·거절·웹 경합·옛 제안·탈퇴·수신 세대 변경을 실제 PG와 서명 요청으로 검증했다. 기한 이후 웹 reject 정책은 유지한다.
- source retirement는 기존 interaction completion의 owner별 CTE로 확장했다. 사용되지 않는 별도 retirement helper는 제거했다. 원문 DM 버튼 제거는 commit 뒤 시간 제한을 가진 보조 호출이며 실패가 업무를 되돌리지 않는다.
- 마이그레이션0015는 outbox owner와 unique/check 및 component_mode를 추가한다. Drizzle schema에도 같은 제약을 기록했다. 이전 applied migration은 수정하지 않았다.

시험 파일: `tests/discord-proposal-actions.integration.test.ts`(12개), `tests/discord-proposal-notifications.integration.test.ts`(9개), `tests/discord-interactions.integration.test.ts`(18개; 기존 포함), `tests/discord-delivery.test.ts`, `tests/migrate.integration.test.ts`.

작성자 검증: 전체 server 43 files/351 tests PASS(`/private/tmp/d03-author-backend.log`), typecheck·lint·build·production smoke·design sync·diff check PASS. PostgreSQL client의 기존 concurrent query deprecation 경고는 시험 실패가 아니며 이 작업에서 pg 업그레이드는 하지 않았다. 브라우저 전체 검증과 독립 구현 검토는 진행 중이다.

중간 테스트에서 source outbox sibling retirement 누락을 발견해 수정했고, notification의 in-flight 오류를 한 fixture에 연달아 시험해 후속 분기가 실행되지 않던 시험을 독립 fixture·명시적 send barrier로 고쳤다. 최종 테스트는 이를 반영한다. HTTP 성공 뒤 DB 완료0row에서 rollback하고 같은 ID/nonce로 재전달하는 복구도 검증했다. 중간 실행 횟수를 최종 회귀 결과로 합산하지 않는다.

작성자 브라우저 전체 118/118 PASS, retries=0, unexpected/flaky/skipped=0(`/private/tmp/d03-author-browser.json`, `.log`). 기존 로그인·로그아웃, 캘린더 drag, 모바일360/390/430와1280 전체 흐름을 포함한다. 로컬 빌드와 production smoke도 PASS다. 실제 Discord DM UI/HTTPS는 D03b로 남긴다. 독립 구현 R1을 요청한다.

## 2026-11-13 독립 구현 R1 PASS

[독립 보고서](findings/implementation-verification-r1.md)가 구현 `fd66347`을 PASS로 판정했다. 새 migration2/2·server43files/351·browser118/118(retry0/flaky0), typecheck/lint/build/production/design 모두 별도로 재실행했다. 원문 호출이나 credential을 사용하지 않았다. 브라우저의 비차단 ResizeObserver 진단은 알려진 한계로 남긴다. 실제 D03b를 완료하거나 이슈를 닫은 것으로 해석하지 않는다.

재시작 후 원래 작업 경로의 읽기 접근은 복구됐지만, 그곳의 기존 미커밋 변경은 보존했다. 이번 구현·검증·커밋은 `/private/tmp/game-schedule-proposal-actions-20261113`에서 수행했으며 개인 origin을 기준으로 PR에 반영한다.

## PR #50 첫 CI 실패와 시험 경계 보완

CI43369253999는 server350/351 통과 후 기존 `discord-interactions-http.test.ts`의 기본5초 timeout으로 실패했다. 이 시험은 Vite 서버 시작·첫 라우트 컴파일·두 HTTP 요청을 한 test에 묶고 있었다. 서버 준비를 beforeEach로 분리하고 각 요청에는5초 AbortSignal, 두 요청 test에는 합계10초 상한을 두었다. 실제 수신부의2.5초 응답 기한·서명/PING/401 assertions와 애플리케이션 코드는 변경하지 않았다. 이는 cold dev-server smoke의 실행 예산이며 Discord3초 응답 성능 검증을 대체하지 않는다.

보완 뒤 해당 HTTP1/1과 전체 server351/351, typecheck/lint PASS. 제품 소스는 독립 R1 검증 이후 동일하므로 browser118 및 build/production 근거를 재사용한다. 별도 verifier가 시험 변경만 추가 검토한다. 사용자는 실제 HTTPS 주소가 아직 없다고 답했고 [설정 안내](../../development-https.md)를 추가했다. 아직 터널을 공개하거나 실제 앱 설정을 변경하지 않았다.

[추가 독립 검토 R2](findings/ci-delta-verification-r2.md) PASS: HTTP1/1, typecheck/lint/diff check를 새 verifier가 재실행했다. 실제3초 SLA를 입증하는 시험으로 해석하지 않으며 제품 소스는 R1과 동일하다.

## CI 재실행의 준비 단계 진단

CI43370149007 역시350/351을 통과했지만, 이번에는 `waitForServer` 내부5초 준비 제한이 5.4초 무렵 먼저 실패했음을 확인했다. 첫 보완의 바깥 hook/test 분리만으로 내부 기한은 바뀌지 않았으므로 충분하지 않았다. child가 종료됐다는 오류는 없었고 stderr/stdout을 버리고 있어 느린 초기 컴파일과 서버 오류를 구별할 근거도 부족했다. 로컬 성공만으로 CI 해결을 주장하지 않는다.

추가 보완은 dev-server 준비에만30초의 유한 상한을 주고, 준비 시간과 제한된 child 로그·마지막 응답 상태를 남기는 시험 변경이다. 이30초는 제품 응답 SLA가 아닌 개발 서버 시작 진단 예산이다. 개별 HTTP5초/test10초 및 실제 수신부2.5초 기한은 유지한다. CI 성공 여부는 새 실행으로 판정한다.

추가 준비 단계 보완을 독립 verifier가 다시 검토했다. fresh-server HTTP 시험3회 모두PASS, typecheck/lint/diff PASS이며 기존 보고서에 추가 근거를 보존했다. 제품 코드는 계속 동일하고 새 CI 통과 전에는 해결 완료로 표시하지 않는다.

## 2026-11-14 실제 Discord 연결 및 첫 명령 응답

- PR #50은 main `03ac49a`에 병합됐다. CI server 351/351, browser 118/118 통과.
- 사용자의 명시적 승인 후 실제 개발 DB(55432)를 권한 600의 로컬 파일로 백업하고 아카이브 목록 읽기를 검증했다. 데이터 초기화 없이 migration 7개에서 16개로 갱신했다. 백업·환경변수는 저장소에 포함하지 않는다.
- Public Key와 Application ID가 봇 앱과 일치함을 실제 API로 확인했다. 수정된 채널은 지정 서버 소속 텍스트 채널(type 0), 조회 HTTP 200이다. Interactions Endpoint URL도 현재 HTTPS 주소와 일치한다.
- 최신 웹과 worker를 실행했다. 시작 전 알림·interaction·Discord event 대기 작업은 없었다. 공개 HTTPS 로그인 화면 HTTP 200 확인.
- 시험 서버에 이 앱의 `/약속` 명령을 등록했다. 사용자가 `/약속 목록`의 빈 목록 표시를 확인했다. DB 기록은 2026-11-14 04:43:26 UTC 접수, 04:43:27 UTC 전달, state=completed, delivery_state=delivered, attempt_count=1, delivery_failure_code=null이다.
- Steam 캐시 200,591개 항목과 Stardew Valley 존재 확인. 실제 Discord 자동완성·모집 생성·버튼·제안 DM은 아직 미검증이다. D01b/D02b/D03b 전체 완료로 판정하지 않는다.
- 다음 단계는 실제 게임 자동완성과 모집 생성, 이후 두 시험 회원의 제안 동의/거절이다.

### 2026-11-14 D02 실제 자동완성·모집 생성

- 사용자가 실제 Discord에서 게임 검색 결과가 표시됨을 확인했다.
- 첫 생성 요청은 month를 선택했지만 연도·월 옵션이 없어 일반 업무 오류로 응답했다. 입력에 연도·월을 추가한 후 사용자가 생성 성공 메시지와 웹 링크를 확인했다. 조건부 필수 옵션 누락에 대한 구체적 오류 안내는 개선 항목으로 남긴다.
- DB에서 Stardew Valley, 월 모집, 최소 2명/최대 4명, 30분, 방장 포함 1명, open/uncoordinated 상태를 확인했다. 생성 명령은 completed/delivered, attempt_count=1, 오류 코드 없음이다.
- 생성된 웹 경로는 비로그인 요청을 로그인 화면으로 돌려보낸다(HTTP 307, returnTo 보존). 로그인 후 상세 화면은 아직 사용자 확인 전이다. 참가·마감 버튼 및 실제 제안 DM 검증은 남아 있다.

### 2026-11-14 실제 마감·시간 입력·방장 단독 확정

- 사용자가 HTTPS Discord 로그인, 모집 마감, 시간 입력 요청 DM 수신, 가능 시간 제출과 시간 제안을 완료했다고 보고했다.
- DB에서 guild_component 명령 completed/delivered 및 attempt_count=1, availability-request.v1 delivered, 제출된 availability response 1개를 확인했다.
- 현재 참가자는 방장 1명이다. 방장 제안은 본인 동의로 저장되므로 제안은 즉시 final, 모집은 closed/final이 됐다. 한국 시간 2026-11-14 14:30–15:00의 30분 일정이며 응답 수 1개다. event-confirmed.v1 알림도 delivered로 확인했다.
- 이는 단독 모집의 실제 확정 및 알림 성공 근거다. 다른 수신자의 proposal-request.v1 동의/거절 버튼, 다자 전원 동의, 재클릭 경계는 아직 검증하지 않았다. 추가 시험 계정 준비 여부를 사용자에게 요청했다.

### 2026-11-14 두 참가자의 실제 DM 동의와 최종 확정

- 사용자의 명시 요청으로 조율 중 시험 모집 한 건의 플레이 시간을 600분에서 60분으로 정정했다. 이벤트 행 잠금과 availability/current_proposal 없음 조건을 확인했고 두 참가자의 제출 범위를 유지했다. 서비스 조회에서 2/2 제출, 한국 시간 11월 17일 16–18시 공통 후보, canPropose=true를 확인했다.
- 이후 사용자가 동의 완료를 보고했다. DB에서 phase=final, 제안 status=final, 동의 2개, 한국 시간 11월 17일 16–17시 60분 일정을 확인했다.
- 실제 DM proposal.agree.v1은 completed/delivered, attempt_count=1이다. proposal-request.v1 한 건과 event-confirmed.v1 두 건 모두 delivered다. 하루 전·1시간 전 reminder 네 건은 scheduled이며 실제 발송 완료로 판정하지 않는다.
- 실제 D03 동의 성공 근거를 확보했다. 거절·재조율 및 오래된/다른 수신자/만료 버튼의 실제 제공자 검증은 아직 남아 있으므로 D03b 전체 완료로 표시하지 않는다.

## 2026-12-05 실제 DM의 응답 기한과 수신자

- 승인된 두 시험 계정으로 비공개 모집을 준비했다. 지정 채널의 참가 취소가 웹에 반영된 뒤 재참가·시간 입력·제안을 거쳐 받은 DM에 한국 시간의 시작과 종료, 기한, 동의·거절 버튼, 웹 링크가 표시됐다.
- 방장이 전달 후 응답 기한을 앞당겼다. 마감 후 실제 동의 버튼을 눌렀을 때 제안은 대기 중이었고 해당 참가자의 응답은 비어 있었다. Discord에는 일반 오류와 웹 링크가 표시됐다.
- 다른 시험 계정으로 수신자 전용 메시지 링크를 열면 Discord 친구 화면으로 돌아갔다. 제안 카드와 응답 버튼은 노출되지 않았다.
- 독립 설계 검토와 구현 검토를 통과했다. 추가한 두 회귀 시험은 카드의 최초 기한은 남겨 두고 제안의 현재 기한만 앞당겨, 동의·거절 모두 기한 안내와 웹 링크를 돌려주고 응답과 시간 입력 회차를 보존하는지 검사한다. 웹의 명시적 재조율은 기존 시험에서 별도로 검증한다.

## 변경된 기한과 이전 카드의 운영 재시험

12월 5일 [PR #181](https://github.com/mskwon1/assemble/pull/181) 병합본을 배포했다. 서버 시험 577개, 로컬 브라우저의 알림·예약 이벤트·일정 회귀 9개와 [전체 CI](https://github.com/mskwon1/assemble/actions/runs/47511122428)를 통과했다. 운영 Lambda 세 개의 코드 해시, HTTPS 배포 목록과 주요 정적 파일 네 개가 배포 패키지와 일치했다.

- 배포 전에 전달한 카드에서 앞당긴 응답 기한이 지난 후 처음 ‘거절’을 눌렀다. 기한 초과 안내와 제안 링크가 표시됐다. 웹을 새로고침해 해당 참가자가 미응답이고 원래 회차가 유지되는 것을 확인했다.
- 같은 회원이 웹에서 ‘거절하고 재조율’을 누르고 확인하자 가능한 시간 선택 화면이 열렸다. 운영 DB에서 이전 제안의 거절 응답과 새 입력 회차를 확인했다.
- 재제안 후 이전 DM에서 ‘동의’를 누르자 이전 제안에는 응답할 수 없다는 안내와 웹 링크가 표시됐다. 새 제안은 방장만 동의한 대기 상태였다.
- 두 번째 제안에서도 기한을 앞당기고 실제 DM의 동의를 처음 눌렀다. 기한 안내가 돌아왔고 운영 DB에는 방장의 동의만 남았다. 같은 제안의 기한을 연장하고 아직 사용하지 않은 거절 버튼을 누르자 성공 안내가 표시됐다. 제안에 거절 한 건이 저장되어 시간 입력이 세 번째 회차로 넘어갔고, 운영 모집 상세에 ‘시간 입력 중’과 ‘가능한 시간 입력’이 나타났다.
- 검증용 모집을 취소했다. DB에서 취소·마감 상태와 관련 알림 전달 7건, 취소 3건, 대기 0건을 확인했다. 앞서 확인한 실제 DM 동의와 전원 확정 기록까지 합쳐 D03b를 완료했다.
