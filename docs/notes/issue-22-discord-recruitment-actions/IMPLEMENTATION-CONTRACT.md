# D02a 구현 계약

> 사용자 재개 요청에 따른 v2 계약. 독립 v2 R1 PASS이며 이전 R1/R2 FAIL 기록은 보존한다. 앱 구현·실제 제공자 성공을 뜻하지 않는다.

- 작성: 2026-11-13
- 선행 조건: D01a 최종 독립 검증 및 머지. 이 문서는 구현 준비이며 D01b/D02b 실제 제공자 검증을 대신하지 않는다.
- 근거: PRD AC1–AC4, TDD, ADR-0001, API-RESEARCH.md 및 현재 event command의 caller PoolClient 지원.

## 사용자 동작

지정 서버에서 `/약속 목록`, `/약속 내일정`, `/약속 만들기`, `/약속 마감`을 제공한다. 응답은 본인만 보는 ephemeral이다. 만들기는 Steam 검색/선택, 주·월과 기준 날짜, 최소/최대 인원, 30분 배수 플레이 시간을 받는다. 기간·인원·수신 준비 등 최종 판단은 기존 웹과 동일한 업무 명령이 한다.

목록은 최신순 네 모집씩 표시하며 다음 페이지를 제공한다. 각 카드에는 현재 상태에 맞는 참가, 참가 취소, 방장 마감, 확정 빈자리의 ‘이 시간에 참가’ 버튼과 최신 웹 링크를 제공한다. 날짜는 KST로 명시하고 최종 확정 빈자리에는 시작·종료와 proposal ID를 묶는다. 전체 취소·재오픈·양도·기간/기한 변경은 웹 링크로 연결한다. 성공/실패 모두 사람이 읽을 한국어로 표시하며 예상 오류를 성공으로 바꾸지 않는다.

## 모듈과 트랜잭션 경계

- `src/modules/discord/commands/production.server.ts`를 composition root로 둔다. route/worker가 명령·purpose·autocomplete registry를 주입하며 D01 core는 D02를 import하지 않는다. handler에서 D01 타입은 type-only import한다.
- `InteractionCommand`에 immutable `interactionInboxId`, `sourceKind`, `guildId`, `channelId`, `sourceMessageId`, `actionBindingId`, `bindingPurpose`를 추가하고 InboxJob projection→execute→handler까지 명시적으로 전달한다. command ID 문자열을 역파싱해 context를 추론하지 않는다. 응답 카드용 binding은 새 응답을 소유한 interactionInboxId에 묶고, sourceMessageId는 클릭한 원 카드 권한 확인에만 사용한다.
- root slash command는 `약속` 하나다. component는 raw custom ID가 아니라 DB의 신뢰된 purpose로 dispatch한다. purpose는 `event.join.v1`, `event.leave.v1`, `event.close.v1`, `event.accept-final.v1`, `event.page.v1`이다.
- 기존 `createEvent`, `joinEvent`, `leaveEvent`, `closeEvent`, `acceptFinalTime`에 inbox가 소유한 동일 PoolClient를 전달한다. 업무 규칙을 Discord SQL로 복제하지 않는다. Discord HTTP는 업무 transaction 밖이다.
- component binding을 outer transaction에서 claim한 뒤 SAVEPOINT를 만들고 업무 명령을 실행한다. `EventError`는 SAVEPOINT까지 rollback한 뒤 실패 receipt로 바꾼다. 이를 통해 event_commands의 빈 result나 부분 업무 변경이 남지 않는다. 예상하지 않은 SQL/runtime 오류, receipt 검증 실패는 전체 transaction을 rollback한다.
- `leaveEvent`에 optional `expectedParticipationId`를 추가한다. 웹 기존 호출은 유지하고 Discord는 binding의 participation ID를 필수 전달한다. event lock 아래 현재 participation과 대조하고 idempotency payload에도 포함한다. 탈퇴 후 재참가한 사람에게 이전 카드가 작동하지 않는다.

## 신뢰된 component dispatch 경로 — v2 확정 선택

하나의 기준만 사용한다. Component inbox의 기존 `command_name`에 DB binding의 purpose를 저장한다. 별도 inbox purpose 컬럼이나 raw custom ID registry fallback은 만들지 않는다.

1. 신규 type3 수신은 서명·scope·active actor 검사를 한 뒤 `action_key=custom_id`인 binding을 같은 ACK transaction에서 읽는다. actionBindingId, purpose, normalized payload는 모두 DB row에서 가져온다. 클라이언트가 보낸 purpose/options를 동작 선택에 사용하지 않는다.
2. purpose는 non-null이며 주입된 component purpose allowlist/registry의 알려진 값이어야 한다. legacy NULL, 알 수 없는 값, 다른 source kind, 비활성/만료/소비된 binding은 HTTP403으로 거절하고 inbox를 만들지 않는다. Slash `약속` admission과 component purpose admission은 구분한다.
3. `command_name=purpose`, `action_binding_id=binding.id`, DB의 normalized payload를 inbox에 원자적으로 저장한다. Digest는 기존 actor/sourceKind/guild/channel/sourceMessage/payload에 저장한 purpose와 binding ID, 요청의 raw custom ID를 함께 포함한다. source scope는 요청 값과 검증된 binding 값이 같아야 한다.
4. 기존 동일 interaction ID의 재전달은 저장된 command_name/payload/action_binding_id와 현재 요청의 raw custom ID·actor·scope로 digest를 재계산한다. 같은 요청은 같은 ACK이며 expiry를 연장하지 않는다. 이미 소비한 binding을 다시 신규 접수하지 않는다. custom ID/actor/scope가 달라진 재전달은409이고 업무를 재실행하지 않는다. 이 재전달 경로의 ACK는 변경된 현재 binding을 승인하는 의미가 아니다.
5. Worker는 실행 전에 같은 transaction에서 current binding을 잠그고 ID·actor·source·message·만료/소비 상태와 `binding.purpose === inbox.command_name`을 대조한다. 현재 purpose가 null/unknown이거나 snapshot과 다르면 `invalid_binding`으로 종료하고 handler/업무 변경을 실행하지 않는다. Admission 뒤 purpose가 바뀐 경우도 여기서 차단한다.
6. 이 검사를 통과한 뒤에만 component registry의 `inbox.command_name`으로 handler를 선택한다. `InboxJob`에는 저장된 actionBindingId/commandName을 유지하고, handler의 immutable `bindingPurpose`는 검증한 commandName에서 명시적으로 만든다. Handler가 ID 문자열을 파싱하거나 별도 DB 연결로 purpose를 추론하지 않는다.
7. `InteractionCommand`는 sourceKind에 따라 구분한다. Guild slash는 actionBindingId/bindingPurpose가 null이고, guild/DM component는 두 값이 반드시 string이다. 공통 inbox ID·actor·scope·sourceMessageId·client는 유지한다. 각 adapter는 배정된 purpose와 source kind만 처리한다.

Migration의 binding purpose/source 컬럼은 기존 row를 위해 nullable로 추가하되 새 발행 경로는 필수 값을 쓴다. 기존 NULL row는 자동 승인/backfill하지 않는다. D01의 fixture DM 시험은 명시한 fixture purpose/allowlist로 갱신하고, production에만 필요한 숨은 우회는 추가하지 않는다. 기존 실제 알림·수신 확인 테이블은 이 interaction binding과 별개이므로 변경하지 않는다.

## binding과 응답 전달

새 additive migration만 사용한다. 적용한 D01 migration은 수정하지 않는다. binding에 nullable 호환 컬럼 `purpose`, `source_kind`, `guild_id`, `channel_id`, `source_inbox_id`, `activated_at`을 추가하고 inbox의 source check에 guild component를 허용한다. payload는 서버가 만든 `{v,eventId,participationId?,proposalId?,cursor?}`다. duplicate digest는 binding/custom ID도 포함한다.

Slash와 component 모두 기존 type5 + flags64 defer를 유지한다. Component 클릭도 원 카드를 수정하지 않고 새 ephemeral 응답을 만든다. 페이지 이동은 새 응답에 다음 페이지를 보여주며 이전 카드는 화면에 남아도 버튼은 아래 규칙대로 무효화한다. Type6/7 source-message update는 이번 범위에 추가하지 않는다. 따라서 클릭한 sourceMessageId를 새 카드 message ID로 재사용하지 않는다.

Guild ephemeral 카드의 새 response message ID는 handler 시점에 알 수 없다. 처음에는 pending binding을 `source_inbox_id`와 함께 만든다. webhook PATCH 성공 응답의 message ID를 받아 짧은 후속 transaction에서 현재 lease를 다시 확인하고 binding 활성화와 inbox delivery 완료를 함께 commit한다. HTTP 성공 직후 crash는 저장된 receipt로 같은 original message PATCH를 재시도한다. 업무 명령을 다시 실행하지 않는다. 첫 클릭으로 message ID를 등록하는 방식은 금지한다.

Webhook `editOriginal`의 성공 결과는 `{ ok: true, messageId: string }`이며 messageId는 Discord snowflake 형식인지 검사한다. 2xx여도 본문 파싱 실패나 ID 부재는 성공 완료로 바꾸지 않고 기존 bounded delivery retry를 적용한다. Receipt는 전달 메시지 외에 내부 `bindingTransition?: { activateBindingIds: readonly string[]; retireSource: boolean }`를 가진다. 이 metadata는 Discord body에 보내지 않는다. Activate 대상은 모두 현재 inbox를 source_inbox_id로 가진 pending binding인지 DB에서 검증한다.

Delivery 완료 transaction은 현재 inbox lease를 lock/CAS로 확인하고, 성공한 component receipt의 retireSource=true이면 클릭 원본 binding의 source_inbox_id에 속한 활성 binding을 consumed_at으로 retire한다. 이어 새 binding에 PATCH가 반환한 message_id/activated_at을 저장하고 inbox를 delivered/completed로 바꾼다. 이 세 변경은 함께 commit한다. Slash receipt는 retireSource=false다. 예상 업무 실패는 클릭한 binding의 단일 소비만 유지하고 retireSource=false로 나머지 원 카드 버튼을 유지한다. 새 실패 안내의 버튼이 필요하면 그 응답 ID에 독립적으로 활성화한다. 동일 binding 동시 클릭은 업무 transaction에서 원자적 claim 한 건만 성공하며, 페이지 이동 뒤 이전 버튼의 대기 inbox도 worker 재검사에서 거절한다. 서로 다른 action이 응답 전 경합하는 경우에도 업무 서버 lock/현재 상태 검사가 최종 판단한다.

이미 receipt가 저장된 job은 business를 다시 실행하지 않는다. Active actor·scope·live lease는 확인하지만, 해당 업무가 이미 소비한 source binding의 consumed/expiry 검사를 다시 적용해 자신의 응답 복구를 막지 않는다. Mutable binding 검사는 receipt가 없는 새 business 실행 직전에 적용한다. 이 순서는 consume 후 crash/재전달 시험으로 입증한다.

HTTP 성공 뒤 DB commit 전 crash는 원 receipt와 activateBindingIds를 재사용해 해당 interaction의 동일 @original을 PATCH한다. 이미 delivery 완료한 inbox는 다시 claim하지 않는다. Lease가 교체된 worker는 source retirement/activation/delivery 상태를 변경하지 못한다.

Guild component는 활성화된 binding만 받으며 actor, 지정 guild, channel, message, purpose, expiry, consumed 여부를 입구와 worker에서 재검사한다. DM binding의 기존 수신자 제한도 유지한다. 표시 뒤 권한/참가/현재 proposal이 바뀌면 업무 서버에서 거절한다.

## 구조화 receipt

receipt는 기존 text 저장소에 version 1 JSON으로 보관한다. 허용하는 전달 필드는 `version`, `content`, 제한된 `embeds`, legacy action-row `components`이며 내부 bindingTransition은 위의 고정 형태로만 허용한다. 저장 전과 전송 전에 구조·길이·개수를 검증한다. 전송은 JSON 문자열을 content로 넣지 않고 검증한 필드를 실제 Discord body로 변환하며 `allowed_mentions.parse=[]`를 강제한다.

새 카드의 action binding은 발행 시점부터15분 유효하며, 만료 시 `/약속 목록`으로 새로 조회하도록 카드에 안내한다. Interaction 응답 토큰의15분 한도와 binding의 만료 시점은 각각 검사하며 서로 연장하지 않는다.

페이지당 카드 네 개와 pagination row 하나로 최대 5 rows를 지킨다. embed 10개, row당 button 5개, custom ID 100자, content/embed 총량 등 공식 API 제한을 validator에 반영한다. D01의 기존 단순 receipt 시험은 해당 버전형 응답으로 이행한다. 이미 저장된 이전 receipt가 있다면 명시적으로 안전한 실패 응답으로 다루며 무검증 JSON을 보내지 않는다.

## 제한된 조회와 자동완성

- caller-client 기반 `listEventPage`를 추가하고 페이지당 4개, `(created_at DESC,id DESC)` cursor, `all | mine | host-closeable` 모드를 사용한다. 현재 actorParticipationId를 함께 반환한다.
- 기존 웹의 전체 목록 반환 동작을 4개로 축소하지 않는다. 필요한 조회 구성만 공유한다.
- 게임 검색은 기존 20개 제한 SQL을 caller-client 함수로 분리하고 웹 wrapper도 재사용한다. Steam API를 자동완성마다 호출하지 않는다.
- autocomplete는 D01의 동일 ACK deadline/transaction/client 안에서 실행하고 choices 최대20개, inbox/binding/업무 변경 없이 반환한다. 지연/DB 실패도 D01 시간 한도와 안전한 응답 규칙을 따른다.

## Canonical 웹 링크

`src/modules/events/notifications.ts`의 현재 정책과 동일하게 서버 설정 `BETTER_AUTH_URL`을 URL로 파싱하고 http/https 및 username/password 부재를 검사한 뒤 origin만 사용한다. path는 서버가 정한 `/parties/:id` 등이며 ID는 encodeURIComponent로 넣는다. request Host, Discord options/payload의 URL, guild/channel 문자열을 origin으로 쓰지 않는다. 설정이 없거나 잘못되면 링크를 생략하고 “웹 주소 설정이 필요해요.”를 표시하며 이미 완료한 업무를 실패로 되돌리지 않는다. HTTP 허용은 기존 localhost 개발 정책을 유지한 것이며 b의 실제 외부 주소는 HTTPS다.

## 명령 등록 CLI

manifest가 관리하는 root guild command만 개별 POST/PATCH한다. 기본은 로컬 manifest/diff 검토이고 `--apply`에서만 변경한다. 기존 command 조회가 필요한 preview와 apply 모두 설정을 명확히 구분한다. 삭제는 명시한 과거 managed-name allowlist의 일치 ID에만 개별 DELETE한다. bulk PUT/전체 삭제, 타 명령 삭제, worker 시작 시 자동 등록은 금지한다. D02a 시험은 injected fetch만 사용하며 실제 앱·서버 등록은 b에서 수행한다.

## 완료 기준

TEST-MATRIX.md의 실제 PG·HTTP 대역 검증, 기존 웹 회귀, 타입·lint·build·production 검사, 독립 verifier PASS, 이슈 #22를 Refs로 연결한 PR/CI가 필요하다. D02b는 실제 시험 서버/HTTPS에서 검증하기 전 미완료로 남긴다. 새 패키지는 추가하지 않는다.

## Discord option wire format verification

The Steam title-search option uses Discord STRING(type3), not INTEGER(type4): numeric options cannot carry an arbitrary game-title prefix through client validation. Autocomplete returns string app IDs; the command adapter validates a selected value as a positive safe integer before calling the unchanged domain command. Required options precede optional options. This is a transport correction within the accepted game search/selection requirement, not a new product decision. Official reference checked2026-11-13: https://docs.discord.com/developers/interactions/application-commands .
