# TDD — 방장 양도·수락·이전 방장 불참

- **작업**: issue-13-host-transfer
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-13-host-transfer` · 커밋 `084f685` · PR [#43](https://github.com/mskwon1/game-schedule-arrange/pull/43)
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md) · [ADR-0002](ADR-0002-current-participation-transfer.md) · [WEB-CONTRACT](WEB-CONTRACT.md)

## 1. 개요 / 범위 (Overview)

양도 요청/수락/거절 UI·서버 명령, 양도 DM·방장 변경 안내, 현재 방장 수신 대상 검사.

## 2. 기술 목표 (Goals)

- 요청이 있는 동안 기존 방장을 유지하고 대상자가 수락한 트랜잭션에서 유일한 방장을 교체한다.

## 3. 배경 / 제약 (Context)

2026-11-06 아래 설계를 실제 구현하고 독립 검증 R1 PASS를 받았다. 이후의 예비 대조·구현 예정 표기는 착수 전 계약의 기록이며, 현재 실행 근거는 VERIFICATION.md를 따른다.

T09 PR #38의 event 잠금·exact receipt·current-host resolver는 확인했다. T10a/T11/T12가 병합되면 최종 service/finalizer/reminder/충원 API를 대조한 뒤 구현한다. 아래 새 테이블/API/경로는 구현 예정이다. Accepted ADR-0001은 유지한다. [아키텍처](../../architecture.md), [DESIGN.md](../../../DESIGN.md), WEB-CONTRACT의 공통 UI/서버 경계를 따른다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

현재 방장 요청 → event transaction에서 이전 pending 대체 + 대상 DM outbox → 대상의 정확한 transfer/participation 수락 → 동일 event 잠금에서 host 한 명 교체 + 현재 참가자 안내 → 이전 방장 일반 참가자로 남음 → 별도 leave 가능. 거절/대상 leave는 방장 그대로 유지한다.

웹/향후 Discord adapter는 동일한 업무 명령을 쓴다. 실제 Discord HTTP는 기존 worker만 수행하며 각 명령은 outbox와 receipt를 함께 commit한다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 상태 |
| --- | --- | --- |
| `src/modules/events/transfers.ts` | 요청/수락/거절, 요청 상세·내 요청 조회 | 새 구현 예정 |
| `src/modules/events/service.ts` | target leave와 전체 cancel에서 pending 무효화, 권한은 current host 기준 | 기존 경계 확장 |
| `src/server/transfers.functions.ts` | 입력 검증·세션 actor·한국어 오류·server-only import | 새 구현 예정 |
| `src/routes/parties/$eventId.tsx`, `src/routes/index.tsx` | 후보 선택/진행과 내 응답 요청 | 기존 UI 확장 |
| `src/routes/parties_.$eventId.transfers.$transferId.tsx` | 정확한 요청 응답 | 새 구현 예정 |
| `src/modules/events/notifications.ts` | 요청/변경 안내 handler, 기존 current-host resolver 재사용 | 기존 registry 확장 |
| `drizzle/`, `src/db/schema.ts` | transfer 행·상태 제약·event별 pending unique | 새 migration 예정 |
| `tests/host-transfer.integration.test.ts`, `tests/e2e/host-transfer.spec.ts` | 실제 PG/웹 수용기준 | 새 구현 예정 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

### 요청 데이터

`event_host_transfers`: UUID id/eventId/fromMemberId/toParticipationId, status(pending/accepted/rejected/superseded/cancelled), createdAt/resolvedAt. FK와 status CHECK, pending event partial unique를 둔다. 한 사람 재참가도 participation이 다르면 별개 대상이다. event.host_member_id가 유일한 방장 기준이며 참가자별 role boolean을 중복 저장하지 않는다.

### 공통 전이

모든 명령은 event 잠금 → 활성 actor + exact receipt → 신규 명령의 현재 권한/상태 검사 → DB/outbox/receipt commit 순서다. exact receipt는 이후 host가 바뀌어도 같은 완료 결과를 돌려준다. 입력을 다르게 재사용한 command ID는 거절한다.

| 명령/사건 | 현재 검사 | 변경 | 보존 |
| --- | --- | --- | --- |
| request | current host, 취소 아님, 자신 아닌 active member의 current participation | 이전 pending superseded·요청 jobs 취소; 새 pending+대상 job | host와 schedule 전체 |
| accept | 정확한 pending, from=current host, 본인 current participation | accepted, host 교체, 요청 job 취소, 현재 참가자 변경 안내 | phase/모집/시각/votes/기한/예약 |
| reject | accept와 같은 대상/current 검사 | rejected·요청 job 취소 | host와 schedule |
| target leave | 현재 leave 명령의 권한/참여 | pending cancelled + request job lease fence | 기존 host, leave 고유 전이는 그대로 |
| event cancel | 기존 host cancel | pending cancelled + recoverable request/notice jobs 무효화 | terminal 이력 |
| request 교체 | 새 요청과 같은 transaction | old superseded, old request job fence | old receipt·이력 |

accepted와 left는 같은 event 잠금으로 직렬화한다. accept 선행이면 target은 current host라 leave가 실패한다. leave 선행이면 target request가 취소돼 accept가 실패한다. 불변식은 취소되지 않은 event의 host member가 현재 participation을 가진다는 것이다.

### 일정 보존

양도 자체는 participant_version/roster도 바꾸지 않는다. 모집 중, availability, proposed, final, final+open 각각에서 phase/recruitment/current IDs/round deadline/proposal start/end/deadline/status/응답/리마인더 행을 전후 비교한다. 잠정 제안 미응답 target이 새 host여도 agree를 만들지 않는다. 이전 host의 기존 agree는 정상 참가자 응답으로 남긴다. 이전 host의 후속 leave는 기존 leave/finalizer 규칙을 그대로 따른다.

## 7. API / 상호작용 (API & Interaction)

- `requestHostTransfer({commandId,eventId,targetParticipationId},context)` → eventId/transferId/status.
- `respondHostTransfer({commandId,eventId,transferId,answer:'accept'|'reject'},context)` → eventId/transferId/status. ID와 answer를 정규화한 receipt에 포함한다.
- `getHostTransfer(actor,eventId,transferId)` → 요청 host/대상만 최소 프로필·게임·요청 상태·현재 응답 가능 여부. 비활성 actor/타인에게 숨긴다.
- `listHostTransferRequests(actor)` → 본인의 유효 pending만. 상세 후보는 기존 current participants를 재사용한다.
- 웹 경로·로딩/실패/오래된 요청/같은 command 재시도는 WEB-CONTRACT를 따른다. host가 바뀐 뒤 남은 오래된 화면은 서버에서 차단하고 최신 상세를 보여 준다.

### 알림

`host-transfer-request.v1`: eventId/transferId/toParticipationId, semantic transfer+target, recipient member, 24시간 TTL. pending/현재 from host/대상 current 참여가 모두 맞아야 발송한다. 요청 자체는 TTL로 만료하지 않는다.

`host-changed.v1`: eventId/transferId/recipientParticipationId, semantic transfer+recipient. accepted·새 host가 현재 host·수신자 current 참여·event 미취소를 검사한다. 이력에는 남지만 다음 양도 이후 옛 안내는 취소한다. 생성 당시 roster 외의 후속 참가자에게 과거 변경 DM을 다시 만들지 않는다.

중복은 기존 outbox 의미 키로 막는다. recoverable 6상태만 취소하고 lease token/expiry를 지운다. delivered/failed_terminal 보존. current-host 알림은 전달 시 새 member/generation으로 바뀌는지 실제 worker로 시험한다.

## 8. 보안 · 성능 고려 (Security / Performance)

세션 actor는 서버에서만 정하며 UUID/command/answer를 경계에서 검증한다. pg/Node import는 server-only 경계 뒤에 둔다. 외부 HTTP는 업무 transaction에서 0회다. 요청/응답마다 event 잠금 순서를 동일하게 유지한다. readiness가 없는 대상에게 역할을 강제로 주지 않으며, 본인이 웹에서 명시적으로 수락할 수 있다. 수신 실패는 역할 전환을 되돌리지 않는다.

## 9. 테스트 전략 (Testing)

| 요구 | 직접 시험과 관찰 |
| --- | --- |
| AC1 권한 전환 | 실제 서비스 request→accept, 이전/새 host 관리 명령 전후, current host exactly1/current participation, old host 일반 참가, target 외 forbidden |
| AC2 stale/경합 | 교체/거절/전체 취소/target leave→재join 옛 요청 거절, 두 connection으로 accept↔leave 잠금 순서 각각 강제, 요청 replacement↔old accept 두 순서, 같은 command 중복 수락과 다른 payload 충돌 |
| AC3 불참 | 양도 전 host leave 거절, 양도 후 이전 host leave 성공, 단독 host 전체 cancel 안내·실제 취소 |
| AC4 schedule | 5개 phase matrix 전후 current IDs/시각/votes/기한/모집/예약 행 불변; proposed target 미응답 유지; 이후 새 host가 정상 관리 가능 |
| transaction | outbox 실패를 실제 PG trigger로 주입해 request/accept host·transfer·receipt·jobs 전체 rollback, semantic duplicate와 domain HTTP0 |
| notification | 실제 registry/worker+Discord HTTP 대역, stale target/새 transfer/leave/eventcancel 무발송, old recoverable 6상태 lease fence 및 terminal history 보존, old current-host job이 new host/new readiness generation으로 전달 |
| 웹 | WEB-CONTRACT 전체의 실제 session/PG/server function, SSR/client/reload/360px/keyboard/lostresponse/error retry/stale management |

제품 성공 응답을 mock하지 않는다. PG를 쓰는 시험끼리 DB lease를 직렬화하고 실제 개인 DB와 자격 증명을 사용하지 않는다. 전체 기존 회귀, typecheck/lint/build/production smoke, design sync, public bundle server dependency 누출, git diff를 검사한다. 독립 verifier가 원본 출력과 AC를 다시 확인한다. 실제 제공자 수신은 자동 시험과 구분한다.

## 10. 범위 밖 (Out of Scope)

- 관리자 강제 양도·공동 방장·역할 체계 확대.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.

## 소스 위치 예비 대조 — 2026-11-05

main `3ea8e66` 및 아직 미병합인 T12 작업 소스를 `t13_source_map`이 읽고 main도 관련 경계를 대조했다. T12 병합 조건은 아직 충족하지 않았으며 T13 앱 구현은 시작하지 않는다.

- 새 테이블은 `src/db/schema.ts`와 `drizzle/0009_*.sql`, `drizzle/meta/_journal.json`에 추가한다. 기존 마지막 migration은 0008이다.
- 실제 상세 경로는 `src/routes/parties/$eventId.tsx`이고, 홈 요청은 `src/routes/index.tsx`에 있다. 위 모듈 표의 옛 경로 표기를 실제 경로로 맞췄다.
- `getEventDetail`은 repeatable-read snapshot에서 현재 summary와 participation 목록을 반환한다. 진행 중 요청의 상세 표시도 같은 현재 참여/현재 방장 조건을 따른다. 새 조회는 기존 getHostTransfer/listHostTransferRequests 계약으로 구현하며 서버-only wrapper를 사용한다.
- `leaveEvent`/`cancelEvent`는 이미 `lockedEvent`와 receipt로 직렬화된다. 기존 leave는 availability/proposal SQL과 별도의 cancelScheduleReminders를 함께 실행한다. transfer pending 종료/요청 lease 취소는 아직 없으므로 이 부분을 추가해야 한다. 전체 취소는 요청 행과 기존 broad outbox 취소 조건을 함께 대조한다.
- `eventNotificationHandlers`와 `productionNotificationRegistry`가 실제 handler 등록 경계다. 기존 `participant-left.v1`은 current-host 키로 대상 회원을 전송 전에 다시 정하고 worker가 resolved recipient/generation을 저장한다. 새 양도 후 결과는 실제 시험으로 증명한다.

### 웹/서버 연결 계약

다음은 계획을 병렬 구현할 때 맞출 DTO/호출 계약이며 아직 구현된 API라는 주장은 아니다.

- 명령 반환은 `{eventId,transferId,status}`이며 status는 요청 pending 또는 응답 accepted/rejected다. server wrapper는 기존 `{ok:true,value}` / `{ok:false,message}` 형태와 session actor를 사용한다.
- `getHostTransfer(actorMemberId,{eventId,transferId})`는 current/stale/forbidden 또는 미존재를 구분한다. current/stale에는 게임, 요청한 방장과 대상의 최소 프로필/정확한 participation, 요청 상태·현재 모집/일정 상태·canRespond를 포함한다. canRespond는 정확한 현재 대상·pending·현재 from host·취소되지 않은 event를 모두 만족해야 한다. stored target member는 탈퇴/재참가 후에도 과거 요청의 stale 이유를 읽을 수 있지만 옛 participation으로 응답할 수 없다. 조회 허용은 현재 방장 또는 정확한 stored target member로 제한한다.
- `listHostTransferRequests(actorMemberId)`는 현재 유효한 본인 pending의 eventId/transferId/createdAt 및 홈 카드에 필요한 gameName/fromDisplayName을 반환한다. DM 발송 TTL이 지나도 유효 pending을 이 목록에서 숨기지 않는다.
- 상세의 진행 중 요청은 `EventDetail.pendingHostTransfer`로 같은 repeatable-read snapshot에 포함한다. 값은 `{transferId,targetParticipationId,targetMemberId,targetDisplayName,createdAt}` 또는 null이며 현재 방장/대상에게만 제공한다. 후보는 기존 참가자 목록을 사용하되 최종 활성 회원/현재 참여 자격은 명령이 검사한다.
- 순환 import를 피하기 위해 service와 transfers가 함께 사용하는 요청 종료/outbox fencing은 기존 internal helper 배치에 맞춘 `internal/transfer-transitions.server.ts`로 둔다. 이벤트 잠금이나 receipt를 새 추상화로 감싸지 않는다.
- 웹 담당은 상세/홈/새 transfer 경로와 필요한 공통 조합을 소유하고, backend 담당은 schema/migration/명령/DTO/wrapper/notification handler를 소유한다. routeTree.gen.ts는 실제 라우트 생성 도구 결과로만 갱신한다.

### 독립 응답 경로의 실제 파일 관례

추가 소스 조회로 proposal 응답은 물리 파일 `src/routes/parties_.$eventId.proposals.$proposalId.tsx`, createFileRoute ID `/parties_/$eventId/proposals/$proposalId`, rootRouteImport 직속임을 확인했다. 상세 화면은 Outlet을 제공하지 않는다. 따라서 새 transfer 응답도 물리 파일 `src/routes/parties_.$eventId.transfers.$transferId.tsx`와 createFileRoute ID `/parties_/$eventId/transfers/$transferId`를 사용한다. 실제 URL은 기존 계약대로 `/parties/$eventId/transfers/$transferId`다. nested 디렉터리 응답 화면으로 만들지 않는다.

## 최종 착수 소스

main `9bdb22d`로 T12 PR #42가 병합됐고 검증된 `8618c60` 앱/시험/마이그레이션/의존성 소스와 동일하다. T10a/T11 service/reminder/notification/schema도 유지됐다. 위 예비 대조의 미병합 조건은 이 증거로 해소했다. server wrapper 이름은 `requestHostTransfer`, `respondHostTransfer`, `getHostTransferView`, `listHostTransferRequests`로 맞추며 조회 wrapper는 data {eventId,transferId}를 module getHostTransfer(actor,{eventId,transferId})에 전달한다.

## 격리 시험 환경 보강 — 2026-11-06

기존 IPv4 테스트 DB의 회원 행을 지울 수 있는 초기화가 자동 승인 검토에서 거절됐다. 기존 DB를 보존하고 `[::1]:55433/game_schedule_test`의 새 임시 PostgreSQL 컨테이너를 만들었다. 생성 직후 public 테이블 0개를 읽기 전용으로 확인했다. 기존 URL guard는 이 IPv6 loopback을 이미 허용하므로 검증 규칙을 넓히지 않는다.

브라우저 설정·fixture의 중복된 DB 문자열은 공통 test helper에서 `TEST_DATABASE_URL`을 읽고 기존 `parseDatabaseUrl({purpose:'test'})`로 검사하도록 맞춘다. 기본값은 기존 로컬 테스트 주소다. 서버·브라우저·독립 검증 모두 같은 격리 URL을 명시하고, 실제 개발 DB와 기존 IPv4 테스트 DB는 변경하지 않는다. 제품 동작과 수용기준은 바꾸지 않는다.
