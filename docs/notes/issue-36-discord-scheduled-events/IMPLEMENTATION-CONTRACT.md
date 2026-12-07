# D04a 구현 계약 — 2026-11-06

이 문서는 Accepted ADR-0001의 동작을 현재 소스에 연결하는 구현 예정 계약이다. 앱 구현은 이 보강 계약의 독립 검토 후 시작한다. D04b 실제 게시 성공과 구분한다.

## 1. 확인한 선행 소스

- T13 PR #43은 최종 head `e9cb5c9`의 CI 42144757432 SUCCESS 후 main `53809855181c5a47e032724754e6f79a49af9c05`로 병합됐다. landed 앱/시험/마이그레이션/의존성/브라우저 설정이 검증 소스와 동일하다. T13 독립 PG 202개·브라우저 85개가 기준 회귀다.
- `src/modules/events/internal/proposal-transitions.server.ts`의 `finalizeProposalIfUnanimous`가 제안 생성·재제안·동의·기한 변경·참가 취소의 공통 최종 확정 지점이다. 생성 의도 hook은 이 함수 한 곳에 둔다.
- `proposals.ts`의 `rescheduleEvent`, `service.ts`의 `cancelEvent`에 같은 event transaction의 cleanup 의도를 연결한다. 확정 상태의 재모집·개인 불참·방장 양도는 binding/시각을 바꾸지 않는다.
- `notifications/service.ts`에 `discordProviderBlocked`와 `recordDiscordProviderFailure`가 이미 공개돼 있다. 401/global 429는 우선 이 경계를 재사용한다. 필요 없는 공통 모듈 추출은 하지 않는다.
- `worker/index.ts`는 DM·Steam을 독립 실행한다. D04도 별도 제한 루프로 추가하며 같은 PoolClient를 병렬 lane에 공유하지 않는다.
- migration 0009는 T13이 사용했다. 기본 네 테이블은 0010, 관리자 복구 요청 근거의 추가 열은 0011로 분리한다. 시험 DB에 적용했던 0010의 원문 해시를 보존하며 기존 snapshot을 재생성하지 않는다.

## 2. 서버 설정과 게시 활성화

서버에서 `DISCORD_GUILD_ID` 한 곳만 허용한다. 향후 D01과 같은 allowlist다. 공개 origin은 `DISCORD_EVENTS_PUBLIC_ORIGIN`이 있으면 사용하고 없으면 `BETTER_AUTH_URL`을 사용한다. URL은 https, 자격 증명 없음, loopback/localhost 아님을 검사하고 origin만 정규화한다. request Host는 사용하지 않는다. 운영에서는 실제 앱 주소와 일치시키며, E2E는 기존 localhost 인증과 별도의 가상 HTTPS 게시 origin을 사용한다.

관리자 활성화는 게시 의도와 서버 전체 노출 동의를 저장한다. 활성화 자체가 Discord 연결 성공이라는 뜻은 아니다. 봇 신원은 worker가 실제 토큰의 `/users/@me` 응답으로 검증하고 어떤 원격 쓰기보다 먼저 저장한다. 토큰 미설정·검증 실패는 웹에 안전한 실패 상태를 남기며 원격 호출/게시 성공으로 표시하지 않는다. 웹 설정 action에서 DB transaction을 잡은 채 HTTP를 호출하지 않는다.

설정 revision에는 guild와 정규화된 공개 origin을 snapshot한다. 환경값이 달라지면 신규 생성/복원은 `configuration_changed`로 막고 관리자 재확인을 요구한다. 기존 binding의 cleanup은 저장된 guild·bot 신원을 사용해 계속 허용한다. 이전 binding 정리가 끝나기 전 guild/origin 교체는 거절한다. 활성화·재활성화 때 기존 확정 약속을 소급 게시하지 않는다.

## 3. 데이터와 불변식

0010에 다음 네 테이블을 둔다. SQL 제약·FK·unique를 migration과 schema에 함께 기록한다.

| 표 | 필수 의미 |
| --- | --- |
| `discord_event_publication_settings` | singleton id=1, enabled(false), revision(0), guild_id/public_origin snapshot, nullable verified bot_user_id, 노출 동의 actor/time, enabled/disabled time, D04 전용 rate_limited_until |
| `discord_event_bindings` | event/proposal/guild, settings revision, 검증한 bot ID, 고유 무작위 marker, nullable unique provider_event_id, desired scheduled/absent, observed unknown/scheduled/active/completed/cancelled/deleted/mismatch, sync status, desired revision, 안전한 오류 코드, 기대 게시 payload snapshot |
| `discord_event_sync_jobs` | binding/revision, operation(create/reconcile/inspect/restore/cleanup/adopt), operation_key, pending/leased/retry/blocked/succeeded/obsolete, next attempt, attempt count, lease token/expiry, 필요한 원격 대상 ID. `(binding, revision, operation_key)` unique |
| `discord_event_sync_attempts` | job/binding/revision/operation, 고유 attempt ID, request_started_at, immutable request 대상/marker, 결과 분류·시각, candidate provider ID, lease와 분리된 관찰 receipt·관리자 해제 이력 |

`(event, proposal, guild)`는 unique다. 기대 payload에는 게임명, 모집 설명, 확정 시점 참가자 Discord ID, UTC 시작/종료, 웹 링크·location·marker를 저장한다. 응답·초대·DM 확인 토큰은 제외한다. 제목·길이·멘션 표현은 Discord 제한에 맞게 처리한다.

create는 같은 binding/revision에 하나다. 추가 원격 ID의 cleanup은 operation_key에 원격 ID를 포함해 서로 다른 정리 작업을 기록할 수 있다. 이 구체화는 기본 `(binding, revision, operation)` 의미 키에 원격 대상 구분을 더한 것이다. 같은 이벤트의 이전 binding이 정리되지 않았거나 POST 결과가 미확인이면 새 binding의 POST를 막는다.

관리자 복구 job에는 요청 actor·원격 대상·소유 확인/중복 위험 확인 시각을 불변 요청 메타로 보존한다. 재시도는 실행 상태만 바꾸고 최초 요청의 확인 근거를 덮지 않는다. 재생성은 새 binding revision의 create job에 요청 근거를 기록하고, 이전 미확인 attempt의 해제 actor/time도 보존한다. 이는 네 테이블 안에서 §5의 관리자 확인 이력을 구체화한 것이며 별도 제공자 호출 성공을 의미하지 않는다.

## 4. 잠금과 전이

- 업무/finalizer: event row → settings `FOR SHARE` → binding → job.
- worker: claim transaction을 끝낸 뒤 event → settings SHARE → binding → job/attempt. claim 상태를 잠근 채 event/settings를 기다리지 않는다.
- 설정 중지: settings UPDATE → binding/job. event row를 역순으로 잠그지 않는다. 같은 transaction에서 enabled=false, revision 증가와 기존 binding cleanup 의도를 기록한다.
- 관리자 binding 복구도 event부터 잠근다. 예상 revision이 다르면 재조회하도록 거절한다.
- SHARE는 non-key enabled/revision UPDATE와 충돌한다. KEY SHARE로 대체하지 않는다.
- 공급자 HTTP 중 DB transaction/row lock을 유지하지 않는다. provider control·D04 rate limit 기록은 event/binding 잠금과 역순 잠금이 생기지 않는 별도 짧은 경계로 처리한다.

미래 최종 확정과 게시 enabled 조건이 맞으면 binding과 create job을 업무 transaction에 기록한다. 중복 finalizer는 같은 의미 키를 재사용한다. 미설정/잠정/지난 시작에는 새 게시 의도를 만들지 않는다. reschedule/cancel은 이전 binding의 desired를 absent로 바꾸고 이전 생성 job을 fence한다. terminal history와 attempt receipt는 지우지 않는다.

설정 중지와 확정은 settings 잠금으로 직렬화한다. 확정이 먼저면 중지가 그 binding을 정리하고, 중지가 먼저면 finalizer가 생성하지 않는다. 방장 양도/확정 충원/개인 취소는 Discord 수정 호출을 만들지 않는다.

## 5. HTTP와 복구

POST 직전에 durable attempt를 commit한다. crash/timeout/5xx/잘못된 성공 응답으로 결과를 모르면 reconcile로 이동하며 POST를 자동 반복하지 않는다. 명확한 비수락 400/401/403/404/429와 결과 불명확을 구분한다. GET과 idempotent 상태 정리는 최대 6회 재시도 후 관리 확인으로 남긴다.

HTTP 성공이 늦게 와 lease가 바뀌었어도 attempt receipt에 candidate ID를 보존한다. 현재 lease의 binding/설정을 직접 덮어쓰지 않는다. 현재 worker가 event→settings→binding 순서로 receipt를 소비하고, 오래된 생성 결과이면 cleanup을 예약한다. 이미 선택한 primary ID 외의 관찰된 ID도 이력에 보존하고 정리 대상으로 다룬다. unresolved POST가 있는데 목록에 0개라는 이유로 정리 완료나 재생성을 선언하지 않는다.

조정은 같은 guild·실제 bot creator·정확한 marker의 목록/단건을 검사한다. marker는 앱 관례이며 Discord의 서버 필터나 idempotency 기능이 아니다.

- 정확히 1개: 현재 binding에 충돌 없이 채택하고 현재 desired에 맞춘다.
- 0개/복수/marker 손상/조회 실패: bounded 조회 후 관리 확인. 자동 POST 금지.
- 명시적 재생성: current final·미래 시작·enabled/설정 revision·중복 위험 동의·기존 처리 lease 종료를 검사하고 새 revision/attempt를 만든다. 이전 불명확 attempt는 운영자 해제 이력을 남기되 늦은 receipt를 계속 수용한다.
- 명시적 채택/정리: Discord 이벤트 링크에서 guild/event ID만 추출하고 고정 Discord API로 조회한다. 같은 guild와 bot 소유, 다른 binding에 연결되지 않음을 확인한다. 자동 채택은 marker 또는 해당 binding의 저장된 attempt ID가 필요하다. marker가 손상된 수동 복구는 관리자가 Discord의 게임/시각을 확인하고 이 약속의 이벤트임을 명시적으로 확인한 경우에만 허용하며 actor·원격 ID·확인 이력을 저장한다. 타인/다른 봇의 이벤트는 수정하지 않는다.
- 정리: SCHEDULED→CANCELED, ACTIVE→COMPLETED. terminal 또는 알려진 ID의 확인된 삭제는 완료다. 상태 경합 오류는 GET 후 재판정한다. 과거 시작 시각으로 새 이벤트를 만들지 않는다.
- drift: 관리자 inspect에서 원격 제목/시각/링크의 불일치·삭제를 표시한다. 앱 일정/참가를 바꾸지 않는다. 복원은 현재 미래 SCHEDULED만 허용하고 삭제/terminal 재생성은 명시적 복구로만 한다.

401/global 429는 기존 bot provider control에 반영해 DM과 공유한다. D04의 403/404는 회원 DM readiness를 바꾸지 않는다. non-global 429는 settings의 D04 전용 다음 허용 시각으로 보수적으로 전체 이벤트 호출을 늦춰 같은 route/bucket의 다른 job도 즉시 재호출하지 않게 한다. DM은 이 로컬 제한으로 막지 않는다. 재시도 대기/설정 오류로 실제 HTTP를 하지 않은 poll은 전송 시도 예산을 소비하지 않는다.

## 6. 모듈·API와 소유 경계

공통 DTO·상태 타입은 Node import가 없는 `src/modules/discord-events/types.ts`에 둔다. DB/클라이언트/worker는 server 경계다. 새 dependency는 추가하지 않는다.

| 모듈 | API/책임 |
| --- | --- |
| `transitions.server.ts` | `recordFinalPublicationIntent(client,{eventId,proposalId})`, `recordPublicationCleanupIntent(client,{eventId,reason})`; HTTP/worker/service UI import 없음 |
| `service.ts` | `getEventPublication(actor,eventId)`, `getPublicationSettings(admin)`, `setPublicationEnabled({expectedRevision,enabled,exposureAcknowledged},context)`, `requestPublicationAction({bindingId,expectedRevision,action,remoteEventUrl?,duplicateRiskAcknowledged?,remoteOwnershipAcknowledged?},context)` |
| `storage.server.ts` | pool·transaction 및 binding의 event→settings→binding 잠금/조회 경계. 서비스와 worker가 공유하는 불변식만 소유 |
| `client.server.ts` | bot 신원, list/get/create External, patch 상태/복원; HTTP 분류·timeout/abort, 내부 자동 POST 재시도 없음 |
| `worker.server.ts` | `runDiscordEventSyncBatch({client,discord?,limit?,signal?})`; claim/attempt/receipt/reconcile/cleanup |
| `src/server/discord-events.functions.ts` | active member/admin, 입력/revision 검증, server-only loader, 한국어 오류와 기존 ok/value/message 반환 |
| `src/components/parties/discord-event-publication.tsx` | 상세 상태·현재 링크·조회 재시도; 기존 Card/Badge/Button |
| `src/routes/admin/discord-events.tsx` | 공개 범위 안내·활성화/중지·현재 상태·inspect/retry/adopt/recreate 복구 |

actor는 세션에서만 정하고 module에서도 활성 회원/관리자 권한을 검사한다. 일반 조회는 DB만 읽는다. admin inspect action은 조회 job을 기록하며 loader에서 공급자 HTTP를 호출하지 않는다. cleanup은 비활성화 뒤에도 가능하다.

설정 DTO에는 revision, enabled, 설정된 guild/public origin, 안전한 준비/오류 상태와 관리할 binding 목록만 넣는다. 일반 상세 DTO는 `not_configured/disabled/not_published/pending/published/cleaning_up/failed/needs_attention/missing/mismatch/ended`와 한국어 표시용 안전한 정보, 현재 binding의 유효 링크만 포함한다. 이전 proposal/cleanup 중인 이벤트 링크는 현재 약속 행동으로 표시하지 않는다. 원격 raw 응답·토큰·lease는 브라우저에 보내지 않는다.

worker는 기존 DM·Steam과 세 번째 독립 loop로 실행한다. 기본 batch 최대 5, HTTP timeout 5초, D04 내부 동시성 1, poll 15초를 기준으로 한다. once/abort를 같은 의존성 주입 구조에서 검증하며 느린 이벤트 호출 중에도 DM poll이 시작된다. 기존 worker 시험에 새 lane의 명시적 fixture를 추가한다.

## 7. 웹 수용 계약

웹 상세는 최종 확정과 Discord 게시 상태를 별도로 표시한다. 동기화 실패가 참가·시간 입력·동의·캘린더를 막지 않는다. 조회 실패는 게시 실패로 바꾸지 않고 재시도를 제공한다.

관리자는 서버 전체에 게임명·시각·웹 링크가 공개되며 앱 가입은 별개라는 안내를 확인해야 활성화할 수 있다. 중지의 cleanup 영향, 이전 정리 중 guild 교체 차단, 결과 불명확 상태와 중복 위험 확인을 명확히 보여 준다. 일반 회원/비회원의 직접 RPC는 거절한다. stale revision은 입력과 실패 이유를 보존하고 최신 상태로 돌아갈 방법을 제공한다.

공통 Dialog/Field/Button/Card/Badge와 토큰을 재사용한다. 360/390/430px와 PC에서 수평 넘침·키보드 focus/복귀·pending 중복 제출 차단·SSR/reload/client 이동을 확인한다. 캘린더/관리 화면을 Discord 버튼으로 대체하지 않는다.

## 8. 구현 lane과 직접 검증

1. 상태/서버 lane: schema/migration/types/storage/transitions/service, event hook 두 지점+공통 finalizer, 설정/권한/원자성 PG 시험. 다른 lane 소유 파일은 읽기만 한다.
2. transport/worker lane: client/worker/기존 worker entry, HTTP·attempt·lease·복구·공급자 제한·공정 실행 시험. 상태 lane과 SQL/DTO를 먼저 맞춘다.
3. 웹 lane: server functions/상세 공통 조합/admin route/탐색/생성 routeTree, 실제 PG/session E2E와 화면 증거. 기존 E2E DB helper를 사용한다.

실제 PG 시험은 finalization↔disable 양쪽 순서, create↔reschedule/cancel, 새 확정의 이전 정리 대기, lease 회수/늦은 receipt/중복 복구, 트랜잭션 실패 rollback을 포함한다. 외부 HTTP만 대역 처리하며 성공 제품 응답을 mock하지 않는다. marker 0/1/복수, 401/403/404/429/5xx, POST 수락 후 응답 유실, 원격 drift·삭제, 시작 뒤 재시도, ID 보존을 검증한다.

테스트 DB와 브라우저는 한 lane씩 사용한다. 이번 세션의 안전한 대상은 기존 데이터와 분리한 `[::1]:55433/game_schedule_test`다. IPv4 기존 DB와 실제 55432는 사용하지 않는다. 전체 기존 회귀·typecheck/lint/build/production SSR/client 경계/design 검사 후 독립 구현 verifier 최대 2라운드로 판정한다. D04b 실제 서버 검증 전에는 #36을 닫지 않는다.
