# T08a 서버 독립 구현 검증 1라운드

- **검토일**: 2026-11-05
- **범위**: T08a 저장·명령·교집합·기한·기간 변경과 T07 회귀. FullCalendar·Server Functions·시간 입력 route는 계획상 T08b이므로 이 판정 범위 밖이다.
- **판정**: **FAIL**

## 통과 근거

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm exec vitest run tests/availability-ranges.test.ts tests/availability.integration.test.ts`는 실제 test PostgreSQL에서 2 files, 14 tests를 통과했다. 초안/제출 분리·빈 제출·범위 정규화·교집합·탈퇴·receipt replay·동시 같은 제출·외부 rollback·기간 변경·cancelled view·기한 연장을 확인한다.
- 같은 DB에서 `pnpm test`는 16 files, 110 tests를 통과했다. `pnpm typecheck`, `pnpm lint`, `git diff --check`, `python3 scripts/sync_design.py --check`, `pnpm db:migrate:test`도 통과했다.
- `pnpm build`와 권한 있는 `pnpm verify:production`이 통과했고, `.output/public`에서 PostgreSQL URL, DB 환경변수, Discord bot token, `pg`, `node:crypto` 표식을 찾지 못했다. `CI=true pnpm test:e2e`는 기존 Chromium 32/32를 통과했다.
- `internal/command.server.ts`와 `period.ts`의 좁은 추출, typed current/stale/forbidden DTO, current-roster 기반 응답 계산, past range 저장과 future 30분 교집합 절단, repeatable-read 조회는 현 소스에서 확인했다.

## 실패 근거

- `setAvailabilityDeadline`은 미발송 알림의 만료 시각을 갱신해야 하지만 `availability.ts`의 pending update는 `scheduled`, `retry_wait`, `paused_readiness`만 대상으로 한다. T06에서 실제 미발송 상태인 `paused_provider`를 빠뜨린다.
- 독립 실제 PG 재현은 격리된 test DB에서 모집을 만들고 자동 마감한 뒤 요청 하나를 `paused_provider`로 바꾸고 48시간 뒤 deadline으로 연장했다. 출력은 `{"state":"paused_provider","expiryUpdated":false,"before":"2026-11-05T19:23:54.121Z","after":"2026-11-05T19:23:54.121Z","expected":"2026-11-06T19:23:54.124Z"}`였다.
- 따라서 provider 설정/credential 문제로 잠시 멈춘 요청은 기존 24시간 만료 때 취소되어, 방장이 연장한 deadline까지 요청을 유지한다는 ADR-0002와 TDD §7·§9의 미발송 요청 정책을 만족하지 못한다.

## 수정과 다음 검증

- pending expiry update와 회차/전체 취소 시의 미발송 상태 처리에 `paused_provider`를 포함해야 한다. 발송 완료, terminal failure, 다른 취소 이유, cycle count는 그대로 보존해야 한다.
- 이 case를 `tests/availability.integration.test.ts`에 고정한 뒤 fresh verifier가 targeted actual PG, 전체 110+ 회귀, production build와 Chromium 회귀를 다시 실행해야 한다. 현재 R1의 통과 출력은 수정 전 범위를 증명하지 않는다.
