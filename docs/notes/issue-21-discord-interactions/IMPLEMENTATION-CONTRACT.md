# D01a 실행 계약 — 2026-11-13

기존 PRD/TDD/Accepted ADR-0001을 구체화한다. 제품 명령은 D02/D03에서 등록하며 실제 제공자 시험은 D01b다. 새로운 패키지는 추가하지 않는다.

## 현재 근거

main `612b12f`에서 기존 업무 명령은 caller-owned `PoolClient`를 받는다. event 행을 먼저 잠그고 업무 결과/알림을 원자 저장한다. 기존 worker는 claim을 commit한 뒤 외부 HTTP를 실행한다. 새 HTTP route는 auth route의 server-only 경계를 따른다. Discord actor는 cookie가 아니라 검증된 subject와 active member로 대응한다.

## 구현 선택

- Node 내장 crypto의 Ed25519 검증과 AES-256-GCM을 사용한다. 서명 대상은 timestamp 문자열 + 원문 bytes이며 JSON parsing보다 먼저 검증한다. 잘못된 hex/서명, 5분 밖 timestamp, 과도한 body(64KiB), 잘못된 app/type는 거절한다. 토큰은 32byte base64 서버 키로 암호화하고 AAD에 app/interaction ID를 묶는다. raw request/token을 로그·DTO·receipt에 남기지 않는다.
- 환경 설정: DISCORD_APPLICATION_ID, DISCORD_PUBLIC_KEY, DISCORD_GUILD_ID, DISCORD_COMMAND_CHANNEL_ID, DISCORD_INTERACTION_ENCRYPTION_KEY. 미설정에서는 fail closed. production registry는 비어 있으며 임의 명령을 시험용으로 등록하지 않는다.
- PING은 검증 후 PONG. autocomplete는 별도 read-only registry로 제한된 조회 또는 빈 choices를 반환하고 inbox/business mutation을 하지 않는다. 일반 명령/DM component는 guild/channel/active member 또는 발행된 recipient/action binding을 검증한다. DM binding에는 member, action key, normalized payload, expiry, 필요한 message ID가 있으며 D03가 발행/무효화한다. custom_id는 추측 불가능한 ID이고 client payload로 업무 대상을 바꾸지 않는다.
- additive 0012 migration으로 inbox와 action binding을 추가하고, 적용 후 확인한 worker 재검증 요건에 따라 0013으로 source_message_id를 추가한다. inbox unique(app,interaction), actor, source scope, normalized command/payload digest, encrypted token/expiry, pending/leased/retry/completed/expired/failed state, lease fencing, bounded attempts, next attempt, immutable business receipt, delivery status를 보존한다. 기존 migration은 수정하지 않는다.
- 접수는 pool connection/SQL/lock 대기를 포함해 3초보다 작은 전체 예산을 적용한다. 실패한 transaction은 rollback하고 성공 ACK를 보내지 않는다. 미완료 비동기 DB 작업이 응답 후 commit하지 않도록 한다. 동일 ID/digest는 같은 ACK, 변조된 digest/actor는 거절한다. digest는 정규화한 업무 payload와 actor/scope를 포함하며 raw token이나 JSON key 순서에 의존하지 않는다. token hard expiry는 interaction 생성 시각 기준 최대 15분이며 replay가 연장하지 못한다.
- inbox claim은 짧은 transaction에서 SKIP LOCKED, 60초 lease, batch 최대 5로 수행한다. 업무 transaction에서는 actor/현재 scope/action binding/expiry를 다시 검사하되 inbox를 먼저 잠근 채 event 명령을 호출하지 않는다. 기존 event-first 명령을 caller transaction으로 호출하고 마지막 inbox lease CAS 실패 시 전체 rollback한다. stale worker는 새 결과를 덮지 못한다.
- receipt가 있으면 업무를 다시 호출하지 않는다. HTTP는 commit 후 edit-original PATCH로만 실행하며 allowed_mentions를 비워 임의 멘션을 막는다. 호출 timeout은 lease보다 짧게, 최대 6회/expiry 이내 retry로 제한한다. 만료 전후 업무 실행 여부와 delivery failure를 분리한다. 성공/만료 때 ciphertext를 지우고 정기 만료 청소는 registry가 비어 있어도 동작한다.
- webhook token 인증은 bot token 인증과 구분한다. webhook 401/404가 기존 봇 전역 인증을 중지시키지 않게 한다. interaction webhook은 bot global rate limit과 분리하며 429는 webhook 작업의 retry_after/cooldown으로 처리한다. 기존 bot provider control을 변경하지 않는다. 원문 provider 응답/URL(token 포함)을 로그로 출력하지 않는다.
- inbox loop는 DM/Steam/예약 이벤트와 독립 실행, 주기 1초를 기본으로 한다. once/abort는 기존 runtime 계약을 유지하고 종료 시 진행 중 HTTP를 취소한다.

## 검증과 소유

구현 executor가 route/module/schema/migration/worker 및 관련 tests를 소유한다. main이 정본 문서·상태·git을 소유하고 별도 verifier가 검증한다. 실제 DB는 이전에 초기화 허용된 `game-schedule-t13-isolated-test`의 `[::1]:55433/game_schedule_test`만 사용한다. 실제 55432와 IPv4 55433은 제외한다.

서명 fixture와 실제 PG로 변조/만료/위치/회원/DM 수신자 거절, 중복과 다른 payload, bounded ACK 및 lock timeout rollback, lease 회수/경합/fencing, 실제 업무 명령+receipt 원자성, 응답 재시도 시 업무 1회, 암호문/AAD/만료 청소, worker 독립/abort를 관찰한다. HTTP route를 실제 서버에서도 호출하고 client bundle/server boundary를 확인한다. 기존 전체 회귀/타입/린트/build/production 검증을 유지한다. 실제 Discord 요청 없이 D01b를 완료로 표시하지 않는다.
