# D04a 독립 구현 검증 R1

- **판정일**: 2026-11-06
- **대상**: `feature/issue-36-discord-events`, base `main` `5380985`, 계약 문서 checkpoint `bcc2e95` 이후의 미커밋 D04a diff
- **판정**: FAIL — AC01·AC02·AC04–AC06의 로컬 구현·대역·DB·웹 검증은 통과했다. 그러나 AC03의 TEST-MATRIX가 요구한 “실제 명령 후 기존 시간·원격 ID 보존”을 binding이 존재하는 fixture에서 직접 증명한 회귀가 없다. AC07은 별도 D04b 실제 Discord 제공자 검증 범위다.

## 검증 대상과 고정점

- 앱/시험/migration 관련 162개 파일의 SHA-256 manifest는 시작·종료 모두 `8ec1544a95aca64c3fcf196250831ae52f2d8edb484c393782df28076db89f09`였다. 이 검증 중 소스는 바뀌지 않았다.
- PostgreSQL은 사용자 허용 범위의 task-created `game-schedule-t13-isolated-test` 컨테이너, `[::1]:55433/game_schedule_test`만 사용했다. 실제 55432와 IPv4 55433에는 연결하지 않았다.
- Discord REST와 실제 guild에는 호출하지 않았다. worker의 HTTP는 통제된 `DiscordScheduledEventClient` 대역만 사용했다.

## 수용 기준 대조

| 기준 | 판정 | 독립 근거 |
| --- | --- | --- |
| AC01 미래·현재 final만 생성 | 충족 | `finalizeProposalIfUnanimous`가 final 전이 transaction 안에서 `recordFinalPublicationIntent`를 호출한다. transition은 현재 final, 미래 start, enabled/current settings를 확인한 뒤 binding/create job을 저장한다. state/race와 전체 PG 회귀가 통과했다. 첫 활성화가 기존 일정을 소급 게시하지 않는 UI/서비스 경로도 E2E로 확인했다. |
| AC02 취소·재조율·늦은 create | 충족 | `cancelEvent`/`rescheduleEvent`가 같은 event transaction에서 cleanup intent를 기록한다. create의 durable attempt는 HTTP 전에 commit되고, 늦은 ID는 cleanup 대상이 된다. predecessor cleanup은 새 create를 막는다. 최신 worker/race tests와 전체 PG 회귀가 통과했다. |
| AC03 확정 후 인원 변동/양도와 Interested 분리 | **미충족** | refill·개인 leave·host transfer 경로가 binding/desired payload를 수정하지 않는 것은 source로 확인했고, 기존 실명령 회귀와 새 D04 전체 회귀는 통과했다. 그러나 binding이 존재하는 fixture에서 실제 refill·개인 leave·host transfer 명령을 실행하고 같은 proposal/time/provider ID를 관찰한 시험은 찾지 못했다. TEST-MATRIX와 TASKS가 이 관찰을 요구하므로 source 불변 확인만으로 완료로 처리할 수 없다. Interested는 기능이 읽거나 쓰지 않는다는 source 경계만 확인했다. |
| AC04 durable attempt·복구 | 충족 | 0010/0011의 binding/job/attempt 제약과 migration journal 12개를 확인했다. create/reconcile/inspect/restore/adopt/cleanup의 attempt receipt, 0/1/복수 marker, lease 회수, timeout/recreate release audit, late ID cleanup을 `discord-events-worker.integration` 및 전체 PG 회귀에서 검증했다. POST 응답 유실은 reconcile로만 진입한다. |
| AC05 오류·제한·웹 실패 격리 | 충족 | 401/429/5xx/404, global/local cooldown, identity 5xx 6회 상한, remote mismatch/delete/restore/terminal cleanup을 source와 worker 회귀로 대조했다. worker는 notification loop와 별도 promise/loop로 실행된다. 웹 E2E는 stale refresh, RPC 권한, 실패 재시도, keyboard focus, SSR 후 client navigation을 포함했고 전체 92개가 통과했다. |
| AC06 관리자·공개 경계 | 충족 | server function은 server-only dynamic import를 사용하고 서비스가 active admin을 재검사한다. admin E2E는 공개 범위 acknowledgement 없이는 활성화 불가, 비회원/일반 회원 직접 RPC 거절을 확인했다. payload는 게임명·시간·웹 링크·marker만 생성하며 참가자/응답 데이터는 전송하지 않는다. origin은 HTTPS·비-localhost/path/query/fragment 금지이고, 게시 중지는 cleanup intent를 남긴다. |
| AC07 실제 guild | D04b로 이관 | `LIVE-VERIFICATION.md`에 guild, Create Events, HTTPS origin, 노출/Interested/정리 순서가 미실행으로 기록되어 있다. 이슈 #36을 닫을 근거가 아니다. |

## 새로 실행한 게이트

- `TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm test` — **33 files, 252/252 PASS**, 24.54초. migration을 빈 격리 DB에 다시 적용하고 journal/table shape도 포함한다.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm verify:production`, `python3 scripts/sync_design.py --check`, `git diff --check` — PASS. lint는 **0 warnings / 0 errors**, design check는 **2 artifacts / 18 tokens**다.
- `CI=true TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm test:e2e` — **92/92 PASS, 1.2분**. 360/390/430px admin 화면과 member detail 360px screenshot을 실제로 확인했다. 화면에 수평 overflow, 노출되지 않아야 할 정보, 또는 focus 손실은 보이지 않았다.
- built public output 36개 파일에서 `pg`, `node:crypto`, `database-url`, `DISCORD_BOT_TOKEN`, `DATABASE_URL` import/string을 찾지 못했다. browser route가 Node-only module을 번들에 끌고 오지 않는 경계를 확인했다.

## 엔진 리뷰 재대조

정적 engine review의 7건과 추가 identity 5xx 예산을 최신 source·시험으로 재대조했다.

- 늦은 reconcile은 current primary를 덮지 않고 추가 ID cleanup을 예약한다.
- restore는 GET 전과 PATCH 전의 final/future/settings/binding/lease 조건을 재확인한다.
- absent binding adopt는 재게시하지 않고 supplied ID cleanup으로 전환한다.
- acknowledged recreate는 불명확 create attempt의 operator release audit을 남기되, 늦은 receipt는 유지한다.
- global 429는 shared provider control과 retry 시간으로, local 429는 publication settings cooldown으로 처리한다.
- 늦은 inspect 404와 inspect/restore/adopt의 늦은 결과는 receipt를 먼저 남기고 current binding을 덮지 않는다.
- bot identity의 5xx/네트워크 실패는 6회에서 retry limit으로 끝난다.

각 항목은 `tests/discord-events-worker.integration.test.ts`의 22-case 회귀와 이번 전체 252-case run에 포함됐다. 작성자 주장만으로 통과 처리하지 않았다.

## 관찰된 한계와 위험

- **차단 사항**: `discord_event_bindings`가 있는 final event에 대해 `acceptFinalTime`(충원), `leaveEvent`(개인 취소), `respondHostTransfer`(양도)를 각각 실제로 실행하고, `current_proposal_id`, starts/ends, `provider_event_id`가 변하지 않음을 검증하는 PostgreSQL 회귀를 추가해야 한다. 이 보강 전에는 D04a를 커밋하지 않는다. 수정 뒤에는 새 독립 verifier R2가 확인한다.
- 전체 Playwright log에는 기존 FullCalendar `ResizeObserver` 개발 경고와, 실패를 의도한 network test의 `ECONNRESET`/`Failed to fetch` 로그가 있었지만 92개 assertion은 모두 통과했다. 해당 경고는 이번 기능의 실패 근거는 아니지만 production browser 관찰에서 계속 확인할 항목이다.
- D04b 실제 Discord API의 bot permission, External event visibility, Interested 분리, rate-limit payload, 실제 생성/취소/재확정은 아직 검증하지 않았다. 따라서 #36은 열린 상태로 유지해야 한다.
- pg의 same-client concurrent query deprecation warning이 server suite에 남아 있다. D04 결과의 기능 실패는 아니지만 pg 9 업그레이드 전 worker/database query 흐름을 점검해야 한다.
