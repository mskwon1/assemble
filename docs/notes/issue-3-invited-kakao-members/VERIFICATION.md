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

## 실제 취소·로그아웃 재현 보고 — 2026-11-05

- 사용자가 취소·재로그인 중 Better Auth 기본 오류 화면의 `state_mismatch`와 로그아웃 의심 동작을 보고했다. 기존 성공 근거로 덮지 않고 #3의 후속 수정으로 추적한다.
- 독립 debugger가 설치된 Better Auth 1.7.16의 state 저장·삭제·오류 복귀와 sign-out 구현을 확인했다. state가 없거나 만료됐을 때의 거부는 보안 동작이며, 이미 처리한 callback 재방문도 같은 오류를 만든다. 안전한 미발급 state의 실제 로컬 callback은 기본 `/api/auth/error`로 302 복귀했다. 이 probe는 사용자 state/cookie를 쓰지 않았다.
- `onAPIError.errorURL`의 고정된 앱 로그인 복귀는 설치 타입과 구현이 지원한다. 개별 흐름의 검증된 returnTo는 유지하고 읽을 수 없는 state에서는 복구하지 않는다.
- 현재 코드상 sign-out은 matching session 삭제·cookie 만료를 수행한다. 아직 사용자 증상만으로 서버 로그아웃 결함을 확정하지 않으며 실제 버튼·보호 경로 재접근 회귀와 사용자 동작 구분을 추가한다. Safari DOM 직접 읽기는 AppleEvent timeout으로 실패했고 증거로 사용하지 않았다.

### 첫 복귀 보완의 검증과 추가 사용자 설명

- executor는 미발급/재사용 state의 고정 앱 복귀와 로그아웃 API의 session 삭제를 구현·시험했다. 화면 코드 준비 전에 클릭한 로그아웃이 무시되는 경우를 재현해 준비 전 버튼을 비활성화했다. 준비 이후 서버 로그아웃 결함은 재현되지 않았다.
- 독립 `t03_session_recovery_review`는 **APPROVE**다. `t03_session_recovery_verifier`는 전용 test DB에서 다른 브랜치의 Steam schema를 지운 후 전체 PG **37/37**, 브라우저 **18/18**, 타입·린트·디자인·build/production smoke·diff 검사와 공개 bundle 검사로 해당 보완을 **PASS**로 판정했다. 이전 전체 시험 실패는 별도 브랜치의 0004 테이블이 남은 테스트 환경 차이였으며 migration 기대값을 바꾸어 숨기지 않았다.
- 이후 사용자가 `로그아웃 → 로그인 화면 → 취소 → 돌아와도 로그인 상태`라고 구체화했다. 앞선 검증은 로그아웃 직후 보호 경로 차단까지만 확인했으므로 이 설명을 해결 완료로 취급하지 않는다. 실제 취소 복귀와 브라우저 뒤로 가기/캐시의 표시 상태를 서버 세션 상태와 나누어 추가 재현한다. 아직 커밋하지 않았다.

### 취소·뒤로 가기 추가 검증과 실제 미리보기 반영

- executor가 signed fixture의 `로그아웃 → 새 Discord 시작 → 제공자 취소 → 앱 로그인 복귀 → 뒤로 가기 → 새로고침 → 보호 경로 재접근`을 추가했다. Chromium·WebKit에서 세션 복구는 재현되지 않았다. WebKit 브라우저 binary만 설치했으며 앱 패키지 의존성은 바꾸지 않았다.
- 독립 verifier도 추가 케이스를 Chromium **1/1**, WebKit **1/1**로 확인했다. 앱 소스는 앞선 37/37·18/18 검증 이후 같으며 추가 시험/근거만 변경됐다. 이 결과가 실제 Safari의 원인을 확정하지는 않는다.
- WebKit 개발 서버에서 Vite module-script 경고가 두 번 있었으나 동작 assertion은 통과했다. 현재 시험이 console 오류를 별도 수집하지 않는다는 한계를 남긴다.
- 기존 실제 미리보기는 수정 전 build였다. main이 검증된 현재 build를 별도 디렉터리에 복사해 같은 개발 DB/인증 설정으로 로컬 서버를 교체했다. 미발급 시험 state의 응답이 302 `/login?error=oauth&error=state_mismatch`임을 확인했으며 사용자 state/cookie는 쓰지 않았다. Safari에서 새 앱을 열고 실제 같은 흐름의 결과를 기다린다.

### PR #29 병합과 실제 Safari 취소 복귀 확인

- 정확한 head `63909227180309b2f375227e82927fa1cc15e066`의 [CI 41865473625](https://github.com/mskwon1/game-schedule-arrange/actions/runs/41865473625)가 성공했고, PR #29는 squash `a40b5b55cea14c05a857902f681a42f91f238a49`로 main에 병합됐다.
- 사용자는 취소 버튼이 **Discord 권한 승인 화면**의 버튼이었다고 명확히 했다. 수정한 미리보기에서 `로그아웃 → Discord 로그인 시작 → 권한 승인 취소` 후 로그아웃 화면이 제대로 보인다고 확인했다. 실제 Safari 결과이며 fixture 결과와 구분한다.
- 이 관찰은 증상 복귀 확인이다. 사용자 세션의 내부 원인이나 Safari 캐시 동작을 추정해서 확정하지 않는다. 동일 계정 재로그인은 별도 확인을 기다린다.
