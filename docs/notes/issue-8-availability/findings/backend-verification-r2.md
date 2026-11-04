# T08a 서버 독립 구현 검증 2라운드

- **검토일**: 2026-11-05
- **범위**: T08a의 가능 시간 저장·제출·교집합·기한/기간 변경·알림 작업 무효화와 T07 회귀. FullCalendar, 시간 입력 route, Server Functions는 T08b의 별도 보류 범위다.
- **테스트 DB**: `postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test`만 사용했다. 실제 개발 DB·Discord 제공자·사용자 환경은 사용하지 않았다.
- **판정**: **PASS** — R1의 provider-paused 기한 누락과 그와 같은 상태 목록 누락을 보완한 최종 T08a 소스가 실제 PostgreSQL과 기존 브라우저 회귀에서 통과했다.

## 수용 기준과 실행 근거

1. **AC1 초안·제출·구간 검증** — `TEST_DATABASE_URL=… DATABASE_URL=… pnpm exec vitest run tests/availability-ranges.test.ts tests/availability.integration.test.ts`에서 **2개 파일 18/18** 통과. offset ISO/실제 날짜/30분/기간 경계, 인접 범위 병합, 빈 제출과 미응답 구분, 본인 participation 바인딩, raw range 비공개를 확인했다.
2. **AC2 현재 참가자 교집합** — 같은 실제 PG 명령 시험에서 불연속 합산 거부, 다음 30분으로의 future trim, 탈퇴 참가자의 제출 제외, 전원 제출 전 후보 미노출을 확인했다.
3. **AC3 기한·작업자 상태** — R1이 재현한 `paused_provider` 요청의 `expires_at` 갱신을 같은 18개 PG 시험에서 다시 실행했다. scheduled/retry/readiness/provider/unsupported/leased 상태는 state·failure·delivery cycle·lease를 보존하면서 기한만 갱신했고, expired 취소만 재활성화했다. fake Discord로 lease를 잡은 뒤 연장한 경우에도 worker가 최신 lease 행의 기한을 읽는 것을 확인했다. delivered, terminal, 다른 취소는 보존한다.
4. **AC4 기간 교체·무효화·원자성** — 실제 PG에서 current roster 전체 제출+후보 없음 조건, draft-only 승계, old round/jobs 종료, stale 제출 차단, caller rollback, 동일 command 동시 요청을 확인했다. period replace·leave·cancel은 provider-paused/unsupported/leased availability 요청을 취소하고 lease token/만료를 비운다. late fake delivery acknowledgement는 취소 행을 delivered로 바꾸지 않았고, 아직 준비되지 않은 요청은 provider 호출을 하지 않았다. 이미 시작한 외부 HTTP의 수신을 회수할 수 없다는 경계는 TDD에 명시돼 있으며 실제 제공자 호출은 하지 않았다.
5. **T07 회귀·프로덕션 경계** — `pnpm typecheck`, `pnpm lint`, `python3 scripts/sync_design.py --check`, `git diff --check` 모두 통과. `TEST_DATABASE_URL=… DATABASE_URL=… pnpm test`는 **16개 파일 114/114**, `pnpm build`와 `pnpm verify:production`은 통과했다. production verifier는 sandbox IPC 제한으로 첫 실행이 실패했으나, 같은 명령을 로컬 권한으로 재실행해 localhost smoke를 통과했다. `CI=true pnpm test:e2e`는 기존 Chromium **32/32** 통과했다. E2E 출력의 root notFound 경고와 연결 종료 `ECONNRESET`은 기존 테스트 중 경고였고 32개 assertion은 모두 통과했다.
6. **migration·클라이언트 경계** — `TEST_DATABASE_URL=… pnpm db:migrate:test`로 test DB migration을 재적용했다. production public bundle에서 `DATABASE_URL`, `DISCORD_BOT_TOKEN`, `BETTER_AUTH_SECRET`, `node:crypto`, `from "pg"` 표식이 검색되지 않았다.

## R1과 최종 소스 대조

- `setAvailabilityDeadline`은 recoverable 미발송 상태의 expiry만 갱신하며 expired cancellation 재활성화와 분리한다.
- worker `prepare`는 provider control lock 뒤 같은 lease token의 현재 outbox 행을 잠그고 최신 expiry를 판정한다. event command가 잡는 event → outbox 순서를 worker가 역전하지 않는다.
- 기간 교체·탈퇴·전체 취소는 delivered/cancelled가 아닌 availability request를 취소하고 lease metadata를 제거한다. event-cancelled 알림은 제외한다.

## 경합 회귀시험 보완 재확인

- **변경 범위**: `tests/availability.integration.test.ts`의 두 worker 경합 사례만 보완됐다. 앱·schema·migration·다른 시험은 위 PASS 판정 뒤 바뀌지 않았다.
- **기준**: 이전의 150ms 만료와 polling loop는 시간이 지연될 때 leased 준비/연장 순서를 보장하지 못했다. 새 시험은 fake Discord 전송 시작을 deferred promise로 확인한 뒤에만 취소 또는 기한 연장을 수행한다. 두 작업이 leased임과 DB 시계가 옛 만료 전임을 확인하고, 실제 `setAvailabilityDeadline`을 실행한 뒤 DB 시계가 옛 만료를 지난 것을 확인하고 두 번째 prepare를 재개한다. 따라서 새 기한 재조회가 없으면 두 번째 작업이 옛 기한으로 취소되어 실패한다.
- **독립 실행**: `TEST_DATABASE_URL=… DATABASE_URL=… pnpm exec vitest run tests/availability-ranges.test.ts tests/availability.integration.test.ts`는 실제 PG에서 **18/18** 통과했다. `pnpm typecheck`, `pnpm lint`, `git diff --check`도 모두 통과했다.
- **판정**: 시작·해제 신호와 DB 시각을 추가한 것은 assertion이나 경쟁 조건을 약화하지 않았다. R1의 provider-paused expiry와 lease snapshot 경쟁, 취소 뒤 늦은 acknowledgement fencing을 더 결정적으로 증명한다. 기존 동일 앱의 build·production smoke·Chromium 회귀는 앞선 PASS 근거를 재사용한다.

## 범위 밖·남은 조건

- T08b의 FullCalendar UI, `src/server/availability.functions.ts`, SSR/클라이언트 시간 입력 route와 실제 모바일 조작은 별도 문서 검토 보류로 이 검증 대상이 아니다.
- 실제 Discord 도착과 Steam API 키 호출은 이 로컬 서버 검증으로 완료 처리하지 않는다.
