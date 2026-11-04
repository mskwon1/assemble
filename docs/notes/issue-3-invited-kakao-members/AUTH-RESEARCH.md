# Better Auth 배포본 확인

2026-11-04, 독립 researcher가 npm registry와 `better-auth@1.7.16`, `@better-auth/core@1.7.16`의 배포 소스를 확인했다. 외부 문서만 보고 추정했던 항목을 배포본으로 좁힌 근거다. 실제 OAuth 성공을 의미하지 않는다.

## 카카오의 이메일 없는 계정

- `@better-auth/core/dist/social-providers/kakao.mjs` 11–18, 50–65행: 계정 subject는 raw `profile.id`다. `mapProfileToUser(profile)`도 같은 raw profile을 받는다.
- `disableDefaultScope: true`와 `scope: ["profile_nickname", "profile_image"]`로 기본 `account_email` 요청을 제외한다.
- 필수 user.email 호환 값은 `${profile.id}@kakao.placeholder.invalid`로 만든다. 연락처가 아니며 이메일 가입·로그인·복구·발송 기능에 사용하지 않는다.

## Discord를 명시적 연결로만 사용

- `@better-auth/core/dist/social-providers/discord.mjs` 11–15, 50–69행: `identify`만 요청하면 이메일은 없다.
- `better-auth/dist/api/routes/callback.mjs` 109–130행: 명시적 link state가 있으면 일반 sign-in의 missing-email 검사보다 먼저 `linkOAuthAccount`로 진행한다. Discord에 placeholder email을 만들 필요가 없다.
- `better-auth/dist/oauth2/link-account.mjs` 48–76행: 명시적 연결에서도 verified email 또는 trusted provider를 요구한다. 따라서 이 버전의 identify-only 연결에는 `trustedProviders: ["discord"]`와 `allowDifferentEmails: true`가 필요하다.
- 같은 파일 163–176행: `disableImplicitLinking: true`이면 trusted 여부와 무관하게 자동 연결을 거부한다.
- 같은 파일 224–236행: 기존 연결 계정의 재로그인에도 `validateUserInfo`가 `action: "sign-in"`으로 호출된다. Discord의 `link-account` 이외 action은 모두 거부한다. UI에서 로그인 버튼을 숨기는 것으로 대신하지 않는다.

다음 세 조건은 함께 유지하고 회귀 테스트한다.

1. `disableImplicitLinking: true`.
2. Discord는 `validateUserInfo`에서 `link-account`만 허용하며 `disableSignUp: true`도 둔다.
3. 명시적 연결 시작과 callback에서 활성 Kakao 회원·살아 있는 세션·본인에게 묶인 일회용 linking intent를 확인한다.

`updateUserInfoOnLink: false`로 카카오 프로필을 보존한다. `trustedProviders`는 이 세션 기반 연결 경로의 라이브러리 제약을 해결하기 위한 설정이며, 이메일 기반 신뢰나 Discord 단독 로그인을 허용하는 정책이 아니다.

## 서버에 묶인 초대·연결 의도

`better-auth/api`의 `createAuthMiddleware`, `addOAuthServerContext`, `getOAuthState`는 1.7.16 stable export다. 서버에서 검증한 초대/연결 의도 ID를 OAuth server context에 넣고 callback에서 다시 확인한다. client `additionalData`는 신뢰하지 않는다.

- `better-auth/dist/api/state/oauth.mjs` 5–37행.
- `@better-auth/core/dist/types/init-options.d.mts` 31–103, 856–880, 1531–1542행.

인증 사용자 생성과 앱 초대 소비가 임의로 하나의 트랜잭션에 포함된다고 가정하지 않는다. 초대 소비와 active member 활성화는 앱 PostgreSQL 트랜잭션으로 묶는다. 이 단계가 실패한 인증 계정은 pending 상태로 남아 서비스 데이터에 접근할 수 없어야 한다. 모든 보호 server function/route는 session과 active membership을 검사한다.

OAuth 토큰은 `account.encryptOAuthTokens: true`로 보관하고 로그/브라우저 DTO에 노출하지 않는다. `better-auth/tanstack-start`의 `tanstackStartCookies()`는 마지막 플러그인으로 등록한다.

근거 페이지: [배포 패키지 1.7.16](https://www.npmjs.com/package/better-auth/v/1.7.16), [OAuth와 이메일 없는 제공자](https://better-auth.com/docs/concepts/oauth), [계정 연결](https://better-auth.com/docs/concepts/users-accounts), [TanStack Start 연동](https://better-auth.com/docs/integrations/tanstack).

실행 시 해당 버전을 고정하고 타입 검사·실제 PostgreSQL 권한 검증을 수행한다. 카카오의 실제 개인 앱 동의 화면/콜백과 Discord 실제 DM은 자격 증명 확보 후 별도 AC로 검증한다.

## 활성화 후크와 초기 관리자 구체화

추가 읽기 전용 architect 검토는 위 bootstrap과 pending 복구 경계를 포함하면 구현 가능하다고 판정했다. 다음은 같은 1.7.16 배포본에서 확인한 사실이다.

- `better-auth/dist/db/with-hooks.mjs`와 `@better-auth/core/dist/context/transaction.mjs`: account create after hook은 인증 DB 트랜잭션 커밋 후 실행하며 실패를 호출자에게 전파한다.
- `better-auth/dist/oauth2/link-account.mjs`: 신규 계정의 after hook이 끝난 뒤 세션을 생성한다. 앱 활성화 후크가 실패하면 인증 계정은 남을 수 있지만 이 경로에서는 세션을 아직 발급하지 않는다. 기존 pending 계정의 다음 로그인 복구도 별도로 구현해야 한다.
- 같은 파일 224–236행: 기존 계정의 `validateUserInfo` 호출에서는 `user.id`를 `dbUser.user.id`로 전달한다. 원래 provider ID는 `source.oauth.profile.id`에서 구분한다. pending 복구는 이 sign-in validation 안에서 활성화 명령을 await하고, 실패하면 validation error로 session 생성을 차단한다. 기존 계정의 로그인에 account create after hook이 다시 실행될 것이라 기대하지 않는다.
- `better-auth/dist/api/routes/account.mjs`: `/get-access-token`, `/refresh-token`은 사용자 OAuth 토큰을 응답하므로 이 앱에서는 `disabledPaths`로 닫는다.

앱이 구현할 구체적인 흐름과 시험 범위는 TDD §6–9에 기록했다. CLI 일반 초대 후 정확한 Kakao subject로 admin을 승격하는 것은 라이브러리 기능이 아니라 앱의 운영자 절차다. 공개 bootstrap HTTP endpoint나 첫 방문자 자동 관리자 기능은 만들지 않는다.

## 제공자 계정의 DB 유일성

후속 연결 검토의 독립 architect는 `@better-auth/core/dist/db/get-tables.mjs` 198–221에서 기본 account 정의가 userId index만 두는 점을 확인했다. `oauth2/link-account.mjs`의 조회 후 생성은 동시 요청을 직렬화하지 않는다. 앱 마이그레이션에 `(provider_id, account_id)` 고유 제약을 추가하며 Kakao 동시 가입과 이후 Discord 중복 연결 모두에서 사용한다. 실제 생성 스키마와 경쟁 요청의 실패·세션 발급 여부는 구현 시험에서 확인한다.
