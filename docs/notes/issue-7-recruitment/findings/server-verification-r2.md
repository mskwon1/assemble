# T07a 독립 구현 검증 R2

- **검증일**: 2026-11-05
- **대상**: T07a 서버·DB·제품 알림 범위(AC1–AC5). T07b 웹 AC6과 실제 Discord/Steam 제공자 연동은 대상 밖이다.
- **판정**: PASS — R1의 전체 회귀 차단 원인을 새 외래키를 고려한 test fixture 초기화로 보완했고, 전체 게이트를 새로 통과했다.

## R1 보완 확인

- `tests/steam.service.test.ts`의 catalog reset은 `TRUNCATE steam_games CASCADE`로 변경됐다. `events.game_app_id`의 외래키가 존재하는 schema에서도 Steam fixture를 초기화하며, test DB URL 검사는 `src/db/database-url.ts`가 loopback `game_schedule_test:55433`으로 제한한다.
- 새 전체 test 실행에서 이 초기화가 실행된 뒤에도 13개 파일 93개 시험이 모두 통과했다. 기존 Steam 동기화 assertions를 제거하거나 약화하지 않았다.

## 실행 근거

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm test` — **13 files, 93 tests passed**. 실제 PostgreSQL에서 T07a의 KST 기간·입력·Discord readiness, 마지막 자리 경합, 동일/상이한 create receipt, 외부 transaction rollback, 수동/자동 마감 회차와 outbox, 참가 취소/current host, 취소 snapshot, 한국어 DM·안전하지 않은 base URL의 미발송 및 0000–0006 migration을 함께 회귀했다.
- `pnpm typecheck` — 앱과 worker TypeScript 검사 통과.
- `pnpm lint` — 66 files, 0 warnings/errors.
- `python3 scripts/sync_design.py --check`, `git diff --check`, `git diff --check --cached` — 통과.
- `pnpm build` — client/SSR/Nitro와 worker output 생성 통과. `.output/public`의 JS/MJS 21개에서 `pg`, `node:crypto`, PostgreSQL URL, Discord bot token 표식을 검색했으나 발견하지 못했다.
- `pnpm verify:production` — 빈 자격증명으로 loopback production server를 두 번 시작·종료하는 smoke 통과.
- `CI=true pnpm test:e2e` — Chromium **25/25** 통과. 기존 화면 회귀 근거이며, 아직 없는 T07b 웹 UI의 동작 근거로 사용하지 않는다.

## 범위와 남은 근거

- T07a 제품 handler는 실제 DB와 실제 notification runner/Discord client를 사용하고, 외부 Discord HTTP만 대역한 시험으로 검증됐다. 실제 Discord API 발송·DM 도착은 검증하지 않았다.
- T07b의 목록·내 약속·상세·생성/참가 UI와 링크 공유(AC6)는 후속 별도 PR에서 구현·브라우저 검증해야 한다. 이 판정은 T07 전체 완료나 GitHub issue #7 종료를 뜻하지 않는다.
