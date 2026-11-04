# TDD — 저장형 DM 발송 작업자

- **작업**: issue-6-notification-worker
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-6-notification-worker` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md) · [ADR-0003](ADR-0003-delivery-consent-generation.md)

## 1. 개요 / 범위 (Overview)

알림 테이블·트랜잭션 참여 enqueue 계약, 작업자 점유·임대·재시도, 수신 실패 표시·운영 로그.

## 2. 기술 목표 (Goals)

- DB outbox와 별도 작업자로 알림을 보존한다. 발송 유효성은 사건 종류별로 검사하고 HTTP는 DB 트랜잭션 밖에서 수행한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #1, #4, #5. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

업무 tx → 의미 키 유일 outbox → due claim/lease → 현재 대상/유효성 검사 → Discord → lease token 조건 결과 저장.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/notifications/service.ts` | enqueue·lease·수신 준비 재평가·제공자 제어·실패 조회 | caller transaction 참여, HTTP 밖 TX |
| `src/modules/notifications/discord-client.ts` | Discord HTTP·8초 제한·nonce·중단 신호 | 직접 확인 DM과 worker 공유 |
| `src/worker/index.ts`, `steam-loop.ts` | 독립 polling·동시 once·기본 루프의 중단 | 실제 orchestration과 외부 작업 경계 분리 |
| `src/cli/notifications.ts` | credential 차단 해제·유효 작업 재큐잉 | global429 제한 시각 유지 |
| `src/server/notifications.functions.ts`, `src/routes/settings.tsx` | 활성 회원 본인의 안전한 실패 코드/시각 안내 | 서버 경계와 기존 수신 준비 상태 유지 |
| `src/modules/games/service.ts`, `steam.ts` | 기존 동기화에 중단 신호 전달 | Steam 지연이 알림 polling을 막지 않음 |
| `drizzle/0005_notification_outbox.sql` | outbox·provider control·의미 키/만기 index | schema 및 0005 snapshot과 일치 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

revision은 T04의 delivery generation을 뜻한다. 별도 Discord 계정 재연결은 없다. 같은 회원의 실제 Discord subject는 T03 인증 신원에서 조회하고, 동의 세대가 바뀌면 현재 확인 시각을 다시 평가한다.

15초 polling, lease 60초를 기본으로 한다. 한 전달 cycle은 createDM부터 createMessage까지 하나의 AbortController와 전체 8초 deadline을 공유한다. `delivery_cycle_count`는 첫 외부 HTTP 직전에 증가하며 최대 6 cycle(최초 1회 + 재시도 5회)이다. 준비 검사만 수행한 경우에는 증가하지 않는다. 429 응답도 실제 시작한 cycle에 포함한다.

outbox의 최소 필드는 id/kind/payload_version/payload/semantic_key/recipient_key, resolved_recipient_member_id/resolved_delivery_generation, scheduled_at/next_attempt_at/expires_at, state, lease_token/lease_expires_at, delivery_cycle_count/first_attempted_at/last_attempted_at/sent_at, 안전한 failure code와 최종 message/channel ID다. `UNIQUE(kind, semantic_key, recipient_key)`로 중복 예약을 막는다. payload에는 사건 ID 같은 검증 입력만 두고 bot token·DM 본문·원문 확인 token·Discord ID를 저장하지 않는다.

상태는 scheduled, leased, retry_wait, paused_readiness, paused_provider, blocked_unsupported_kind, delivered, failed_terminal, cancelled로 구분한다. 만료되거나 사건이 무효면 cancelled, 한도 초과·403·50007은 failed_terminal이다. 401은 provider 전체 중단과 paused_provider를 기록한다. 알 수 없는 kind/version은 blocked_unsupported_kind로 격리하며 전송하지 않는다. 운영자 재큐잉도 지원 kind/version·현재 유효성·기한을 통과한 작업만 대상으로 한다.

provider control은 Discord 한 행의 global_rate_limited_until/credential_blocked_at/block_reason을 공유한다. global 429의 제한 시각은 기존보다 짧아지지 않게 저장한다. worker와 T04 직접 DM 모두 같은 gateway에서 이를 확인하고 제한 중에는 외부 호출하지 않는다. 401은 자격 증명을 고친 뒤 운영자 CLI가 명시적으로 해제하기 전까지 중단한다. 403/50007은 대상별 실패라 다른 회원을 전역 차단하지 않는다. 대기 중 기한이 지나면 재개하지 않는다.

## 7. API / 상호작용 (API & Interaction)

다중 작업자는 SKIP LOCKED로 소량 점유한다. Steam 동기화 한 페이지/HTTP 대기가 due DM polling을 막지 않도록 분리 실행한다. 실패 로그에 토큰·DM 개인내용을 남기지 않는다.

[ADR-0003](ADR-0003-delivery-consent-generation.md)에 따라 다음 경계를 유지한다.

- enqueue는 호출자의 업무 트랜잭션 `PoolClient`를 받고 같은 client로 `ON CONFLICT DO NOTHING`을 수행한다. 내부에서 별도 pool/transaction을 열지 않는다. 현재 recipient의 member/revision snapshot을 필수 입력으로 받아 resolved 필드를 초기화한다.
- `NotificationKindHandler`는 kind/version과 recipient_key를 해석해 `{status:'send', recipientMemberId, content}`, cancel(reason), defer(reason) 중 하나를 반환한다. DB 조회만 하고 외부 HTTP나 상태 변경을 수행하지 않는다. T06 production registry는 비어 있으며 테스트 전용 handler만 fixture에서 주입한다. 실제 모집/제안/양도 handler는 해당 이슈에서 등록한다.
- recipient_key는 `member:<id>`, `current-host:<eventId>`처럼 handler가 소유하는 이름이다. 별도의 recipient_mode를 중복 저장하지 않는다. 공통 runner는 handler가 반환한 실제 member의 active/현재 ready preference을 확인한다. 취소 당시 snapshot 대상은 T07이 각 member key로 예약한다.
- 매 cycle handler를 다시 호출한다. 같은 member의 revision만 바뀌면 현재 revision의 `confirmedAt <= scheduledAt`일 때만 새 대상으로 진행한다. 아직 미확인일 때는 paused_readiness, 예정 시각 뒤에 확인됐으면 `state=cancelled, failure_code=missed_after_reconfirmation`로 종료하며 재큐잉하지 않는다. worker가 늦게 실행됐다는 이유로 `scheduledAt > now`를 요구하지 않는다. 다른 member를 반환하는 동적 resolver의 변경은 이전 member의 revision 조건을 적용하지 않고 새 ready preference과 해당 handler의 유효성·늦은 발송 규칙으로 판단한다. 모든 경우 expiresAt > now가 필요하다.
- nonce는 `sha256(jobId + ':' + resolvedMemberId + ':' + deliveryGeneration)`의 base64url 앞 25자로 만들고 enforce_nonce를 사용한다. 같은 대상/revision 재시도에서 동일하고 대상 변경 시 달라진다. 몇 분의 중복 완화이며 영구 exactly-once 보장이 아니다.

worker 한 batch의 순서는 다음과 같다.

각 polling은 due 점유 전에 수신 준비 재평가를 소량 수행한다. 주체는 runner이며 T04 확인 요청이 outbox를 직접 변경하지 않는다. scheduled/retry_wait/paused_readiness 중 아직 끝나지 않은 작업을 SKIP LOCKED로 잠그고 현재 handler·기한·member/preference을 조회한다. 미래 작업도 검사해 revision 변경·동의/확인 해제 시 paused_readiness으로 전환한다. paused_readiness에서 현재 대상이 ready이고 위 확인 시각 조건과 사건 유효성을 통과하면 같은 트랜잭션에서 resolved member/revision과 상태를 갱신한다. 아직 예정 시각 전이면 scheduled(next_attempt_at=scheduled_at), 이미 due면 retry_wait(next_attempt_at=now)다. 여러 runner가 재평가해도 잠금과 현재 상태/revision 조건으로 이 전이가 한 번만 반영된다. 미확인이면 그대로 보류하고, 사건/기한 무효 또는 예정 시각 뒤 확인은 cancelled로 종료한다. 동적 수신자가 달라졌을 때는 해당 handler의 규칙을 적용한다. 재평가 중에는 cycle을 증가시키거나 HTTP를 호출하지 않는다. 종류별 defer는 retry_wait로 두고 다음 polling 이후 재검사하며 기한을 넘기지 않는다.

1. due 또는 만료 lease를 `FOR UPDATE SKIP LOCKED`로 소량 점유한다. 새 lease token과 60초 만료를 저장하고 커밋한다.
2. 짧은 트랜잭션에서 현재 lease 소유권·만료, provider control, 사건 기한, handler 결과, 현재 회원/binding을 검사한다. 허용된 실제 대상/revision과 cycle 증가를 lease token 조건으로 함께 저장하고 커밋한다.
3. DB 트랜잭션 밖에서 8초 deadline의 Discord 전달을 수행한다. 전역 429는 retry_after 이후로, 일시 네트워크/5xx는 제한된 backoff로 재시도하되 expiresAt과 cycle 한도를 넘기지 않는다.
4. 결과는 같은 lease token·leased 상태·유효 lease인 경우에만 저장한다. 만료 lease를 다른 작업자가 회수한 뒤 이전 작업자가 반환한 결과는 무시한다. 재시작 후 새 token으로 회수해 같은 검사를 다시 수행한다. 외부 수락 후 DB 저장 전 종료는 중복 가능성이 남는다.

notification polling과 Steam 한 페이지 동기화는 별도 비중첩 async loop로 실행한다. `--once`도 due 알림 batch와 due Steam 한 페이지를 함께 시작한다. 한 루프의 HTTP await가 다른 루프를 기다리게 만들지 않는다. 두 루프는 DB connection을 따로 얻으며 종료 신호에서 새 점유를 중지하고 진행 중 작업을 제한 시간 내 정리한다.

T04 확인 DM은 hash-only challenge와 즉시 직접 전송을 유지하며 동일 gateway의 timeout·오류·provider control만 재사용한다. 웹에는 활성 회원 본인의 최근 전송 실패 code/시각/설정 확인 안내만 제공한다. payload·원문 메시지·Discord ID를 반환하지 않는다. CLI의 provider 해제·격리 작업 재큐잉 명령과 실행 조건은 구현 후 개발 안내에 기록한다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG 중복 예약/두 작업자/lease 만료 복구/롤백, 제어 HTTP 429·timeout·blocked 및 느린 Steam과 due DM 1분 내 시도, 동의 철회 후 재확인 후 유효 미래 알림을 검사한다.

fixture handler만 주입하고 실제 PG·실제 runner·제어 Discord HTTP를 사용한다. 서로 다른 worker의 단일 점유, 만료 lease 회수와 이전 token 결과 거부, 열린 DB 트랜잭션 없이 HTTP 실행, 6 cycle 한도, cycle 전체 8초 제한, nonce의 대상별 안정성을 검사한다. global 429/401이 T04 직접 DM에도 적용되고 50007은 다른 회원을 막지 않는지 확인한다. 새 revision의 확인 시각이 예정 시각 전/후인 경우와 같은 key를 다른 member로 해석하는 경우를 나눠 검사한다. unknown kind/version은 실제 외부 호출 0회를 확인한다. Steam fetch promise를 멈춘 상태에서도 due DM의 first_attempted_at - scheduled_at이 제어된 정상 조건에서 1분 이내인지 측정한다. 웹 실패 표시는 fixture job으로 실제 서버 함수/화면까지 검증하며 제품용 가짜 kind나 테스트 endpoint는 만들지 않는다.

동의 철회 후 재확인 회귀는 실제 runner 재평가를 호출해 확인 전 paused_readiness → 예정 시각 전 확인 → 새 revision으로 한 번의 상태 전이와 제어된 한 번의 발송을 검사한다. 예정 시각 뒤 확인은 cancelled(missed_after_reconfirmation)와 외부 HTTP 0회를 확인한다. 예정 시각 전 확인했지만 worker가 늦게 실행된 경우는 유효 기한 안에서 정상 처리해야 한다.

- PRD AC1–AC5 → 아래 TASKS의 T06 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 모집·제안·양도별 유효성 구현 전체, 리마인더 일정 계산.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
