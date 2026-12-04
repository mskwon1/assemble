# TDD — 시간 제안·전원 동의·거절 후 재조율

- **작업**: issue-9-proposal-consent
- **작성일**: 2026-11-05
- **관련**: 브랜치 `feature/issue-9-proposal-resume` · 커밋/PR은 [README](README.md) 참조
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md) · [ADR-0002](ADR-0002-proposal-transitions.md) · [웹 계약](WEB-CONTRACT.md)

## 1. 개요 / 범위 (Overview)

제안/응답 화면·ScheduleSummary/ResponseProgress, 제안·동의·거절·동의 기한 연장, 확정 안내.

## 2. 기술 목표 (Goals)

- 방장 제안 시 자신의 동의를 기록하고 같은 제안에 현재 참가자 전원이 동의할 때만 최종 확정한다.

## 3. 배경 / 제약 (Context)

선행 이슈 #8 서버 PR #34와 웹 PR #35가 main `0a4c4bb`에 병합됐다. 구체화의 독립 문서 2라운드 PASS로 구현 선행조건을 충족했고, 2026-11-05 재개 후 main `de1c488` 기반에서 구현했다. T08의 `AvailabilityEditor`, KST 변환, 독립 입력 route와 실제 Server Functions를 재사용하고 제안 상태·공통 finalizer를 추가했다. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 현재 구현과 대조했으며 실행 판정은 [VERIFICATION](VERIFICATION.md)에 별도로 기록한다. 기존 근거는 `src/modules/events/{service,availability,notifications}.ts`, `src/modules/events/internal/command.server.ts`, `src/db/schema.ts`다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

전원 제출 → host 후보 제안 → proposal/host vote/요청 → agree 또는 reject → row lock/current roster → final 또는 새 조율.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/events/proposals.ts` | 제안·응답·재조율·기한과 현재 제안 조회 | 실제 PG 명령/조회 |
| `src/server/proposals.functions.ts` | 인증 actor·입력 검증·직렬화된 결과 | server-only 호출 경계 |
| `src/components/scheduling/` | ScheduleSummary·제안 폼·응답 진행·기한 UI | T08 공통 요소 재사용 |
| `src/routes/parties_.$eventId.proposals.$proposalId.tsx` | 독립 집중 응답 화면 | root parent, ID `/parties_/$eventId/proposals/$proposalId`, URL `/parties/$eventId/proposals/$proposalId` |
| `src/modules/events/internal/proposal-transitions.server.ts` | 전원 동의 검사와 단일 final/outbox 전이 | 제안·응답·탈퇴·기한 변경에서 공유 |
| `src/modules/events/proposals.ts`의 `reopen`, `service.ts`의 `enqueueAvailability` | 거절 뒤 새 회차·초안 승계와 전원 요청 | 현재 사용처에 필요한 작은 함수로 유지; 별도 round 파일은 추출하지 않음 |
| `drizzle/0008_proposals.sql` | 현재 제안 포인터·제안/응답 테이블과 제약 | migration journal·기존 DB 초기화 시험 포함 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

- `event_schedule_proposals`: id/eventId/sourceRoundId/proposerParticipationId/startsAt/endsAt/deadlineAt/status(pending/final/rejected/cancelled)/createdAt/resolvedAt. 시간·source·proposer 사실은 변경하지 않는다. end는 공고 duration으로 계산한다. deadline/status/resolvedAt은 lifecycle 필드다.
- `proposal_responses`: id/proposalId/participationId/answer(agree/reject)/respondedAt, unique(proposal,participation), 관련 FK·값 제약을 migration에 둔다. 현재 참여자의 agree만 집계한다.
- `events.current_proposal_id`는 현재 대상을 가리킨다. 제안은 현재 입력 회차를 닫고, 거절은 proposal을 rejected로 남긴 뒤 pointer를 비우고 새 current round를 만든다. final은 같은 proposal을 유지한다. 전체 취소는 pending proposal을 cancelled로 닫고 기존 취소 snapshot 안내를 유지한다.
- 재조율은 현재 참가자의 draft만 새 회차로 복사한다. submitted는 초기화하고 새 24시간 입력 기한과 전원 요청을 만든다. 다른 사람의 원본 시간은 조회에 포함하지 않는다.
- 제안 기본 기한은 min(now+24h,startsAt). start와 deadline은 서버 시각 기준이며 agree/final은 둘 다 지나지 않아야 한다. 시간 경과만으로 상태를 바꾸지 않는다. 명시적 reject로 재조율하거나 방장이 전체 취소한다. 방장 자동 agree도 pending 상태에서 재조율로 철회할 수 있다.
- 공개 EventPhase/Party 타입과 상태 문구를 proposed/final까지 확장한다. 제안 조회는 repeatable-read snapshot으로 current/stale/forbidden, 본인 응답·현재 참가자 진행·허용 행동을 함께 반환한다. T10 캘린더도 동일 final proposal을 원본으로 사용할 수 있다.

| 명령 / 조건 | events.phase | 포인터·관련 상태 | 응답·receipt |
| --- | --- | --- | --- |
| propose, 다른 미응답자 존재 | availability → proposed | currentProposalId=new P; currentRoundId=source R 유지, R.closedAt 설정; P.pending | eventId, proposalId=P, phase=proposed, 시간·기한 |
| propose 후 방장 1인 전원 동의 | availability → proposed → final | 같은 P가 final; source R은 닫힘 | phase=final과 같은 P |
| agree 또는 leave 또는 기한 연장의 전원 조건 만족 | proposed → final | currentProposalId 유지, P.status=final/resolvedAt, 모집 closed 유지 | 전이 이후 phase=final. leave도 기존 EventCommandResult의 phase에 final을 반환 |
| reject / 명시적 재조율 | proposed → availability | P.rejected/resolvedAt; currentProposalId=null; currentRoundId=new R; 새 R.closedAt=null; 현재 참여자의 draft-only, 새 입력 기한 | eventId, phase=availability, roundId=new R, deadlineAt |
| 전체 취소 | 기존 phase → cancelled | 기존 취소 snapshot과 포인터 이력 보존; pending P만 cancelled로 종료 | 기존 취소 결과 phase=cancelled |

모든 표 행은 해당 domain 변경·outbox·receipt와 같은 transaction이다. EventPhase/EventCommandResult/Party와 summary 조회를 함께 확장한다. 일반 참가 취소는 모집을 자동 재오픈하지 않는다. 새 R의 `getAvailability`가 current로 열려야 거절 전이가 완료된 것이다.

## 7. API / 상호작용 (API & Interaction)

모든 명령은 공고 잠금 → actor/정규화된 receipt 확인 → 현재 권한/상태/시간 검증 → domain/outbox 변경 → typed receipt 저장 순서다. 정확한 성공 재시도는 상태가 바뀌어도 원래 결과를 돌려주고 다른 payload 재사용은 거절한다. caller transaction rollback을 지원한다.

명령 결과는 §6 표의 phase를 판별자로 삼는다. proposed/final에는 현재 proposalId와 불변 시간/기한을, 재조율 availability에는 새 roundId와 기한을 반환한다. leave는 기존 eventId/phase/recruitmentStatus 형태를 유지하되 최종 SQL 상태를 읽어 반환한다. 기한 연장도 final로 바뀌었으면 final 결과를 반환한다. 응답/receipt에 필요한 phase를 초기 event 객체에서 그대로 복사하지 않는다. 시간 유효성은 공고 잠금 획득 뒤 현재 시각으로 검사해 잠금 대기 중 지난 기한을 허용하지 않는다.

- `proposeSchedule({commandId,eventId,roundId,startAt}, context)`: 현재 방장, 같은 열린 availability 회차, 전원 제출, 미래 30분 start, duration 전체가 단일 공통 구간 안에 있는지 다시 계산한다. 입력 기한이 지났더라도 이미 전원이 제출했으면 제안 가능하다. 방장 agree를 기록하고 전원 조건이면 바로 final로 반환한다.
- `answerProposal({commandId,eventId,proposalId,participationId,answer}, context)`: 현재 actor의 현재 participation과 현재 pending proposal만 허용한다. agree는 기한/시작 전 본인 미응답 상태에만 가능하다. reject는 본인 agree를 철회할 수 있고 기한/시작 이후에도 가능하다. final/과거 제안과 탈퇴한 참여 ID는 양쪽 모두 거절한다.
- `setProposalDeadline({commandId,eventId,proposalId,deadlineAt}, context)`: 현재 방장·pending에 한해 now < deadline <= startsAt. offset 포함 ISO를 UTC 정규화한다. 현재 미응답 요청의 복구 가능한 상태 만료를 갱신하고 expired-only 요청만 복원한다. 변경 뒤 전원 조건을 재평가한다.
- `finalizeProposalIfUnanimous`는 제안·agree·leave·기한 연장이 공유한다. 현재 참가자 전원 agree와 시간 유효성을 함께 검사해 한 번만 final/확정 안내를 만든다. 탈퇴 후 전원 조건이 성립해도 기한 이후에는 확정하지 않고, 시작 전 기한 연장 때 다시 판정한다.
- `getProposal(actor,{eventId,proposalId})`, `listProposalRequests(actor)`는 현재 제안/미응답 과제를 읽는다. 초과 요청도 대기로 표시한다. 상세 URL은 요청의 proposal ID에 고정하며 과거 링크를 현재 동의로 자동 치환하지 않는다.

알림 종류는 `proposal-request.v1`와 `event-confirmed.v1`다. payload는 eventId/proposalId/participationId, semantic key는 proposal+participation이다. 요청은 현재 pending·미응답·기한/시작 전·현재 참여, 확정 안내는 현재 final·현재 참여·시작 전을 검사한다. 확정 안내 만료는 시작 시각과 발송 예약+24시간 중 이른 값이다. 거절은 기존 availability-request를 사용한다. 각 변경과 enqueue는 같은 transaction이며 실제 HTTP는 밖에서 실행한다.

final/거절/탈퇴/취소 시 무효화한 요청은 delivered/cancelled 이외 상태와 lease를 취소한다. 기한 갱신은 scheduled/retry_wait/paused_readiness/paused_provider/blocked_unsupported_kind/leased 상태와 lease·attempt·cycle을 보존하고 expiresAt만 갱신한다. expired 취소 중 현재 미응답 요청만 복원한다. 이미 시작한 외부 전송과 늦은 결과의 한계는 T08 worker 규칙을 유지한다.

웹의 입력·확인·실패·접근성과 기기 시간대 계약은 [WEB-CONTRACT](WEB-CONTRACT.md)를 따른다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

| PRD | 실제 검증 |
| --- | --- |
| AC1 | 방장/비방장, 미제출자, stale round, 후보 경계·30분·과거·duration, 방장 자동 agree와 1인 즉시 final. 웹 공통 후보→제안→정확한 시간 확인 |
| AC2 | 2명/3명 동의·중복, 최소 미달, final/안내 단일 발생, 현재 인원과 agree count 일치 |
| AC3 | 거절→새 회차·draft-only·제출 초기화, 과거 링크, expired agree 차단·연장, 시작 임박 기한 cap 설명, 시작 이후 재조율/취소, UTC/미국 입력과 실패 값 보존 |
| AC4 | 실제 PG 마지막 agree/reject/leave 경합, 기한/시작 경계의 탈퇴 재평가, expired 상태에서 전원 조건 성립 후 연장 확정, caller rollback·receipt·다른 payload·취소 경합 |
| AC5 | domain/outbox 원자성, 응답 뒤 요청 취소, paused/leased 만료 변경·늦은 결과, 대역 Discord handler의 현재/과거 대상 검증, 홈/상세/DM URL→현재·과거 화면 |

경계는 serverNow+24h, startsAt 이전/같음/이후, deadline 이전/같음/이후를 포함한다. 브라우저는 실제 세션·PG·Server Functions로 360px/PC, 키보드/dialog 포커스, 가로 넘침과 고정 버튼 가림, SSR/새로고침/client navigation, 실패·재시도·stale를 검사한다. 성공 업무 응답은 mock하지 않는다. 새 테이블은 migration 시험의 drop/기대 목록/개수와 기존 전체 회귀에 반영한다.

다음은 위 AC에서 빠뜨리지 않을 실제 PG 시험이다. 이름은 예정이며 같은 행동을 검증하는 명확한 시험명으로 구현한다.

- AC1 `completed expired availability can be proposed`: 전원이 제출한 뒤 입력 기한만 과거로 바꿔 미래 후보 제안이 성공하는지 확인한다. 미제출자가 있는 경우는 실패한다.
- AC1 `proposal candidates use current roster after leave`: 교집합을 좁히던 참가자가 탈퇴한 뒤 남은 참여자의 제출로 다시 계산한 후보만 제안 가능하며, 옛 참여 ID는 포함하지 않는지 확인한다.
- AC3 `reject reopens a usable availability view`: 거절 뒤 event.phase/currentRoundId/currentProposalId, P.rejected, draft-only·미제출을 검사하고 모든 현재 참가자의 실제 getAvailability가 새 R의 current를 반환하는지 확인한다.
- AC4 `leave finalizes and returns final receipt`: 마지막 미동의 참가자가 떠나면 실제 event/P가 final이고 leave 반환값·저장 receipt도 final인지 확인한다. 같은 leave command 재시도도 같은 결과이며 안내는 한 번이다. 기한 이후 leave는 final이 아니고 시작 전 연장 명령에서만 다시 final이 된다.
- AC4 `exact receipt survives later transitions`: propose→reject 이후 최초 propose 재시도, agree→final 이후 같은 agree 재시도, reject→새 회차 이후 같은 reject 재시도는 원래 결과를 반환한다. 새 command의 old ID와 같은 command의 다른 payload는 거절하고 outbox는 늘지 않는다.
- AC5 `deadline preserves every recoverable delivery state`: T08 실제 시험 패턴을 적용해 scheduled/retry_wait/paused_readiness/paused_provider/blocked_unsupported_kind/leased 각각의 expiresAt 갱신과 기존 state/attempt/cycle/lease token 보존을 검사한다. expired cancellation 중 현재 미응답 요청만 복원하고 delivered·terminal failure·다른 취소·이미 응답/옛 제안은 재활성화하지 않는다.
- AC5 `transition outbox is atomic and semantically unique`: caller rollback에서 P/응답/event/outbox/receipt가 모두 되돌아가고, 동일 제안·참여·kind 중복 enqueue가 늘지 않음을 확인한다. 명령 호출 중 대역 provider 호출 수는 0이며 commit 후 worker 실행에서만 전송이 발생한다. leased 준비 이후 무효화/늦은 결과도 실제 PG+deferred provider로 검사한다.

- PRD AC1–AC5 → 아래 TASKS의 T09 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.
- production smoke, 전체 Chromium E2E, design check와 public bundle의 DB/Node/비밀값 표식도 확인한다. 독립 verifier가 실제 명령 출력으로 판정한다.

## 10. 범위 밖 (Out of Scope)

- 캘린더·하루 전/1시간 전 리마인더, 확정 후 시간 변경.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.

실행 순서는 문서 검토·T08 병합 → schema/명령/실제 PG → 웹·브라우저 → 독립 검증·리뷰 → PR 병합이다. schema·DB·build·3100은 한 담당만 사용한다. main은 기록·통합, 구현 담당은 제품·시험을 독립 worktree에서 소유한다. 같은 domain/schema를 바꾸는 T10–T13 구현은 선행 병합 뒤 순차 진행한다.

## P1–P3 공통 시간표와 제안

기존 availability의 서버 계산 commonWindows를 KST 주·요일·30분 칸으로 투영한다. 각 시작의 적격 조건은 정렬된 시작부터 플레이 종료까지 하나의 공통 구간 안에 있는 것이다. 시작 불가 꼬리와 시작 가능 칸을 시각·문자로 구분한다. 공통 시간이 있는 주만 전환하며 시간 행이 생략된 곳은 구분한다. 전원 제출 전에는 개인 편집기가 기본이다. 모두 제출한 후 겹치는 시간이 있으면 공통 보기를 먼저 열고 내 시간표로 돌아갈 수 있다. 개인 초안은 보기 전환으로 변경되지 않는다.

시간표에서 고른 절대 시작을 기존 확인 대화상자와 proposeSchedule 명령으로 전달한다. 일반 회원은 조회만 하고 수화 전 제안·같은 명령의 중복 전송을 막는다. 서버가 다시 확인한 공통 구간·권한·현재 회차·시작 시각과 기존 응답/재시도 정책을 유지한다. 실패는 확인창에서 읽을 수 있게 한다. 확인창 취소 후 다른 칸을 선택할 수 있다.

## 참가자별 제안 응답 · 2026-12-04

현재 제안은 기존 참여 ID별 응답을 사용한다. 최종 확정, 응답 기한 종료, 내 동의와 미응답에 맞춰 제목을 정한다. 동일한 진행 수를 중복 표시하지 않는다. 거절로 끝난 제안은 당시 참여했던 현재 참가자에게만 종료 시점 참여 명단을 제공한다. 다른 서버, 탈퇴자, 그 뒤 신규 가입 또는 재참가, 취소·다른 사유의 과거 제안에 대한 공개 범위는 넓히지 않는다. 과거 화면은 읽기 전용이다.
