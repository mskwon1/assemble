# T03a 구현 발견 사항

- Better Auth 1.7.16과 Drizzle adapter를 고정했다. auth account의 `(provider_id, account_id)` unique index를 앱 스키마에 명시해 제공자 subject 동시 연결이 중복되지 않게 했다.
- 서비스 계층은 초대 원문 대신 SHA-256 hash만 저장한다. 초대 7일, enrollment intent 10분이고 소비·intent 완료·active member 생성은 한 PostgreSQL transaction과 행 잠금으로 묶었다.
- Better Auth의 email/password와 프로필/이메일/삭제 mutation, OAuth token 조회와 Kakao 재연결 경로를 비활성화했다. session create hook은 active member가 아닌 인증 계정의 session 생성을 막는다.
- 초대 진입은 HttpOnly·SameSite=Lax 10분 cookie와 OAuth server context에 opaque intent ID만 둔다. 실제 Better Auth handler 시험은 Kakao token/profile HTTP만 대역 처리해 intent 없는 시작 거부, 유효 intent의 OAuth state, callback 후 active member 생성을 확인한다. 실제 개인 앱 callback은 T03b의 자격 증명 검증으로 남는다.
- migration test fixture는 public 인증·identity 테이블을 모두 drop한 뒤 journal을 초기화해 새 migration과 재실행을 전용 테스트 DB에서 확인한다.

## 검증 근거

- `TEST_DATABASE_URL=…55433/game_schedule_test pnpm test`: migration 재실행과 초대 소비·회수·동시 소비·명시 subject 승격, pending auth session의 product 접근 거부, 실제 Better Auth handler의 Kakao HTTP 대역 callback을 포함해 9개 통과.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm verify:production`, `CI=true pnpm test:e2e`(9/9), `git diff --check` 통과.

## 남은 범위

- 실제 Kakao token/profile HTTP와 callback의 provider-level 시험, 개인 Kakao 앱에서의 end-to-end callback은 자격 증명 준비 후 T03b에서 실행한다.
