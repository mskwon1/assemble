# T07a 독립 구현 검증 R1

- **검증일**: 2026-11-05
- **대상**: T07a 서버·DB·제품 알림 범위(AC1–AC5). T07b 웹 AC6과 실제 Discord/Steam 제공자 검증은 대상 밖이다.
- **판정**: FAIL — 기능 표적 검증과 정적/빌드/브라우저 게이트는 통과했으나 전체 단위·통합 시험이 migration 0006의 새 FK 때문에 실패한다.

## 통과한 근거

- `pnpm typecheck`: app과 worker TypeScript 검사 통과.
- `pnpm lint`: 66 files, 0 warnings/errors.
- `python3 scripts/sync_design.py --check`, `git diff --check`, `git diff --check --cached`: 통과.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm exec vitest run tests/recruitment.integration.test.ts tests/event-input.test.ts tests/migrate.integration.test.ts`: 3 files, 20 tests 통과. 실제 PostgreSQL에서 생성 입력/KST 기간·수신 준비, 마지막 자리·동시 생성·receipt replay/rollback, 수동·자동 마감과 회차/outbox, 탈퇴/현재 방장 알림, 취소 snapshot, 한국어 DM 링크와 안전하지 않은 base URL의 HTTP 미발송, 0000–0006 migration 재실행을 확인한다.
- `pnpm build`: client/SSR/Nitro와 worker 출력 생성 통과. `.output/public`의 JavaScript/MJS에서 `pg`, `node:crypto`, PostgreSQL URL, Discord bot token 표식을 검색했으나 발견하지 못했다.
- `pnpm verify:production`: 빈 자격증명으로 두 loopback production start/stop smoke 통과.
- `CI=true pnpm test:e2e`: Chromium 25/25 통과. 이 기존 브라우저 회귀는 T07b 웹 동작의 근거가 아니다.

## 실패한 게이트

```text
TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm test

Test Files  1 failed | 12 passed (13)
Tests       87 passed | 6 skipped (93)
```

실패 파일은 `tests/steam.service.test.ts`다. `resetSteam()`의 `TRUNCATE steam_games`가 0006의 `events.game_app_id -> steam_games.app_id` foreign key 때문에 PostgreSQL에서 거절된다. 생성된 event가 없어도 참조 테이블이 존재하면 단독 truncate가 불가능하다. migration 전에는 성립했던 Steam 테스트 초기화 계약이 깨졌으므로 전체 회귀 게이트를 통과한 것으로 볼 수 없다.

## 필요한 보완과 다음 검증

`tests/steam.service.test.ts`의 초기화가 새 FK를 고려하도록 좁게 수정되어야 한다. 예를 들어 테스트 목적에 맞게 event와 catalog를 함께 truncate하거나 명시적 cascade를 사용하되, 다른 테스트의 상태 격리를 약화시키지 않아야 한다. 수정 뒤 새 independent verifier가 전체 `pnpm test`와 위 게이트를 다시 실행해야 한다.

실제 Discord API/DM 도착 및 Steam API 키 호출은 하지 않았다. T07b 웹 AC6도 아직 구현·검증되지 않았다.
