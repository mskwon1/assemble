# D03a implementation verification R1

검증일: 2026-11-13
대상: `422dd9f..fd66347` (D03a 구현). 이 검토는 코드 변경 없이 독립 검증만 수행했다.

## Verdict

**PASS — D03a의 Discord DM 제안 동의/거절, 수신 세대·상태 펜스, outbox 소유 action binding, status 재생, 그리고 웹 지각 거절 호환성은 구현 계약과 회귀 검증을 충족한다.**

실제 Discord API 전송과 공개 HTTPS interaction endpoint 검증은 D03b 범위이므로 이 판정에 포함하지 않는다.

## Contract evidence

| Criterion | Evidence | Result |
| --- | --- | --- |
| 정확한 제안 DM | `src/modules/events/notifications.ts`가 KST 날짜·요일·시작/종료·플레이 시간·마감·웹 링크와 동의/어려워요 action을 만들고, `tests/discord-proposal-actions.integration.test.ts`가 정확한 KST proposal content를 검증한다. | PASS |
| DB 소유·수명 | `0015_discord_outbox_proposal_actions.sql`은 `source_outbox_id` FK, legacy ownerless row를 허용하는 at-most-one owner check (`num_nonnulls(...) <= 1`), `(source_outbox_id,purpose)` partial unique 및 inbox `component_mode` check를 추가한다. | PASS |
| 원자적 전송/lease | `service.ts`는 outbox lease 아래에서 binding을 prepare하고, Discord HTTP 성공 뒤 member → preference → outbox → binding 순서로 잠근 단일 transaction에서 재검증·activation·delivered completion을 수행한다. zero-row completion은 throw하여 binding activation도 rollback된다. | PASS |
| 세대/현재성 펜스 | action payload의 immutable `deliveryGeneration`, completion preference 재검증, `answerProposal`의 `FOR SHARE` generation 확인 및 현재 proposal/participant lock이 함께 적용된다. | PASS |
| stale action/status | ingress는 만료·소비 action을 D03 purpose에 한해 persist된 `status`로 기록한다. worker는 status→action 승격 없이 read-only status handler만 실행하며, D02 purpose는 strict deny다. | PASS |
| action 도메인 실패 | fresh action handler가 `SAVEPOINT discord_business`로 D03 domain failure를 rollback하고 status/web-link receipt를 반환한다. 따라서 T09의 late web reject를 별도 generation 없이 계속 허용한다. | PASS |
| source sibling retirement | completion은 source inbox 또는 source outbox sibling을 소비하고, successful DM action만 best-effort `clearMessageComponents`를 호출한다. cleanup 실패는 receipt completion을 되돌리지 않는다. | PASS |

## Fresh validation

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test pnpm exec vitest run tests/migrate.integration.test.ts` — **2/2 passed**; empty DB migration, reset, reapply를 확인했다.
- `TEST_DATABASE_URL=… pnpm test` — **43 files, 351 tests passed**. D03 notification/action/interaction integration race·expiry·generation·sibling/rollback cases를 포함한다.
- `CI=true TEST_DATABASE_URL=… pnpm exec playwright test --retries=0 --reporter=line,json` — **118/118 passed**, flaky 0, retries 0. 실행 중 변경된 알려진 D04 screenshot은 기준 상태로 복원했다.
- `pnpm typecheck`, `pnpm lint`, `python3 scripts/sync_design.py --check`, `pnpm build`, `pnpm verify:production` — 모두 성공했다.
- `git diff --check 422dd9f..fd66347` — 성공했다.

원시 로그는 검증 세션의 `/private/tmp/d03-verifier-{migrate,backend,browser,typecheck,lint,design,build,production}.log` 및 browser JSON에 남아 있다.

## Test coverage reviewed

- `discord-proposal-notifications.integration.test.ts`: binding prepare/activation, notification freshness, provider success ID 검증, expiry/consent/confirmation/lease races, sibling rollback.
- `discord-proposal-actions.integration.test.ts`: actor/message/channel binding, generation/participation/proposal staleness, agree/reject, web-vs-DM race, expired DM status와 late web reject.
- `discord-interactions.integration.test.ts`: persisted status non-upgrade, D02 strict denial, status handler component injection rejection, source retirement and completion rollback.
- `discord-delivery.test.ts`: Discord components, safe mentions, post-success component clearing.

## Gaps and risks

- **Deliberate D03b gap:** no real Discord provider call, public HTTPS interaction verification, or production credentials/environment was accessed.
- Playwright passed, but Vite emitted non-fatal `ResizeObserver loop completed with undelivered notifications` messages during responsive UI cases. They did not fail a test and were not on the D03 action path; investigate separately if console-clean E2E is a release requirement.
