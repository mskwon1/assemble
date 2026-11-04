# T07b 웹 독립 구현 검증 R2

- **검증일**: 2026-11-05
- **대상**: T07b 웹 AC6과 T07a 회귀. 실제 Discord DM 도착·Steam API 호출은 대상 밖이다.
- **판정**: **PASS** — R1의 두 이전 홈 테스트와 상세 조회 복구 공백을 보완한 최종 소스에서 전체 게이트와 웹 수용 기준 근거를 다시 확인했다.

## 수용 기준 대조

- **AC1–AC2**: 실제 PostgreSQL 전체 14 파일 96/96이 입력·Discord readiness·최대 인원 경합·receipt/rollback을 포함해 통과했다. 웹은 KST 기간 기본값 3/3, 생성 후 새로고침·목록 client navigation을 실제 Server Function으로 확인한다.
- **AC3**: Playwright 모집 시나리오는 마지막 자리 참가 후 모집 마감·시간 입력 회차·요청 2건과 최소 인원 미달 수동 마감을 실제 DB에서 확인한다.
- **AC4–AC5**: 일반 참가 취소의 방장 outbox와 전체 취소·내 약속 종료 묶음을 실제 DB·브라우저 흐름으로 확인한다. T07a의 수신자 snapshot/현재 방장 판정은 전체 unit/integration 회귀에 포함된다.
- **AC6**: 홈·내 약속·상세·생성의 실제 browser flow, 현재 상태/권한별 행동, 참가 취소 확인 dialog, malformed 링크, stale 상태 새로고침, 익명/Discord 미준비·초안 보존, 360px 수동 복사와 마지막 제출 접근을 확인했다. KST 현재 월요일과 연/월 경계, 필드 오류 ARIA 연결, hydration 이전 행동 차단·명령 중 상호 배타 행동도 실행 근거가 있다.

## 새로 실행한 게이트

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm test`: 실제 전용 PostgreSQL, **14 files / 96 tests PASS**.
- `pnpm typecheck`, `pnpm lint`, `python3 scripts/sync_design.py --check`, `git diff --check`, `git diff --check --cached`: PASS.
- `pnpm build`, `pnpm verify:production`: client/SSR/Nitro/worker build와 두 번의 loopback production start/stop PASS.
- browser output scan: DB URL, auth secret, Discord bot-token, `node:crypto` marker 없음.
- `CI=true pnpm test:e2e`: Chromium **32/32 PASS**. notFound 경고와 브라우저 종료의 `ECONNRESET` 로그는 예상된 test-server 로그이며 실패가 아니다.
- `TEST_DATABASE_URL=... pnpm db:migrate:test`: migration 재실행 PASS. 직접 test DB 조회에서 `events` 존재, 오류 주입용 임시 `events_unavailable_for_query_test` 부재, `__drizzle_migrations` 7행(0000–0006)을 확인했다.

## R1 보완의 직접 근거

- 이전 홈의 placeholder 기대를 삭제하지 않고 현재 계약으로 바꿨다. 게임 검색/선택은 `/parties/new`의 실제 GamePicker, 홈은 실제 빈 상태와 `/parties/new` 이동을 검사한다.
- 상세 조회 복구 시험은 실제 공고 생성 뒤 exact test DB의 `public.events`를 try/finally로 잠시 rename했다. SSR은 한국어 오류 card와 재시도 링크를 보였고, finally에서 table 이름을 복원·`to_regclass`로 검증한 뒤 재시도로 공고 제목을 다시 표시했다. product RPC를 모킹하지 않았다.

## 한계

- 테스트에는 실제 Discord HTTP/DM 도착과 실제 Steam API 키 호출이 없다. 이들은 T04b/T05b 등 실제 제공자 조건으로 남아 있으며 T07b PASS로 완료 처리하지 않는다.
- 시간 입력 편집과 전원 동의는 T08/T09 범위다. T07b는 현재 조율 상태만 표시하며 가짜 편집/동의 행동을 만들지 않는다.
