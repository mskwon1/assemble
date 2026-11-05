# TDD — 재모집과 확정 빈자리 충원

- **작업**: issue-11-recruitment-reopen
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-11-recruitment-reopen` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md) · [ADR-0002](ADR-0002-reopen-and-final-refill.md) · [웹 계약](WEB-CONTRACT.md)

## 1. 개요 / 범위 (Overview)

재오픈 명령·화면, 확정 시간 참가 명령, 기존/신규 참가자의 응답·알림 처리.

## 2. 기술 목표 (Goals)

- 재오픈은 방장 선택이며 최종 확정 빈자리는 현재 시간을 신규 참가자가 받아들이는 방식으로만 채운다.

## 3. 배경 / 제약 (Context)

선행 이슈: #10의 로컬 구현 T10a. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 2026-11-05 T09 PR #38과 T10a PR #39가 병합된 main `1dfd7a5`에서 소스 경계를 대조했다. 앞선 조건부 독립 문서 PASS의 병합 소스 대조 조건을 충족했다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

host reopen → prefinal 회차 종료/draft 보존 또는 final 유지 → ordinary join 또는 acceptFinalTime(proposalId) → capacity close.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/events/service.ts` | reopenRecruitment/acceptFinalTime·재마감 분기·상세 DTO | 기존 lockedEvent/receipt/readiness 재사용; 새 함수 예정 |
| `src/modules/events/availability.ts`, `proposals.ts` | 닫힌 초안 원본과 현재 회차/참여 검증 | 기존 guard를 보존하고 재마감의 draft 복사 연결 |
| `src/modules/events/internal/proposal-transitions.server.ts` | 새 참여만 확정 안내 | 기존 enqueue 로직을 사용처에 맞춰 작은 helper로 분리 가능 |
| `src/modules/events/internal/reminders.server.ts` | 신규 participation의 미래 리마인더 | 병합된 T10 helper의 participationIds 필터 사용 |
| `src/server/events.functions.ts` | 인증 actor·입력 검증·웹 wrapper | 새 명령 두 개 연결 |
| `src/routes/parties/$eventId.tsx`, `src/components/parties/party-ui.tsx`, `src/components/scheduling/proposal-ui.tsx` | 재오픈/재마감·확정 시간 수락 UI | WEB-CONTRACT의 기존 상세 확장 |
| `tests/recruitment-reopen.integration.test.ts`, `tests/e2e/recruitment-reopen.spec.ts` | PG 전이·경합·브라우저 흐름 | 새 파일 예정 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

| 현재 상태 | 명령 | 저장 결과 |
| --- | --- | --- |
| closed/availability 또는 closed/proposed | reopenRecruitment | open/uncoordinated, 이전 round closed·pending proposal cancelled, current proposal null, 닫힌 current round는 draft 원본으로 유지 |
| open/uncoordinated | closeEvent 또는 정원 도달 ordinary join | closed/availability, 새 round(now+24h), 같은 현재 participation의 draft만 복사, 전원 미제출·새 요청 |
| closed/final | reopenRecruitment | open/final, 현재 proposal·시각·동의·기존 작업 유지 |
| open/final | acceptFinalTime | 새 participation + 현재 proposal agree + 신규 안내/미래 예약; 남은 자리에 따라 open/final 또는 closed/final |
| open/final | closeEvent | closed/final, 새 round/안내/리마인더 없음 |

기존 시간·응답 이력은 삭제하지 않는다. 재오픈은 빈자리가 있는 방장의 명시적 요청이어야 한다. 새 participant 행은 active 유니크 제약으로 중복을 막는다. 재오픈 자체는 참여 인원을 바꾸지 않고 가입 때 participant_version을 올린다. 종료된 기간, 취소 또는 이미 시작한 현재 proposal은 신규 재오픈/충원 대상이 아니다.

reopen/close/join/acceptFinalTime은 같은 event 잠금을 사용한다. 잠금 후 캡처한 now로 시작·기간 경계를 검사한다. exact receipt는 이후 상태에서도 원래 결과를 재생하며 다른 payload 재사용은 거절한다. 실패/rollback 시 참여·동의·포인터·outbox·receipt가 부분 저장되지 않는다.

## 7. API / 상호작용 (API & Interaction)

`reopenRecruitment({eventId,commandId},context)`와 `acceptFinalTime({eventId,proposalId,commandId},context)`를 별도 공개 명령으로 둔다. 기존 joinEvent는 ordinary 의도만 허용하고 final 충원으로 자동 전환하지 않는다. 반환은 저장 후 실제 phase/recruitmentStatus를 포함한 기존 EventCommandResult다. UI는 stale 결과를 새 proposalId로 자동 재시도하지 않는다.

EventSummary/상세 DTO에 `canReopen: boolean`, `canAcceptFinalTime: boolean`, `finalSchedule: {proposalId,startsAt,endsAt} | null`을 추가한다. 날짜는 ISO 문자열이다. finalSchedule은 현재 event의 final proposal에만 존재하며 명령은 별도 명시적 의도로 실행한다. current final 요약은 활성 초대 회원에게 공개하며 원본 가능 시간/응답 상세는 포함하지 않는다. 새 조회는 event·proposal·현재 인원이 일관된 snapshot이어야 한다.

병합된 `enqueueScheduleReminders(client, {eventId,proposalId,now,participationIds:[newParticipationId]})`를 호출한다. 필터 생략은 전원, 빈 배열은 아무도 예약하지 않는 기존 계약을 보존한다. 확정 안내도 같은 versioned kind/의미 키로 해당 새 참여 한 건에만 넣는다. 기존 finalizer는 전원 동의 판정용이므로 충원을 위해 다시 호출하지 않는다. 외부 HTTP는 worker가 실행한다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

| PRD | 직접 검증할 행동 | 근거 |
| --- | --- | --- |
| AC1 | 비방장/빈자리 없음/취소/시작 후/기간 종료 거절, 탈퇴 후 closed 유지, 명시적 재오픈·exact receipt | 실제 PG 명령·잠금 이후 시각 경계 |
| AC2 | availability와 proposed 각각 reopen 때 요청·lease 종료 및 새 round 없음; 재마감 때 새24h·현재 동일 participation draft-only, 새/재참여 옛초안 없음, 옛round/P 명령 차단 | 실제 source 명령/DB, 웹 재오픈→재마감→입력 |
| AC3 | final reopen/close에서 current P·time·기존 votes·calendar·outbox 전체 snapshot 유지, 신규참가/agree 원자 저장 | 실제 T10 calendar query·PG 비교·신규 확인 UI |
| AC4 | 마지막 자리 자동 close만 수행; 기존 참가자 outbox 및 attempt 불변, 신규 future24h/1h만 추가 | 미래 경계·신규/기존 대상별 DB 개수·시간 |
| AC5 | 두 신규 참가자의 마지막 자리 경쟁은 정확히 1명 성공, 성공 receipt와 현재 roster/vote 일치; stale proposalId 거절, 취소/재마감 경합의 실제 반환 상태; rollback 전 항목·HTTP0 | 서로 다른 연결·event lock·실제 명령/worker, 제품 성공 대역 금지 |

WEB-CONTRACT의 SSR/새로고침/client 이동·360px·키보드·UTC/미국 KST·잃어버린 응답 재시도·중복 클릭을 실제 브라우저로 검증한다. T12와의 시간 변경 경합은 T12에서 실제 명령끼리 추가하며 이번에는 잠금 아래 current proposal 검증과 stale ID 거절을 입증한다.

- PRD AC1–AC5 → 아래 TASKS의 T11 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 확정 시간 변경·방장 양도·대기열.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.

## 병합 소스 대조 — 2026-11-05

- 기준 main `1dfd7a5`: event row lock·exact receipt·active/readiness 경계를 그대로 사용한다. `lockedEvent`가 아직 period 종료 시각을 반환하지 않으므로 잠금 이후 같은 client로 기간/현재 제안 시간을 읽어 검증한다.
- `beginAvailabilityRound`에 닫힌 이전 회차의 동일 활성 participation 초안 복사를 연결한다. `availability.ts`의 phase=availability/closed_at=null 가드를 유지해 닫힌 원본이 활성 입력으로 노출되지 않게 한다. 거절 시 즉시 새 회차를 만드는 기존 T09 `reopen`은 다른 동작이므로 바꾸지 않는다.
- 기존 finalizer는 전원 대상이다. 신규 충원의 확정 안내는 기존 kind/의미 키를 보존한 작은 enqueue helper로 공유할 수 있지만 finalizer 자체는 호출하지 않는다.
- 이전 요청 취소는 6개 recoverable 상태만 대상으로 lease를 비운다. delivered/cancelled/failed_terminal 이력을 보존한다. 현재 reminder/confirmed handler의 현재 proposal·참여 검증을 재사용한다.
- 현재 상세는 summary와 roster를 별도 읽는다. T11에서는 final summary·인원·참가자 데이터가 같은 snapshot이 되도록 조회를 보강한다. 서버 wrapper는 기존 server-only 동적 import를 유지한다.

공통 일정 표현은 `ScheduleTimeFacts`를 잠정 응답과 확정 상세에서 재사용한다. `ConfirmAction`은 실패 결과(false)에 dialog를 유지하고 오류/새로고침 경로를 dialog 안에서 표시한다. 기존 void 성공 사용처의 닫힘 동작은 유지한다.
