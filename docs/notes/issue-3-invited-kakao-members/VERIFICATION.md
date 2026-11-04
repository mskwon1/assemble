# 검증 기록 — T03 / #3

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T03의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

### 1라운드 — FAIL

- 독립 `t03_verifier`가 전용 PostgreSQL 9/9 통과와 diff 검사를 확인했지만 T03a는 **FAIL**이다. 초대 활성화의 기반은 있으나 실제 관리자 발급·회수 UI, 보호 server function/화면, POST 로그인 UI, 실패·취소·프로필 표시가 빠졌다.
- 로그인 시작에 항상 초대를 요구해 기존 활성 회원도 새 초대 없이 재로그인하지 못했다. OAuth 시작과 callback의 가입 권한을 분리하도록 TDD를 명확히 했다.
- 활성화 명령이 저장된 Kakao account와 user/subject의 대응을 독립적으로 확인하지 않았다. pending 복구·회수/만료·inactive·동시 callback·실제 보호 transport·endpoint 우회 및 실패 시 session 미발급 시험도 부족했다.
- 기존 테스트 통과를 기능 완료로 취급하지 않는다. 누락 구현과 회귀를 보완하고 새 독립 verifier가 2라운드를 수행한다. 실제 Kakao 검증 T03b는 별도로 남긴다.

### 재로그인 계약 보완 검토

- 구현 실패에서 드러난 OAuth 시작/가입 권한 구분을 문서로 보완했다. 별도 문서 verifier `t03_login_contract_verifier`의 첫 판정은 FAIL이었다. 낡은 cookie를 발견했을 때의 처리와 서명된 session 조회 API가 덜 구체적이었다.
- 무효·만료·회수·완료 intent cookie는 지우거나 무시하고 server context 없이 OAuth를 시작한다고 명시했다. 유효 미완료 intent만 context로 전달하며 DB 장애는 숨기지 않는다. 회원 조회는 Better Auth `api.getSession`의 인증 user ID를 사용한다. 수정본을 새 문서 verifier가 확인한다.
- 새 문서 verifier `t03_login_contract_verifier_2`의 2라운드는 **PASS**다. 초대 전용 신규 가입과 기존 active 회원의 재로그인, 설치 API의 signed session 조회 계약을 확인했다. 구현에서는 회수된 세션의 즉시 접근 거부도 시험한다.

### 보완 중 확인한 서버/브라우저 경계

- 실제 브라우저 검증에서 서버 함수의 top-level DB import가 `Buffer is not defined`를 일으켰다. handler 내부 dynamic import로 실행 오류를 없앤 뒤, `createServerOnlyFn`으로 구현 모듈을 서버 경계에 묶어 client graph 경고도 제거했다. 초대 server route에도 같은 경계를 적용했다.
- 독립 researcher `start_server_boundary_evidence`는 설치된 React Start 1.169.4 export와 [환경 함수 문서](https://tanstack.com/start/latest/docs/framework/react/guide/environment-functions), [서버 함수 구성](https://tanstack.com/start/latest/docs/framework/react/guide/server-functions#file-organization), [import 보호](https://tanstack.com/start/latest/docs/framework/react/guide/import-protection)를 대조했다. 새 build의 pg/Node 외부화 경고는 0개이고 구현 loader는 서버 출력에만 남는다.
- 브라우저 polyfill이나 경고 숨김으로 해결하지 않았다. 최종 독립 검증은 이 변경 이후의 빌드·client output 검사·실제 화면 이동을 포함한다.

### 코드 리뷰와 초기 설정 환경 보완

- 독립 `t03_code_review`의 첫 판정은 REQUEST CHANGES(High 1, Medium 2, Low 1)였다. 설정 없는 기본 환경에서 보호 화면 500, 초대 route의 DB 장애 오분류, HTTPS intent cookie의 Secure 누락, 서명을 검증하지 않는 미사용 session helper를 지적했다.
- 인증 secret 부재만 anonymous viewer로 처리하고 다른 검증/DB 오류는 전파한다. 초대의 정상 거부만 invalid 안내로 보내고 예상하지 못한 실패는 숨기지 않는다. HTTPS cookie는 Secure를 붙이고 로컬 HTTP는 유지한다. raw-session helper를 제거하고 signed session API 검증으로 시험을 옮겼다.
- 같은 reviewer의 수정 후 판정은 **APPROVE**, 남은 지적 0개다. 수정 회귀·변경 lint·diff 검사를 확인했다.
- frontend executor는 auth/provider/DB 환경을 명시적으로 비운 새 production process에서 `/` → `/login` redirect와 실제 설정 미완료 안내를 확인했다. 두 번의 프로덕션 시작, CSS·status·서버 시간·직접 경로 검증도 통과했다. 최종 독립 구현 판정은 다음 2라운드에 기록한다.

### 실제 요청 경계와 취소 회귀

- 전용 executor의 실제 handler/PG OAuth 회귀 9개가 통과했고 전체 PG suite는 21개다. 테스트용 DB trigger로 account 저장 직후 초대를 회수해 pending 계정·session 미발급을 재현하고 새 intent로 복구했다. 외부 Kakao token/profile HTTP만 대역 처리했다.
- 브라우저에서 실제 관리자 명령 요청을 캡처해 anonymous/member/pending/inactive/revoked-session으로 재전송하고, 실제 거부 결과와 초대 추가 0건을 확인했다. TanStack RPC의 HTTP 200 오류 envelope는 성공으로 간주하지 않고 직렬화된 거부와 DB 결과를 검사한다.
- 외부 Kakao 취소 응답을 실제 callback으로 연결했을 때 중복 error query가 SSR/client 표시 차이를 만들었다. 로그인은 router의 검증된 search 상태를 사용하도록 보완했다. 앱 API 오류 응답을 대역 처리하지 않고 실제 취소 흐름과 hydration 오류 부재를 검사한다.
- 이 보완 이후 executor의 새 `CI=true pnpm test:e2e`는 14/14, typecheck/lint/build는 통과했다. 독립 최종 판정은 아래에 별도로 기록한다.

### 2라운드 — T03a PASS

- 새 독립 verifier `t03_verifier_2`가 T03a 로컬 수용기준 전체를 **PASS**로 판정했다. 실제 카카오 앱 검증 T03b는 미완료다. 마지막 SSR query/직접 RPC 시험 변경도 독립 code-reviewer가 APPROVE했다.
- 직접 실행한 게이트: typecheck, lint(경고·오류 0), 실제 PG 4개 파일 21/21, production build, 설정 없는 production 두 번 실행, 새 서버의 CI 방식 Chromium 14/14, 디자인 생성 검사, diff 검사 모두 통과했다.
- 브라우저 출력에 pg/node:crypto/CommonJS pg import가 없고, 관리자 직접 호출 거부·무삽입, signed live-session과 inactive/pending 차단, callback 실패 후 복구·동시 소비와 UI 동작을 확인했다.
- 비차단 경고로 migration 검사 helper의 한 client 내 병렬 조회를 발견했다. 세 읽기를 순차 실행하도록 한 파일만 정리하고 해당 시험을 독립 재확인한다. 앱 동작/수용기준은 바꾸지 않는다.
- 같은 독립 verifier가 후속 변경의 동일한 세 조회·기존 검증 유지와 전용 PG migration 시험 1/1을 직접 확인해 PASS했다. 해당 deprecation 경고는 사라졌고 변경 파일 lint/diff도 통과했다.
- 코드 PR은 Refs #3로 연결하고 전체 이슈를 닫지 않는다. 실제 개인 앱의 동의·callback·브라우저 세션 확인은 설정 준비 후 수행한다.

## 제공자 설정 전 실행 범위 검토

- 2026-11-04, 독립 verifier `provider_split_notes_verifier`, 1라운드 **PASS**.
- 기존 전체 계획 TDD §3에 따라 a(로컬 구현/자동 검증)와 b(실제 제공자 확인)를 나눴다. PRD 원래 AC는 수정하지 않았다. a PR은 Refs로 연결하고 b까지 완료하기 전에는 이슈를 닫지 않는다.
- 외부 HTTP만 대역 처리하며 제품의 인증·수신 필수 조건은 유지한다. 설정이 없을 때 가짜 성공을 허용하지 않는다.
- T03의 Better Auth 1.7.16 소스에서 Kakao subject, no-email explicit Discord link, 자동 연결 거부와 기존 Discord 로그인 거부 hook, server OAuth context를 실제 확인했다.
- 원래 실제 Kakao/Discord/Steam 검증은 여전히 미실행이다.

## 가입·초기 관리자 흐름 구체화 검토

- 초기 관리자 순환 의존은 운영자 CLI의 일반 초대 → Kakao 가입 → 정확한 subject 승격으로 해결한다. 읽기 전용 architect는 이 방식과 후크 경계를 CLEAR로 판단했다.
- 구체화 문서의 독립 검토 1라운드는 **FAIL**이었다. 기존 pending 계정은 account create hook이 다시 실행되지 않아 재로그인 복구의 실행 위치가 빠져 있었다.
- TDD §7에서 기존 계정의 `validateUserInfo` sign-in hook이 같은 활성화 명령을 await하도록 명시했다. 유효 intent 없음·활성화 실패는 session 생성 전 거부한다. 기존 auth user ID와 fresh Kakao subject를 검증하며, inactive member는 자동 복구하지 않는다.
- pending 복구 성공·실패 시 session 미발급·intent 없는 로그인 거부를 각각 시험하도록 보완했다. 수정본은 새 verifier의 2라운드에서 확인한다.
- 구체화 문서 2라운드: 새 verifier `t03_refined_notes_verifier_2` **PASS**. 실제 배포 소스의 기존 계정 validation → session 순서와 기존 auth user ID 전달을 대조했다. T03b 실제 연동 조건은 미완료로 보존한다.

## PR 병합과 남은 실제 연동

- [PR #19](https://github.com/mskwon1/game-schedule-arrange/pull/19)는 squash commit `2125710124292352a29ae8d95653d648d2bdc3db`로 main에 병합했다.
- 정확한 PR head `cfda7889d859f8f5282f19be9f6e770f3538ab95`의 [CI](https://github.com/mskwon1/game-schedule-arrange/actions/runs/41797066735)가 성공했다. 타입·린트·PostgreSQL 시험·빌드·프로덕션 시작·브라우저 검사를 포함한다.
- T03a만 완료다. 개인 카카오 앱 설정이 없어 T03b의 실제 동의·callback 확인은 하지 않았으며 이슈 #3은 열어 두었다.

## Discord 중심 계획 전환

현재 PRD/TDD/TASKS는 #20에서 변경됐다. 위의 과거 PASS는 당시 Kakao/별도 연결 계약에 한정된다. 새 목표의 구현·실제 연동 검증은 미실행이다. 변경 전 원문은 history/에 보존한다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## Discord 구현 재개 기준

- 사용자 재개 요청 후 최신 main `f26e6e8a3e3209e68d26db01ef285dcb33e1940a`에서 `feature/issue-3-discord-members`와 `/private/tmp/game-schedule-implementation` 작업 공간을 만들었다. 원 T04 미커밋 소스는 보존한다.
- Node 22.18.0 / pnpm 10.17.1, 고정 lockfile 설치 완료. 개발 DB의 공개 테이블 이름을 읽어 `runtime_schema_version`만 존재함을 확인했다. 개발 DB에는 아직 identity/member 테이블이 없다.
- 기존 회원이 있는 전환은 DDL 전에 막고, 빈 member 테이블만 열/인덱스 이름을 변경하는 구현 세부를 TDD에 명시했다. 실제 통합 검증/독립 구현 판정은 아래에 별도로 기록한다.
- 사용자가 Discord OAuth/봇 자격증명을 로컬 환경 파일에 준비했다. 값은 기록하지 않으며 실제 제공자 성공을 아직 주장하지 않는다. 자동 테스트는 별도 테스트 DB와 대역 자격증명을 쓴다.

## T03a Discord 로컬 구현의 독립 판정

- `t03_discord_verifier_r1`: **PASS (1라운드)**. 작성자가 아닌 검증자가 현재 AC1–AC4의 로컬 범위를 직접 대조했다. 실제 T03b는 미검증으로 남긴다.
- 직접 실행: typecheck/lint, 테스트 5개 파일 **24/24**, 프로덕션 build/smoke, 브라우저 **14/14**, diff check 통과. 테스트 DB는 loopback 55433/game_schedule_test이며 실제 자격증명은 사용하지 않았다.
- 실제 Better Auth handler를 대역 설정으로 호출해 authorize scope가 `identify`뿐임과 외부 callback URL의 HTTP 403 거절을 확인했다. 브라우저는 실제 로그인 POST·취소 callback·SSR/클라이언트 이동·프로필 이미지 실패·비회원 RPC 차단을 검사했다. 공개 빌드에 pg/Node/인증 서버 참조가 없다.
- 별도 CLI process로 테스트 회원의 Discord subject를 지정해 promote를 실행했고 DB의 admin 변경을 확인했다.
- 검증자가 실제 Drizzle migration runner로 기존 Kakao 회원이 있는 스키마를 전환하려 시도해 guard 실패와 기존 열/계정/회원/저널 보존을 확인했다. 빈 DB migration/rerun도 통과했다. 구현자의 직접 SQL 시험보다 넓은 실행 경계를 추가 확인했다.
- `t03_discord_code_review`: **APPROVE**, 검토 41개 파일·지적 0. OAuth state/초대/계정/세션 경계, provider/link/email 차단, 관리 권한, migration 원자성과 returnTo를 검토했다. Drizzle 0.45.4의 migration/저널 transaction 구현도 대조했다.
- 기존 TanStack notFoundComponent 안내 경고는 이번 전환의 실패가 아니며 로그인 브라우저 console/page error는 없었다.

## 실제 제공자 검증 준비

사용자가 로컬 Discord 자격증명과 localhost callback 등록을 준비했다. 봇 서버 설치를 안내했고 실제 로그인은 이어서 확인한다. 이 준비 상태만으로 T03b를 체크하거나 이슈를 닫지 않는다.

## Discord PR 병합과 실제 가입 확인

- PR #27의 정확한 head `2bea93b584f47eff58b01711a131067a5cdc2776`에서 [CI 41851752190](https://github.com/mskwon1/game-schedule-arrange/actions/runs/41851752190)가 성공했고 squash `69742988188927bc79286866169e02bcd08752a3`로 main에 병합했다.
- 실제 개인 앱으로 Safari 초대 로그인 후 모집 화면이 보인다고 사용자가 확인했다. 로컬 개발 DB에서 active member, Discord account, session, 소비된 invitation 각각 1건을 확인했다. account scope는 `identify`이고 이메일은 Discord ID 기반 placeholder이며 미인증 상태다. member subject/name/avatar가 실제 account/profile과 일치하는지만 불리언으로 확인해 개인정보는 기록하지 않았다.
- 사용자가 `내 약속 → 캘린더` 이동 후 새로고침에도 정상 진입한다고 확인했다. 실제 SSR과 클라이언트 이동에서 로그인 유지 근거다.
- 유일한 초기 초대를 소비한 본인 계정을 account/member 대응으로 특정하고 CLI `promote`에 정확한 Discord subject를 전달했다. 활성 admin 1건을 확인했으며 첫 방문자 자동 승격 로직은 추가하지 않았다.
- 실제 동의 화면의 권한 표시, 동일 계정 재로그인, 실제 취소 복귀의 사용자 확인은 아직 남아 있다. 이 기록만으로 T03b 전체를 완료 처리하지 않는다.
