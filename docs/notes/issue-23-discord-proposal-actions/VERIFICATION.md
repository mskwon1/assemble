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
