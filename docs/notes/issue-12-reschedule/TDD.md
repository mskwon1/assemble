# TDD — 확정 시간 변경·이전 응답 무효화

- **작업**: issue-12-reschedule
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-12-reschedule` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md) · [ADR-0002 준비안](ADR-0002-final-time-reproposal.md) · [웹 계약](WEB-CONTRACT.md)

## 1. 개요 / 범위 (Overview)

방장 재제안 명령·변경 안내, 이전 캘린더/동의/알림 무효화, 최신 일정 유도.

## 2. 기술 목표 (Goals)

- 시간 변경은 모집을 닫고 새 proposal로 돌아가며 기존 final 조회·votes·future jobs는 무효화한다.

## 3. 배경 / 제약 (Context)

선행 구현 T09/T10a/T11은 main `167b294`까지 병합됐다. 구체화 문서 독립 검토와 병합 소스 대조를 마치고 구현·검증 중이다. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 현재 구현과 검증 범위다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

host change → event row lock → recruitment close → new proposal+host agree → 요청 → 전원 re-agree → final/new reminders.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/events/proposals.ts` | rescheduleEvent와 실제 공통 생성 단계 | event lock·exact receipt·strict ISO 재사용 |
| `src/server/proposals.functions.ts` | rescheduleEvent wrapper | 기존 execute envelope·session·server-only import |
| `src/routes/parties/$eventId.tsx`, `src/components/scheduling/reschedule-dialog.tsx` | 방장 변경 입력·확인·재시도 | ScheduleTimeFacts/Field/Dialog 재사용, 변경 전/후 일정 입력 |
| `tests/reschedule.integration.test.ts`, `tests/e2e/reschedule.spec.ts` | 상태·worker·경합·웹 직접 검증 | 필요한 경합 전용 파일은 같은 범위로 분리 가능 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

| 전이 | 현재 event / 포인터 | 응답과 예약 |
| --- | --- | --- |
| host change | final → proposed, 모집 closed, current proposal=new P, current round는 기존 draft 출처 | new P에 host agree만 기록, 다른 현재 참여자 요청 생성 |
| host만 남음 | proposed → final, 같은 new P | 공통 finalizer로 확정 안내·미래 reminder |
| 다른 현재 참여자 전원 agree | proposed → final, 같은 new P | T09/T10 finalizer 그대로 사용 |
| new P reject | proposed → availability, 새 R/current P null | T09 draft-only 재입력 |

old P의 불변 시각·status=final·옛 votes는 이력으로 보존한다. event가 new P를 가리키므로 old final은 캘린더나 응답 판정에 쓰이지 않는다. 이전 P의 recoverable 요청/확정 안내/reminder는 취소·lease fencing, delivered/terminal 이력은 불변이다. sourceRoundId는 기존 P의 입력 초안 출처로 유지하며 새 시각의 가능 여부나 동의를 증명하지 않는다.

새 시작은 strict offset ISO·미래 30분 경계, 기존 duration으로 계산한 종료까지 현재 공고 기간 안이어야 한다. 동일 시각의 새 변경 명령은 거절한다. 기한은 잠금 후 한 번 캡처한 now+24h와 새 시작 중 이른 값이다. 이 구체적 입력 범위는 작성자 기본안이며 ADR-0002에 요구와 구분해 기록했다.

## 7. API / 상호작용 (API & Interaction)

명령 rescheduleEvent({commandId,eventId,proposalId,startAt},context)는 actor를 세션에서 얻고 기존 event lock/activeMember/existingCommand/saveResult를 사용한다. 반환은 T09의 proposed/final ProposalResult다. 최초 제안의 과거 availability 교집합을 재검사하는 대신 새 시각에 현재 전원 재동의를 받는다. 현재 final 제안과 다른 expected ID는 실패하며 exact 성공 receipt만 원래 결과를 재생한다.

T09 proposals.ts/server wrapper와 상세의 방장 UI를 확장한다. 중복되는 새 P 생성/host agree/요청/finalizer 부분만 실제 두 사용처에 맞게 공유한다. T10의 reminder enqueue/invalidation, T11 acceptFinalTime과 최종 병합 후 경계를 맞춘다. 게임/플레이 시간/공고 기간을 변경하는 새 기능은 포함하지 않는다. 과거 링크는 현재 제안으로 가는 명시적 링크를 보여주며 과거 동의를 자동 재실행하지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

| PRD | 직접 검증 | 실제 근거 |
| --- | --- | --- |
| AC1 | final/open → closed/proposed, 새 host vote만 존재; old votes/time 불변; 비방장/stale/동일/과거/기간 밖·30분 오류; host 1인 즉시 final | 실제 명령·PG row/receipt, 브라우저 전/후 확인 |
| AC2 | old current calendar 제거·새 전원 동의 후 같은 event의 새 시각 1건; old recoverable 6상태 모두 취소/fence, delivered/terminal 불변; worker가 oldP를 발송하지 않음; new 미래 reminder만 생성 | 실제 T10 query/worker·외부 HTTP만 대역·clock, 두 실행 순서/transaction rollback |
| AC3 | 충원→변경 순서에서 신규 참여자도 미응답, 변경→충원 순서에서 oldP 참가 거절; 두 변경 경쟁 한 건 성공; exact receipt/다른payload 거절; 잃어버린응답 재시도 단일P/jobs | 두 PG 연결의 잠금 순서·실제 T11/T09 명령, 성공 receipt와 저장 결과 일치 |
| AC4 | 방장 변경 입력·참가자 재동의·거절 재조율·stale DM 링크·캘린더 제거/복귀, UTC/LA 동일instant·SSR/reload/client·360/keyboard | 실제 PG/session/Server Functions 브라우저, 제품 성공 응답 mock 금지 |

caller rollback은 old phase/pointer/recruitment·old jobs와 new P/vote/jobs/receipt까지 검사한다. 명령 중 HTTP0을 확인한다. 확정 직후 탈퇴처럼 역사적 알림 행이 남는 정상 경우는 현재 유효 수신 대상과 구분하고 전송 직전 guard의 실제 결과를 검증한다.

- PRD AC1–AC4 → 아래 TASKS의 T12 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 게임·플레이 시간 변경, 자동 일정 추천.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.

## 병합 소스 대조 — 2026-11-05

- main `167b294`에서 `t12_source_alignment`의 읽기 결과를 확인했다. 기존 `proposeSchedule`의 availability/current round/교집합 검사는 T12에 적용하지 않는다. 새 명령은 같은 파일의 strict parser, 현재 참여자, 요청 enqueue, finalizer만 실제 공유 범위로 사용한다.
- `cancelProposalRequests`는 proposal-request만, `cancelScheduleReminders`는 reminder만 취소한다. T12는 이전 proposal의 event-confirmed까지 3개 kind·6개 recoverable 상태를 모두 무효화하고 lease를 비우는 처리가 추가로 필요하다. 새 요청 생성보다 먼저 실행하며 terminal 이력은 유지한다. 이것은 새 정책이 아니라 기존 ADR-0002 §5의 구현 범위다.
- server wrapper도 `rescheduleEvent` 이름으로 data {commandId,eventId,proposalId,startAt}를 받고 기존 ok/value/message envelope를 반환한다. module 반환은 기존 ProposalCommandResult/ProposalResult의 proposed 또는 final이며 정확한 새 proposal ID·시각·기한을 포함한다.
- T11 acceptFinalTime은 같은 event 잠금과 current final ID를 검사한다. 이 함수를 재제안 finalizer로 호출하지 않고, 선후 관계를 실제 별도 연결의 blocked PID로 검증한다.
- 화면은 현재 finalSchedule과 현재 host를 기준으로 변경 dialog를 열되 서버 권한 검사를 유지한다. 기존 ProposalCandidateForm은 교집합을 요구하므로 그대로 재사용하지 않는다. ScheduleTimeFacts·KST 변환·기존 Field/Dialog로 새 입력을 조합한다. 변경 처리 중 상세의 다른 변경 행동도 잠근다.
- 이전 제안 경로는 기존 stale/current link 처리를 사용한다. sourceRoundId는 초안 출처이며 새 시각 가능 여부의 증거로 사용하지 않는다.
