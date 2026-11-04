# TDD — 관리자 초대·카카오 로그인

- **작업**: issue-3-invited-kakao-members
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-3-invited-kakao-members` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

관리자 초대 발급/회수 화면, 일회용 초대, 카카오 로그인·세션·활성 회원 경계, 최소 관리자 지정 절차.

## 2. 기술 목표 (Goals)

- Kakao는 유일한 로그인 제공자다. Better Auth 계정이 생겨도 초대 소비 트랜잭션을 통과한 active member만 서비스에 접근한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #1, #2. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현된 영역이며 최종 검증·PR 상태는 VERIFICATION/README를 따른다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

초대 확인 → 서버에 묶인 OAuth state → Kakao callback → 계정 → 초대 단일 소비/회원 활성화 → 보호 화면.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/identity/auth.ts`, `service.ts` | 인증 후크·signed session·초대/활성화 DB 명령 | 실제 Better Auth/PG 경계 |
| `src/server/identity.functions.ts` | viewer·설정 여부·관리자 초대 서버 함수 | 서버 전용 구현 import |
| `src/routes/api/auth/$.ts` | Better Auth GET/POST handler | 제품용 시험 로그인 경로 없음 |
| `src/routes/login.tsx`, `src/routes/invite/$token.tsx` | POST 로그인·실패 안내·초대 intent cookie | 원문 초대 token은 redirect URL에서 제거 |
| `src/routes/admin/invitations.tsx` | 관리자 발급·목록·회수 | 목록에는 원문 URL/token 없음 |
| `src/cli/identity.ts` | bootstrap-invite/list-members/promote | 운영자 CLI, 공개 관리자 우회 없음 |
| `drizzle/`, `src/db/schema.ts` | 인증·초대·회원 스키마와 고유 제약 | 전용 PG에서 마이그레이션 검증 |
| `tests/identity.oauth.test.ts`, `tests/identity.service.test.ts` | 실제 handler·DB의 가입/복구/경쟁 검증 | 외부 Kakao HTTP만 대역 |
| `tests/e2e/identity.spec.ts`, `identity-fixtures.ts` | 실제 화면/서버 명령과 정상 형식의 session fixture | 제품 인증 API 대역 없음 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

초대 기본 유효기간 7일, 난수 32바이트, 해시만 저장한다. 동시 소비는 행 잠금으로 한 번만 성공한다. 최초 관리자는 명시한 Kakao subject만 허용한다. 이메일 없는 profile은 설치된 provider source의 immutable ID 매핑을 확인해 .invalid 호환 주소로 처리하고 이메일 기능은 제공하지 않는다.

배포본 확인 결과와 정확한 hook은 [AUTH-RESEARCH.md](AUTH-RESEARCH.md)를 따른다. Better Auth 1.7.16의 Kakao subject는 `profile.id`다. 인증 계정 생성 후에도 앱 초대 소비와 active member 활성화가 원자적으로 끝나기 전에는 회원 데이터를 제공하지 않는다. 개인 앱의 실제 callback 검증은 이 소스 확인과 별개다.

구현할 앱 테이블은 invitations(원문 없는 token hash·만료·회수·소비자), enrollment intents(초대 참조·짧은 만료·완료), members(auth user ID와 Kakao subject의 유일성·active 상태·member/admin 역할)다. intent는 10분 유효하며 HttpOnly·SameSite=Lax cookie에 opaque ID만 저장한다. 카카오 인증 테이블과 앱 테이블의 트랜잭션이 자동으로 공유된다고 가정하지 않는다.

인증 account 테이블에도 `(provider_id, account_id)` 복합 고유 제약을 둔다. 라이브러리의 기본 스키마나 조회 후 생성만으로 동시 요청의 계정 유일성을 보장한다고 가정하지 않는다. Kakao 가입과 이후 Discord 연결에서 같은 제공자 계정의 중복 소유를 DB가 거부해야 한다.

## 7. API / 상호작용 (API & Interaction)

세션 조회와 active member 검사는 각 보호 server function/route에 적용한다. 초대 URL을 외부 로그에 남기지 않고 취소/오류는 재시도 화면으로 복귀한다.

초기 관리자 준비는 공개 HTTP 우회 경로 없이 운영자 CLI로 수행한다. admin이 없는 상태에서 CLI가 일반 bootstrap 초대 하나를 발급한다. 소유자가 카카오로 가입한 뒤 CLI로 active 회원의 Kakao subject를 확인하고, 그 정확한 subject를 지정해 승격한다. 첫 방문자나 첫 초대 사용자를 자동으로 admin으로 만들지 않는다. 초기 admin이 생긴 뒤 bootstrap 발급은 막고 관리자 화면의 일반 초대 발급/회수로 운영한다. 실제 CLI 명령명과 실행 순서는 구현 후 개발 안내에 기록한다.

OAuth는 다음 경계로 연결한다.

1. 초대 진입에서 유효성을 검사해 intent를 만들고 원문 token 없는 URL로 이동한다. 로그인 시작 hook은 Kakao 요청만 허용한다. 유효한 intent cookie가 있으면 DB에서 확인해 `addOAuthServerContext`에 넣는다. **OAuth 시작 자체에 초대를 필수로 요구하지 않는다.** 기존 활성 회원은 새 초대 없이 다시 로그인할 수 있어야 하므로, intent 없음·만료 상태에서도 OAuth는 시작할 수 있다. 신규·pending 회원의 유효 초대 의무는 callback validation/활성화에서 강제한다. 낡은 cookie로 기존 활성 회원의 재로그인을 막지 않는다.
   - cookie가 있으면 서버에서 형식·DB의 미완료·만료·회수·소비 여부를 검사한다. 잘못되었거나 만료/회수/완료된 intent는 cookie를 지우거나 무시하고 **server context 없이** OAuth를 시작한다. 이 경우 `addOAuthServerContext`를 호출하지 않는다. DB 장애 같은 검증 실행 실패까지 무효 cookie로 취급해 숨기지는 않는다.
   - 유효한 미완료 intent만 server context에 넣는다. 이후 callback은 context가 없으면 신규/pending을 거부하고, 저장된 Kakao 계정과 일치하는 기존 active member만 허용한다.
2. `validateUserInfo`는 Kakao 신규 가입에 유효 intent를 요구한다. `source.action === "sign-in"`에서는 전달받은 기존 인증 `user.id`와 fresh `profile.id`에 대응하는 Kakao account를 확인한다. 같은 subject의 active member는 그대로 허용한다. member 행이 없는 pending 계정은 새 유효 server-context intent로 아래 활성화 명령을 **이 validation hook 안에서 await**한다. 성공한 뒤에만 validation을 통과시키며, intent 없음·만료·회수·명령 실패는 validation error로 세션 생성 전에 중단한다. 명시적으로 inactive 처리된 member는 새 intent로 자동 재활성화하지 않는다.
3. 신규 Kakao 계정은 `account.create.after`에서 같은 활성화 명령을 실행한다. 이 명령은 초대·intent 행을 잠그고 만료·회수·소비자·subject/auth user 대응을 검사한 뒤 초대 소비, intent 완료, active member 생성을 하나의 앱 트랜잭션으로 커밋한다. 동일한 auth user/subject로 이미 활성화된 경우 재실행은 새 초대를 소모하지 않고 기존 member를 반환한다. 기존 pending 계정의 로그인에서는 account create hook이 다시 실행되지 않으므로 2번의 validation hook이 복구 실행을 소유한다. 신규 after hook 또는 pending validation에서 실패하면 인증 계정만 남을 수 있지만 세션은 발급하지 않는다.
4. T03은 `/link-social`, `/unlink-account`, `/get-access-token`, `/refresh-token`, 불필요한 `/account-info`를 차단한다. T04에서 Discord 명시적 연결만 열며 Kakao 재연결·해제와 Discord 단독 로그인은 계속 금지한다. 이메일/비밀번호 로그인·복구 경로는 활성화하지 않는다.

화면과 서버의 계약은 `src/server/identity.functions.ts`가 소유한다. `getViewer`는 `getAuth().api.getSession({headers: request.headers})`(설치 버전의 동등 서버 API 포함)로 쿠키 서명과 세션을 검증하고, 반환된 인증 user ID로 현재 active member를 조회해 최소 프로필/역할 DTO 또는 null을 반환한다. raw cookie 값을 그대로 DB session token으로 신뢰하지 않는다. `getLoginAvailability`는 비밀값 없이 설정 준비 여부만 반환한다. `listInvitations`·`issueInvitation`·`revokeInvitation` server function은 요청에서 actor를 얻고 활성 admin을 다시 검사한다. 생성 결과에서만 원문 초대 URL을 한 번 제공하고 목록에는 hash나 원문 token을 노출하지 않는다. 일반 사용자 입력으로 actor/role을 받지 않는다.

로그인 버튼은 `/api/auth/sign-in/social`에 JSON POST `{provider:'kakao', callbackURL:'/', errorCallbackURL:'/login?error=oauth'}`를 보내 실제 반환 URL로 이동한다. 미설정·실패·취소·잘못된 초대는 로그인 화면에서 안내한다. 홈·내 약속·캘린더와 관리자 화면은 SSR/클라이언트 이동 모두 `getViewer`로 보호하고, 관리자 화면은 role도 확인한다. 화면 보호와 별개로 각 서버 함수가 권한을 검사한다. 로그인 후 카카오 닉네임/이미지와 이미지 실패 대체 표시를 제공한다.

데이터 없는 `/ui`는 T02의 공통 요소 검토용 공개 갤러리로 유지한다. viewer·초대 데이터를 읽거나 제품 명령을 제공하지 않는다. `/focus-demo`는 로그인된 집중 입력 셸을 검토하므로 보호한다. 서버 구현 import는 `createServerOnlyFn`으로 묶어 DB/Node 코드가 브라우저 출력으로 들어가지 않게 한다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG 초대 동시 소비/만료/회수/직접 접근 차단을 시험한다. 실제 개인 Kakao 앱의 이메일 없는 callback·SSR·클라이언트 이동을 별도 확인하며 자격 증명 없이는 실제 연동 AC를 완료하지 않는다.

T03a는 실제 Better Auth handler와 PostgreSQL을 쓰고 Kakao token/user-info HTTP만 대역 처리한다. activation 직전 회수·동시 callback, pending 계정의 새 intent 복구 성공, 복구 실패 시 session 미발급, intent 없는 pending sign-in 거부를 각각 시험한다. pending/비활성 session의 보호 API 차단, 정확한 subject 승격, 기본 인증 endpoint 우회도 포함한다. 제품에 시험용 로그인 route를 만들지 않는다. 기존 T01 migration 시험은 새 테이블이 생겨도 완전히 분리된 테스트 DB에서 모든 마이그레이션과 재실행을 검증하도록 fixture를 확장한다.

기존 활성 회원의 새 초대 없는 재로그인과 낡은 intent cookie 재로그인을 시험한다. 초대 없이 OAuth 시작이 가능하다는 사실을 가입 허용으로 해석하지 않는다. callback에서 신규·pending·inactive 상태별 거부와 session 미발급을 확인한다. 브라우저 시험은 실제 POST 로그인 시작, 관리자 발급·회수와 일반 회원 직접 호출 거부, 로그아웃·비활성 세션의 보호 화면 접근을 포함한다. 시험 코드가 DB에 정상 형식의 session/cookie fixture를 만들 수 있지만 제품에 시험용 로그인 기능을 추가하지 않는다.

- PRD 원래 AC 전체는 TASKS T03a(로컬 구현/자동 검증)와 T03b(실제 제공자 확인)를 합쳐 대응한다. 실제 연동 조건은 b에 유지하고 a 통과를 전체 완료로 취급하지 않는다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- Discord 준비 완료 판정·모집·개인정보 관리 기능 확대.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
