# T03a OAuth 회귀 시험 결과

- 작성일: 2026-11-04
- 범위: 실제 Better Auth 1.7.16 handler와 `game_schedule_test` PostgreSQL. 카카오 token·profile HTTP만 대역 처리했다.

## 실행 근거

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm exec vitest run tests/identity.oauth.test.ts` — 9개 통과.
- `pnpm exec tsc --noEmit` — 통과.
- `pnpm exec oxlint --deny-warnings tests/identity.oauth.test.ts tests/helpers/oauth-fixture.ts` — 경고·오류 0개.

## 검증한 경계

- intent 없는 OAuth 시작은 허용하지만 신규 callback은 member·session 없이 거부한다.
- 유효 초대의 신규 활성화, 초대 없이 기존 active 회원 재로그인, callback 시점 회수·만료 거부를 확인했다.
- account insert 직후 실제 PostgreSQL trigger로 초대를 회수해 pending auth account와 session 미발급을 만들고, 새 intent의 기존-account validation으로 복구했다.
- pending·inactive identity의 재로그인/재등록, 서로 다른 subject와 같은 subject의 동시 callback, provider-account 유일성·초대 단일 소비, 기본 Better Auth 우회 endpoint 거부를 확인했다.

실제 개인 Kakao 동의 화면·callback은 T03b 범위로 남아 있다.
