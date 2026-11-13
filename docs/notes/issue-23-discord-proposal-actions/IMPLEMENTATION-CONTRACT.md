# D03a 구현 계약

- 상태: 2026-11-13 별도 계획 verifier R1 PASS. D02a는 PR #49/main422dd9f로 병합됐다.
- 근거: PRD AC1–AC4, ADR-0001, T09의 Accepted ADR-0002, API-RESEARCH.md.
- D02 기준 소스: main422dd9f, PR #49. 실제 제공자 성공은 아직 아니다.
- 기존 Accepted ADR 본문, T09의 기한 이후 명시적 재조율 정책, D02의 기본 strict binding 정책은 유지한다.

## 사용자 동작

현재 제안의 DM에 게임명, 한국 날짜·요일·시작/종료·플레이 시간·응답 기한과 한국 시간 표기, 동의/어려워요 버튼, 웹 응답 링크를 제공한다. 동의/거절은 기존 answerProposal을 호출하고 웹과 같은 상태를 저장한다. 시간 블록 편집은 웹에서 한다.

D03 버튼은 최초 안내에 한 번 답하는 진입점이다. 소비했거나 만료된 버튼을 같은 수신자가 다시 누르면 mutation 없이 이미 저장한 응답/최종 확정/종료·변경/기한 초과 상태와 웹 링크를 안내한다. 이미 동의한 뒤 재조율하거나, 전달된 DM의 원래 기한 이후 연장된 기한에 답하려면 웹을 사용한다. 새로운 현재 제안에 이전 버튼을 자동 대입하지 않는다.

T09의 기한 정책을 바꾸지 않는다. agree/final은 기한과 시작 이전이어야 하고, 웹의 명시적 reject는 그 이후에도 재조율할 수 있다. 만료된 DM capability는 조회 안내만 허용한다. 이는 웹 업무 명령의 거절 가능성을 축소하는 변경이 아니다.

## 모듈 경계

- events/notifications.ts의 proposal-request.v1 resolver가 현재 제안의 표시 내용과 두 action descriptor를 만든다. resolve는 읽기만 하며 reevaluateReadiness 호출에서 binding을 생성하지 않는다.
- NotificationHandler의 send 결과에 optional actions를 추가한다. Descriptor는 purpose, label, style, versioned payload, expiresAt을 담는다. custom ID와 수신 generation은 worker가 확정한다.
- notifications/service.ts는 기존 prepare/outbox lease 흐름에서 pending bindings를 준비하고 HTTP 밖/안 경계를 유지한다.
- discord/action-bindings.server.ts는 outbox pending binding 재사용·활성화 SQL을 맡는다. 업무 명령을 import하지 않는다. 기존 interaction delivery의 source retirement는 inbox/outbox owner를 구분하는 CTE로 확장한다.
- discord/commands/proposal-actions.server.ts(예정)는 fresh/status handler를 제공하고, D02 production composition root가 두 purpose와 status policy를 주입한다. Core가 제품 adapter를 역참조하지 않는다.
- 공유 component 타입은 현재 D02 타입을 type-only로 재사용한다. enqueueNotification이나 기존 event 모듈을 불필요하게 옮기지 않는다. 새 패키지는 추가하지 않는다.

## Migration0015

기존 applied migration은 변경하지 않는다.

- action bindings에 nullable source_outbox_id UUID FK(notification_outbox.id, DELETE CASCADE).
- source_outbox_id가 있는 row의 (source_outbox_id,purpose) partial unique index.
- 두 owner를 동시에 지정하지 못하는 CHECK(num_nonnulls(source_inbox_id,source_outbox_id)<=1). 기존 owner 없는 호환 row는 보존한다.
- interaction inbox에 component_mode text NOT NULL DEFAULT 'action', CHECK(action|status). Slash에서는 사용하지 않는다. 과거 queued component는 action으로 해석해 기존 동작을 보존한다.

새 D03 binding은 outbox owner 하나, dm_component source, member/purpose/versioned payload를 필수로 쓴다. Guild는 null이고 channel/message는 성공 delivery 때만 기록한다. Payload는 immutable eventId/proposalId/participationId/deliveryGeneration/v1이며 action은 DB purpose인 proposal.agree.v1 또는 proposal.reject.v1으로 결정한다.

## Pending 발행과 알림 완료

prepare의 현재 outbox lock/lease transaction 안에서 handler resolve, recipient readiness/generation을 확인한 뒤 두 descriptor를 검증한다. 고정 opaque UUID custom ID를 발행하고 outbox/purpose별 pending row를 생성하거나 같은 actor/payload snapshot의 row를 재사용한다. 다른 snapshot으로 같은 key를 덮어쓰지 않는다.

Expiry는 min(current proposal deadline, startsAt, outbox expiresAt)이다. 같은 제안·참가·generation의 아직 pending인 row만 현재 기한에 맞춰 expiry를 갱신할 수 있다. 이는 host의 기한 변경을 반영하며 action key/payload/actor는 바꾸지 않는다. 이미 활성화된 전달 DM의 expiry는 늘리지 않는다. 만료 pending row가 unique index를 막아 재시도를 영구 실패시키지 않는 회귀를 포함한다.

DiscordClient.sendMessage는 optional legacy action rows를 받아 JSON에 넣고 mentions=[]와 기존 nonce를 유지한다. HTTP는 transaction 밖이다. 결과 message/channel ID는 snowflake 형식으로 검사한다. ID가 없거나 잘못된2xx는 성공 활성화로 취급하지 않는다.

성공 완료는 짧은 transaction에서 현재 recipient/generation을 확인하고, 같은 outbox의 id+lease+leased+unexpired 조건을 잠근 뒤 owned pending bindings의 message/channel/activated_at과 outbox delivered/final IDs를 원자적으로 commit한다. 반납·교체된 lease는 활성화/완료를 할 수 없다. 기한·대상·generation이 바뀌어 유효하지 않으면 bindings를 활성화하지 않고 안전한 취소/재평가 상태로 마친다.

Consent row를 잠그는 경우에는 completion에서 preference→outbox→pending binding 순서를 사용한다. Revoke와의 lock 역전을 만들지 않는다. prepare의 resolver/readiness 조회에 새로운 preference write lock을 끼워 넣지 않는다. Pending binding은 활성화 전 클릭할 수 없으므로 completion과 click의 같은 row 경합을 만들지 않는다. 세부 lock 순서는 구현 전 현재 revoke/domain SQL과 검증자가 대조한다.

HTTP 성공 뒤 DB commit 전 crash는 같은 custom IDs와 nonce로 재시도한다. 외부 nonce 중복 방지는 최근 몇 분에 한정되므로 메시지 exactly-once를 주장하지 않는다. 다른 message ID의 중복 DM이 남더라도 활성화된 source ID 외의 클릭은 거절한다. 실제 provider 한계는 D03b에서 기록한다.

## Fresh와 status 처리의 분리

D02의 기본값은 변경하지 않는다. consumed/expired binding은 계속 거절한다. D03 두 purpose에만 명시적으로 주입한 status policy/registry를 허용한다. Raw custom_id나 클라이언트 payload가 이 policy를 선택할 수 없다.

입구에서 activated binding, actor, purpose, dm source, outbox owner, 정확한 source message/channel을 검사한다. Live/unconsumed는 component_mode=action, consumed 또는 expired이고 D03 status policy에 속하면 component_mode=status를 저장한다. 기존 duplicate digest는 사용자 입력·binding/purpose를 계속 검증하고 새 mode는 DB가 정한 서버 실행 metadata이다. 정확한 중복은 저장된 mode/ACK를 유지한다.

Worker는 같은 binding을 잠가 identity/purpose/source를 재검사한다. 저장된 status는 action으로 올리지 않는다. 저장된 action이 처리 전 소비·만료되면 D03 policy에서만 status로 낮춘다. D02는 그대로 invalid_binding이다. Unknown purpose, wrong actor/message/channel, 미활성 row는 status 경로로 우회하지 못한다.

Action은 현재와 같이 outer transaction에서 binding을 한 번 claim하고 fresh adapter를 호출한다. Status는 별도 status registry의 읽기 handler만 호출하고 binding을 다시 claim하거나 answerProposal을 호출하지 않는다. Status receipt에는 action components와 bindingTransition을 허용하지 않는다. Inbox receipt/전달 상태 외에 event_commands, proposals/responses/rounds/outbox/domain 변경이 없음을 시험한다.

Fresh/status 모두 현재 active actor, 동일한 현재 participation, 원래 proposal identity와 delivery consent generation을 검사한다. 이미 떠났거나 generation이 바뀐 경우에는 이전 알림을 사용할 수 없다는 일반 안내만 반환하고 새로운 제안 내용을 대입하지 않는다.

## 공통 업무 명령과 잠금

Fresh action은 같은 caller PoolClient와 SAVEPOINT를 사용한다. EventError는 savepoint rollback 후 한국어 실패 receipt로 저장하고, 예상하지 않은 오류는 binding claim·업무·receipt 전체를 rollback한다.

현재 event lock 순서를 보존하면서 consent generation을 원자적으로 검사하기 위해 ProposalAnswerInput에 optional expectedDeliveryGeneration을 추가한다. Discord adapter는 필수로 전달하고 웹은 생략한다. answerProposal의 event lock 이후 preference를 FOR SHARE로 대조하고, idempotency payload에도 제공된 generation만 포함한다. 기존 웹 command payload/receipt와 기한 이후 reject 동작을 바꾸지 않는다. Replay/status handler의 조회는 업무 mutation 함수를 호출하지 않는다.

성공한 fresh receipt는 retireSource=true이며 기대 오류는 false다. Source retirement는 기존 inbox owner와 새 outbox owner를 구분해 같은 source의 siblings만 retire한다. Status receipt는 retirement도 하지 않는다. 서로 다른 agree/reject와 웹 답변이 경합해도 최종 판단은 기존 event/proposal lock과 current proposal 검사다.

## 원문 버튼 갱신

Bot DM 원문의 버튼 제거는 best-effort 보조 동작이다. 완료된 fresh action의 source retirement 뒤, 검증된 DB channel/message ID로 components=[] PATCH를 transaction 밖에서 요청한다. Core에는 주입된 optional source-message updater만 전달하고 기본값은 실행 없음이다. D02 guild 카드에는 호출하지 않는다.

수정 실패·timeout은 이미 저장한 답이나 interaction 응답을 rollback하거나 재실행하지 않는다. 실패해 원문 버튼이 남아도 다음 클릭은 status/현재 권한 검사로 안전하게 안내한다. 이 보조 HTTP는 외부대역으로 검증하고 실제 호출은 D03b에서만 수행한다.

## 검증과 완료

TEST-MATRIX.md의 실제 PG·서명 ingress·notification worker·interaction worker와 HTTP 대역 검증을 수행한다. 기존 전체 server/browser 및 type/lint/build/production/design/migration 검사를 작성자가 먼저 통과하고 독립 verifier가 다시 확인한다. PR은 Refs #23이며 실제 D03b 전에는 이슈를 닫지 않는다. 구현 중 계약을 바꿔야 하면 main이 근거를 먼저 갱신한다.

## 상태 조회의 재사용

현재 getProposal의 SQL을 caller-client getProposalWith(예정)로 나누고 웹 wrapper는 기존 반환형·동작을 유지한다. Status adapter는 같은 client의 이 reader를 사용한다. Current view의 participationId가 binding의 원래 ID와 같을 때만 자기 응답/확정 상태를 보여 준다. Stale/forbidden 또는 떠난 뒤 새 participation인 경우에는 이전 제안 종료·사용 불가 안내만 제공한다. 최신 proposal에 답변을 자동 대입하거나 별도 업무 SQL을 복제하지 않는다.
