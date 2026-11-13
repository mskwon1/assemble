# D01a 사전 구현 준비성 검토 R1

- **대상**: `612b12f` (`feature/issue-21-discord-interactions`, base `main`)
- **범위**: D01a의 문서·현재 소스 정합과 구현 가능성. 앱 구현이나 D01b 실제 제공자 성공은 판정하지 않는다.
- **검토일**: 2026-11-13

## Verdict

**PASS** — D01a는 현재 로컬 구현·자동 검증을 시작할 만큼 구체적이며, 실제 Discord HTTPS 검증(D01b)을 미완료로 유지하는 경계도 명시돼 있다.

## Acceptance trace

| 기준 | 계획 근거 | 현재 소스 정합 / 구현 판정 |
| --- | --- | --- |
| AC1 서명·application/guild/channel·active member 거절 | PRD AC1, TDD §6–9, 실행 계약의 raw bytes 서명 선검증·fail-closed 설정·subject→active member 경계 | `members.discord_subject`와 active-member 검사가 존재한다. 새 route/module와 inbox migration은 아직 없으므로 이것은 구현 완료 증거가 아니라 필요한 기반이 존재한다는 증거다. |
| AC2 3초 ACK·durable inbox·중복·재시작 | TDD §4, §6–9와 실행 계약의 commit 후 defer, digest/ID conflict, lease/CAS, receipt, timeout/worker 시험 | event 명령은 caller-owned `PoolClient`를 받아 동일 transaction에 참여할 수 있고, 현 worker의 outbox는 `SKIP LOCKED`·60초 lease·fencing 패턴을 제공한다. event-first lock 뒤 마지막 inbox lease CAS 실패 시 rollback하는 구현 경로가 명시돼 있다. |
| AC3 DM 수신자 binding 및 비공개 범위 | PRD AC3, TDD §7–9, 실행 계약의 member/action key/normalized payload/expiry/message ID binding과 빈 production registry | D03가 binding 발행·무효화를 소유하고 D01은 이를 재검사한다. cookie를 신뢰하지 않으며, 일반 채팅/Gateway/공개 자동 게시를 명시적으로 범위 밖으로 둔다. |
| AC4 로컬 검증과 실제 제공자 검증 분리 | TASKS의 D01a/D01b, TDD §9, README의 a/b 구분, 실행 계약의 real-PG/route/worker 시험과 `D01b` 미완료 규칙 | D01a는 서명 fixture·실제 PostgreSQL·로컬 HTTP route/worker 검증을 소유한다. 승인 HTTPS endpoint의 실제 PING/서명 요청과 첫 실제 command 관찰은 D01b 및 D02b와 분리돼 있어, live 환경 부재가 D01a 착수 차단 사유가 아니다. |

## Evidence

- `git rev-parse --short HEAD` → `612b12f`; `git status --short` — 검토는 지정 base에서 수행했다. `IMPLEMENTATION-CONTRACT.md`와 `API-RESEARCH.md`, README/INDEX 변경은 아직 작업 트리에 있으며 앱 소스 변경은 없다.
- `PRD.md`, `TDD.md`, `TASKS.md`, `ADR-0001-surface-boundary.md`, `VERIFICATION.md`, `IMPLEMENTATION-CONTRACT.md`, `API-RESEARCH.md` — PRD AC1–AC4 ↔ TDD §4–9 ↔ D01a/D01b task coverage가 있다. README와 INDEX는 모두 `계획`, 동일 한 줄 요약, `2026-11-13`로 일치한다. Accepted ADR 본문을 바꾸지 않는다.
- `src/modules/events/internal/command.server.ts` — `EventCommandContext.client`와 `withEventTransaction`이 caller-owned transaction을 지원하고 `activeMember`가 DB의 active 상태를 재검사한다.
- `src/modules/events/service.ts` — mutation path가 event row를 `FOR UPDATE`로 잠그고 command result/outbox 변경을 caller transaction 안에서 저장한다.
- `src/modules/notifications/service.ts`, `src/worker/index.ts` — 현재 worker는 claim transaction을 끝낸 뒤 외부 호출을 하고, `FOR UPDATE SKIP LOCKED`, 60초 lease, lease-token 조건 갱신을 사용한다. D01 inbox loop를 별도 loop로 확장할 수 있는 검증된 형태다.
- `src/routes/api/auth/$.ts` — 새 interaction route가 따라야 할 server-only HTTP-handler 경계가 존재한다.
- `src/modules/identity/service.ts`, `drizzle/0002_discord_identity_cutover.sql` — Discord subject와 active member의 DB 결합 기반이 존재한다.
- `rg -n -i "interaction|ed25519|discord_interaction|action_binding|webhook" src drizzle tests` — D01 interaction route/module/table은 현재 존재하지 않는다. 이는 사전 구현 단계와 일치하며 D01a의 명시적 산출물이다.
- `pnpm typecheck` — PASS (`tsc --noEmit && tsc --project tsconfig.worker.json --noEmit`, 2026-11-13). 현재 소스의 타입 기준선이 통과했다.
- `API-RESEARCH.md` — raw timestamp+body Ed25519, invalid signature 401, PING type 1, 3초 initial response, type-5 ephemeral defer, 15분 token, original-response PATCH, interaction endpoint의 bot global rate-limit 분리를 명시한다. 실행 계약도 webhook 429를 작업별 cooldown으로 다루고 기존 bot provider control을 바꾸지 않도록 정렬됐다.

## Gaps

- D01 implementation, migration `0012`, tests, interaction route, and inbox worker do not yet exist. 따라서 AC1–AC3의 동작 PASS나 AC2의 3초/atomicity PASS는 주장하지 않는다.
- 실제 PostgreSQL 및 actual HTTP route 시험은 이 사전 검토에서 실행하지 않았다. 구현 후 D01a 검증에서 직접 실행해야 한다.
- 실제 Discord HTTPS PING/서명 요청·guild/channel/DM 제공자 행위는 D01b의 미완료 증거다. 현재 live credentials, approved server, public HTTPS URL이 없다는 것은 D01a의 차단 사유가 아니다.

## Risks

- `TASKS.md` D01a의 AC4 문구는 live HTTPS 검증을 “분리해 기록”한다고 쓴다. TDD §9와 D01b가 live 실행의 소유자를 명확히 하므로 현재는 차단하지 않지만, D01a 완료 기록에서는 로컬 결과만 기록하고 D01b를 완료로 표시하면 안 된다.
- 구현자는 D02/D03 전에 production command registry를 비워 두고 fixture-only handler로 AC2를 검증해야 한다. 미등록 명령을 실제 업무 처리로 연결하면 범위·권한 계약을 위반한다.
