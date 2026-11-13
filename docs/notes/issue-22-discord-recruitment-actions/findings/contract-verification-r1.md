# D02a 구현 계약 독립 검증 R1

- 검증일: 2026-11-13
- 대상: `IMPLEMENTATION-CONTRACT.md`, `TEST-MATRIX.md`, 현재 D01/D02 경계 소스
- 판정: **FAIL** — 업무 규칙 재사용·stale card·실제 PG 시험의 방향은 맞지만, 안전한 guild ephemeral binding/페이지 갱신을 구현하는 데 필요한 D01 인터페이스 전이가 계약에 빠져 있어 구현자가 서로 다른 암묵적 경로를 만들 수 있다. D01a 최종 검증/머지 전에는 D02a 구현을 시작할 수 없다.

## 충족한 계약

| 기준 | 판정 | 직접 근거 |
| --- | --- | --- |
| AC1의 공통 업무 명령 사용 | 충족 | `src/modules/events/service.ts:74,91,92,107,119`의 create/join/close/accept-final/leave가 caller-owned `EventCommandContext.client`를 받아 같은 transaction에서 실행한다. 계약은 별도 Discord 업무 SQL을 금지한다. |
| AC2/AC3의 현재 상태·마지막 자리 검증 | 충족 | `lockedEvent(... FOR UPDATE)`와 `joinEvent`/`acceptFinalTime`의 정원·ready·proposal 확인이 존재한다. 계약은 Discord binding에 event/proposal/participation snapshot을 묶고 웹-Discord 실제 PG 경합 시험을 요구한다. |
| 예상 업무 오류의 원자성 | 충족 | `existingCommand`가 업무 시작 전에 `event_commands` placeholder를 만들므로, 계약이 `SAVEPOINT` 뒤 `EventError`만 rollback하고 failure receipt를 만드는 것은 필요하고 적절하다. `TEST-MATRIX.md`도 부분 row가 남지 않는 실제 PG 시험을 명시한다. |
| 웹 목록 회귀 방지·제한 조회 | 충족 | 현재 `listEvents`/`listMyEvents`는 무제한이고 웹 서버 함수가 이를 직접 호출한다. 계약은 Discord 전용 `listEventPage`만 4개로 제한하도록 구분한다. 게임 검색은 현재도 `LIMIT 20`이다. |
| 제공자/등록 경계 | 충족 | manifest 소유 command만 개별 변경, 기본 dry-run, injected fetch 시험, 실제 등록은 D02b로 분리하는 계약은 TDD와 일치한다. |

## FAIL — 보완이 필요한 결정

1. **handler에 source inbox/message context를 전달하는 인터페이스가 정의되지 않았다.** 현재 `InteractionCommand`에는 `actorMemberId`, `commandId`, `payload`, `client`만 있고 (`src/modules/discord/interactions.server.ts:19-24`), worker `execute`도 그 네 값만 handler에 전달한다 (`:330`). 따라서 `/약속` handler가 pending binding을 `source_inbox_id`에 묶을 방법도, pagination/component handler가 이미 알려진 `sourceMessageId`에 새 버튼을 묶을 방법도 없다. command ID 문자열을 다시 파싱하거나 별도 조회하는 방식은 계약의 원자성·소유권을 약화시킨다.

   계약에 `interactionInboxId`, `sourceKind`, `guildId`, `channelId`, `sourceMessageId`를 caller-owned immutable command context로 추가하고, `execute`의 `InboxJob` projection과 registry handler input까지 전달한다고 명시해야 한다. Component handler는 새 row를 원 source message에 즉시 결속하고, 최초 slash handler는 pending row를 `interactionInboxId`에 결속한다는 구분도 명시해야 한다.

2. **original-response PATCH의 성공 결과와 activation 순서의 타입/상태가 정의되지 않았다.** 현재 `InteractionWebhook.editOriginal`은 `ok/status/retryAfterMilliseconds`만 돌려주고 content string만 보내며 (`interactions.server.ts:337-351`), `deliver`는 곧바로 inbox를 delivered/completed로 만든다. 계약은 PATCH response의 message ID로 binding을 활성화한다고 하지만 `InteractionReceipt`, webhook result, `deliver`의 DB update와 crash-recovery query를 어떤 shape으로 바꿀지 정하지 않았다. 따라서 기존 interface로는 실제 message ID를 저장할 수 없다.

   계약에 (a) versioned receipt가 `content/embeds/components`와 pending binding activation metadata를 어떻게 식별하는지, (b) webhook result가 verified `messageId`를 반환하는지, (c) `messageId` 검증 뒤 **activation + inbox delivered/completed를 한 transaction으로** 수행하는지, (d) 그 transaction 전 crash 뒤 receipt만으로 같은 original PATCH와 activation을 재시도하는지를 type/state 수준으로 추가해야 한다. 그 뒤에만 `guild_component` admission의 `activated_at` 검사가 구현 가능하다.

3. **pagination의 이전 버튼 폐기 규칙이 없다.** 계약은 consumed 여부와 새 page binding을 언급하지만, component response가 original message를 바꿀 때 이전 page의 아직 미소비 binding을 언제/어떤 lease fence 아래 `consumed_at` 또는 expiry 처리하는지 없다. 현재 D01은 binding을 확인만 하고 consume하지 않는다 (`interactions.server.ts:323-325`). 이를 정하지 않으면 페이지 1에서 보였던 참가/마감 버튼이 페이지 2가 표시된 뒤에도 실행될 수 있다.

   각 successful component receipt가 original message에 대한 새 generation을 만들고, delivery completion transaction에서 같은 source message의 이전 active bindings를 retire한 뒤 새 generation만 activate한다고 정한다. 실패 receipt/failed command는 현재 message의 active buttons를 retire하지 않는다는 경계와, 같은 binding의 동시 click은 claim 한 건만 업무를 실행한다는 test도 추가한다.

4. **AC4의 canonical 링크 origin 규칙이 빠져 있다.** 계약은 최신 웹 링크를 요구하지만 생성 기준을 지정하지 않았다. 현재 notification boundary는 `BETTER_AUTH_URL`을 검증해 origin만 쓰고 request Host/payload 주소를 신뢰하지 않는다 (`src/modules/events/notifications.ts:5-24`, T07 TDD §link policy). D02도 같은 safe-origin helper 또는 동등한 HTTPS/HTTP origin 검증을 명시하고, 설정 부재 시 성공·실패 receipt에서 링크를 어떻게 생략/설정 안내할지 정해야 한다. request guild/channel/options로 URL을 만들면 안 된다.

## 확인한 범위 밖 및 다음 게이트

- D01 현재 source kind check는 `guild_command`, `dm_component`만 허용하고, type-3 guild component는 입구에서 거절한다 (`src/db/schema.ts:411`, `interactions.server.ts:229-233`). 계약의 additive migration/`guild_component` 방향은 맞지만 위 1–2의 interface/state 전이를 포함해야 한다.
- `leaveEvent`가 현재 participation ID를 다시 조회하므로 계약의 `expectedParticipationId` 추가는 필요하다. 해당 값은 `stablePayload`와 event lock 아래 비교 둘 다에 포함해야 한다.
- 실제 Discord API, D01 R2 결과, 실제 PG/HTTP 시험은 의도적으로 실행하지 않았다. 이 문서는 preimplementation 설계 판정이며 D02b의 제공자 검증을 대체하지 않는다.

## R2 통과 조건

위 네 항목을 `IMPLEMENTATION-CONTRACT.md`와 `TEST-MATRIX.md`에 명시하고, source-context/receipt-delivery type 변경·page generation retirement·safe origin의 실제 PG/HTTP 시험 항목을 추가한 뒤, D01a 독립 PASS 및 merge를 확인한다. 그 뒤 새 verifier가 수정된 계약을 재검토한다.
