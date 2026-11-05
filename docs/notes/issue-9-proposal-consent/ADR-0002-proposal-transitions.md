# ADR-0002: 제안의 시간과 현재 참여자의 동의를 한 트랜잭션으로 확정한다

- **상태**: Accepted
- **날짜**: 2026-11-05
- **작업**: issue-9-proposal-consent · 브랜치 `feature/issue-9-proposal-consent`
- **관련**: 커밋 — · PR — · [GitHub #9](https://github.com/mskwon1/game-schedule-arrange/issues/9)

## 맥락 (Context)

T08 서버가 main `136b857`에 병합됐다. 현재 `events.phase` DB 제약은 proposed/final을 허용하지만 제안 테이블·포인터와 웹 상태는 아직 없다. T08b 웹이 병합된 뒤 그 화면에서 제안하고 현재 참가자 전원 동의를 받는다. 방장 본인의 제안은 동의이며 희망 최소 인원은 확정 조건이 아니다.

기존 `leaveEvent`도 현재 참여자 집합을 바꾸므로, 마지막 동의 명령만 확정 여부를 계산하면 탈퇴 뒤 전원 동의가 성립한 약속이 잠정 상태에 남는다. 알림은 같은 트랜잭션에 저장하고 현재 제안·참여·기한을 발송 직전에 다시 검증해야 한다.

## 결정 (Decision)

1. `event_schedule_proposals`에 event/source round/proposer participation/start/end를 기록한다. 시간과 제안자 사실은 변경하지 않는다. 응답 기한과 pending/final/rejected/cancelled 생명주기는 별도 mutable 필드로 관리한다. `events.current_proposal_id`가 현재 대상을 가리키며 과거 행은 보존한다.
2. `proposal_responses`는 `(proposal_id, participation_id)`를 유일하게 한다. 제안 시 현재 방장 참여 ID의 agree를 넣는다. 현재 참여자가 명시적으로 동의한 경우만 전원 조건에 포함한다. 같은 agree 반복은 새 동의로 세지 않는다. pending 제안에서 reject는 기존 agree를 명시적으로 철회하고 재조율하는 행동이며, 이 경우에만 본인 응답을 reject로 바꾼다. final 제안은 이 명령으로 바꾸지 않는다.
3. 기존 공고 잠금 → actor/command receipt → 현재 상태/참여 검증 → 변경/outbox/receipt 순서를 사용한다. 같은 actor·command와 정규화된 payload는 이전 결과를 반환하며, 다른 payload 재사용은 거절한다. 외부 트랜잭션과 rollback을 그대로 지원한다.
4. `proposeSchedule`은 현재 회차와 현재 참가자 전원의 제출을 읽고 공통 구간을 다시 계산한다. 입력 start와 변경 불가능한 공고 duration으로 end를 계산하며 미래·30분 경계·단일 공통 구간 포함을 확인한다. 이미 전원이 제출한 회차의 입력 기한이 지났다는 이유만으로 방장 제안을 막지 않는다.
5. 공통 내부 함수 `finalizeProposalIfUnanimous`를 제안·동의·탈퇴·기한 연장에서 호출한다. 같은 proposal의 현재 참여자 전원 동의와 시간 유효성을 만족할 때만 한 번 final로 바꾸고 확정 안내를 넣는다. 한 명인 방장도 이 경로를 사용한다.
6. 한 명의 거절은 proposal을 rejected로 닫고 새 availability round를 만든다. 현재 참여자별 기존 초안만 새 회차로 복사하고 submitted는 초기화한다. 새로운 기본 24시간 입력 기한과 전원 요청을 만들며 이전 제안 요청과 동의를 무효화한다. 지난 응답 링크는 현재 제안이나 새 회차에 자동 응답하지 않는다.
7. 실제 두 호출자가 공유하는 조율 시작·초안 승계·확정 처리를 작은 server-only 내부 함수로 분리한다. 공개 events/proposals/availability 서비스끼리 순환 호출하는 구조나 범용 상태 머신 엔진을 추가하지 않는다.
8. 제안 요청과 최종 확정 안내는 versioned notification handler로 등록한다. 현재 proposal/participation/응답/기한과 final 여부를 조회한다. 이미 발송을 시작한 외부 HTTP를 되돌리는 보장은 하지 않는다. DM 버튼은 D03, 예약 리마인더는 T10에서 추가한다.

9. 제안 응답 기한의 작성자 기본안은 `min(서버 현재 시각 + 24시간, 약속 시작)`이다. 시작까지 24시간이 안 남으면 그 이유를 제안 확인과 응답 화면에 설명한다. 변경 가능한 기한도 `현재 시각 < 기한 <= 시작`만 허용한다. 이는 새로운 사용자 확정 요구사항이 아닌, 기본 24시간과 시작 전 확정을 양립시키는 세부 설계다. T08의 시간 입력 기한은 그대로 24시간이다.
10. agree와 모든 final 전이는 기한·시작 이전에만 가능하다. 시간 경과는 상태·동의·참여를 자동 변경하지 않는다. pending 제안에 대한 명시적인 reject는 기한/시작 이후에도 허용해 새 조율로 복구한다. 현재 방장의 자동 agree에도 같은 reject 규칙을 적용하며 웹에는 “가능한 시간 다시 받기”로 표시한다. 이미 시작했으면 연장 대신 재조율 또는 전체 취소를 제공한다. 오래된 proposal/participation은 이 복구에도 사용할 수 없다.

11. 제안 생성은 `events.phase=proposed`, 새 current proposal과 닫힌 source round를 같은 transaction에 기록한다. 거절/재조율은 `events.phase=availability`, 새 current round, current proposal null을 함께 기록한다. 공통 finalizer는 `events.phase=final`과 동일 proposal의 final 상태를 함께 기록한다. 1인 제안도 이 전이를 거친다. leave/기한 연장 결과와 receipt는 전이 이후의 실제 phase를 반환하며 읽기 전의 phase를 재사용하지 않는다. 각 상세 포인터·결과 규격은 TDD §6–§7 표를 따른다.

## 고려한 대안 (Alternatives)

1. **제안과 확정 일정의 시간 사본을 각각 저장** — 동의 대상과 캘린더 시간의 동기화 책임이 늘어난다. 동일 proposal 행을 확정의 원본으로 사용한다.
2. **마지막 동의 명령에서만 확정 처리** — 탈퇴로 전원 조건이 성립하는 경우와 기한 연장 후 재평가를 놓치므로 기각한다.
3. **기존 응답을 새 제안에 복사** — 확인한 시간과 다른 시간에 동의를 적용하므로 기각한다. 가능한 시간의 초안만 승계한다.
4. **제안 상태 전이 프레임워크 도입** — 현재 명령·트랜잭션 구조로 유효성을 보장할 수 있어 추가 추상화가 필요하지 않다.
5. **시작 이후에도 24시간 기한 유지** — 표시한 기한과 실제 응답 가능 시각이 달라진다. 별도 시작 guard를 숨기기보다 같은 실제 기한을 보여 준다. 모든 제안에서 사용자가 기한을 직접 입력하게 하는 방식도 기본 조작을 늘려 기각한다.

## 근거 · 증거 (Rationale & Evidence)

- [요구사항](../../requirements.md)의 시간 입력·일정 확정, 응답 기한, 참가 취소와 세부 기본 규칙.
- [PRD AC1–AC5](PRD.md), [TDD](TDD.md), [T08 저장 계약](../issue-8-availability/ADR-0002-response-storage-and-commands.md).
- `src/db/schema.ts`의 events·eventParticipations·availabilityResponses·eventCommands와 `src/modules/events/internal/command.server.ts`의 명령 receipt.
- `src/modules/events/availability.ts`의 현재 참가자 제출 집계·교집합, `src/modules/events/service.ts`의 공고 잠금·탈퇴·취소.
- 별도 `t09_current_code_map`이 위 현재 경계를 읽어 확인했다. 새 schema·함수·웹 흐름은 구현 예정이며 실행 성공의 근거가 아니다.

## 결과 (Consequences)

- **좋은 점**: 제안·동의·탈퇴가 같은 현재 참가자 집합과 시간 사실을 사용한다. 중복 확정과 과거 응답 재사용을 막는다.
- **트레이드오프 / 위험**: 제안 수집 기한과 실제 시작 시각을 함께 검사해야 한다. 공개 웹 응답에는 다른 사람의 원본 가능한 시간을 포함하지 않는다. 외부 DM 도착은 DB 원자성만으로 보장하지 않는다.
- **되돌리는 법 (rollback)**: 새 PR로 앱 변경을 되돌린다. 이미 생긴 제안·응답 이력은 삭제하지 않으며 필요하면 보완 마이그레이션과 점검을 수행한다. 과거 main·ADR 이력은 재작성하지 않는다.
