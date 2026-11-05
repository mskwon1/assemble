# ADR-0002: 확정 시간 변경은 현재 제안을 비교하고 새 동의 집합을 만든다

- **상태**: Accepted
- **날짜**: 2026-11-05
- **작업**: issue-12-reschedule · 브랜치 `feature/issue-12-reschedule`
- **관련**: 커밋 — · PR — · [GitHub #12](https://github.com/mskwon1/game-schedule-arrange/issues/12)

## 맥락 (Context)

T09가 main `16af3b4`에 병합돼 current proposal·불변 시각·현재 참여자 동의·공통 finalizer를 제공한다. T10의 예약 helper와 T11의 확정 빈자리 충원은 아직 구현 전이다. 시간 변경은 이 경계들을 함께 사용하므로 T10a/T11 병합 소스 대조와 독립 문서 PASS 뒤 구현한다. 이번 문서는 원래 PRD의 새 잠정 제안 규칙을 구체화한다.

## 결정 (Decision)

1. 별도 방장 명령 `rescheduleEvent({commandId,eventId,proposalId,startAt},context)`를 둔다. event 잠금 → 활성 actor/정규화된 exact receipt → 현재 방장·event final·현재 final proposal ID → 새 시각 검증 순서다. 현재 추가 모집이 열렸더라도 같은 transaction에서 모집을 닫는다.
2. 새 시각은 offset ISO를 strict 검증하고 한국 시간 30분 경계의 미래 시작으로 제한한다. 플레이 시간은 기존 공고 값으로 계산한다. 첫 버전의 작성자 기본안은 기존 주/월 기간 안에서 시작·종료가 모두 맞고 기존 시작과 다른 시각만 허용하는 것이다. 공고 기간·게임·플레이 시간 변경은 이 명령에 넣지 않는다. 현재 약속 시작이 이미 지났더라도 새 미래 시각으로 명시적으로 복구하는 것은 허용한다.
3. 최초 제안과 달리 과거 availability의 전원 제출·교집합을 새 시각의 승인으로 사용하지 않는다. 충원된 사람은 해당 회차를 입력하지 않았을 수 있다. 새 잠정 시각에 현재 전원이 다시 동의하는 절차로 유효성을 확인한다. sourceRoundId는 이전 제안의 초안 출처를 보존하는 값이며 새 시각에 동의했다는 근거가 아니다.
4. 새 proposal을 만들고 현재 방장 participation의 agree만 기록한다. 기본 기한은 T09와 같은 min(now+24h,newStart)다. current proposal 포인터를 새 ID로 바꾸고 phase=proposed, 모집=closed로 저장한다. old final proposal과 동의 행은 과거 이력으로 보존하지만 새 집계·조회에는 포함하지 않는다. 방장 1인만 남았다면 같은 공통 finalizer로 바로 final이 될 수 있다.
5. 이전 제안에 속한 미발송 요청·확정 안내·예약 리마인더는 recoverable 상태만 취소하고 lease를 무효화한다. delivered/terminal failure 등 이력은 보존한다. old job의 handler도 현재 proposal/phase를 재검사한다. 이미 시작한 외부 HTTP를 되돌린다고 보장하지 않는다.
6. 새로운 미응답 현재 참여자에게 T09의 동의 요청을 생성한다. 전원 동의 후의 확정 안내·미래 예약은 T09/T10 finalizer에 맡긴다. 새 요청부터 receipt까지 하나의 transaction이며 실제 HTTP는 worker에서 실행한다. 새 제안의 거절은 T09의 새 availability/draft-only 흐름을 그대로 사용한다.
7. 재시도는 동일 expected proposal·시각에 같은 command ID를 사용한다. 성공한 명령의 exact receipt는 이후 상태에서도 원래 결과를 돌려준다. 다른 command의 오래된 proposal ID는 거절한다. 클라이언트가 새 ID로 조용히 치환해 같은 변경/참가/동의를 재실행하지 않는다.
8. T11 acceptFinalTime과 같은 event 잠금으로 직렬화한다. 충원이 먼저 성공하면 그 신규 참여자도 새 동의 대상이다. 시간 변경이 먼저 성공하면 옛 시각에 대한 충원 요청은 실패한다. 시간 변경 명령은 빈자리가 있어도 모집을 자동으로 열지 않는다. 새 시각을 유지한 확정 빈자리 충원은 재확정 뒤 가능하다. pending에서 방장이 별도 재모집을 선택한다면 T11의 확정 전 규칙으로 제안을 종료하고 재마감 때 가능한 시간을 다시 받는다.

## 고려한 대안 (Alternatives)

1. **기존 proposal의 시각 수정** — 과거 동의가 어떤 시각을 뜻했는지 잃어 기각한다.
2. **변경 전에 항상 가능 시간부터 재수집** — 사용자가 정한 ‘새 시각에 대한 잠정 동의’ 흐름과 달라 기각한다. 거절된 경우에는 기존 재조율을 사용한다.
3. **옛 교집합을 그대로 새 시각 승인에 사용** — 새 참가자의 가능 시간이 없고 과거 입력일 수 있어 기각한다.
4. **추가 모집을 열어 둔 채 변경** — 옛 시각을 보고 참가하는 요청과 새 동의 대상이 어긋나므로 같은 event 잠금에서 닫는다.

## 근거 · 증거 (Rationale & Evidence)

- [PRD AC1–AC4](PRD.md), [현재 요구사항](../../requirements.md)의 확정 시간 변경·오래된 시각 참가 차단.
- T09 실제 `proposals.ts`, `internal/proposal-transitions.server.ts`, `notifications.ts`, strict ISO parser와 exact receipt.
- [T10 계약](../issue-10-calendar-reminders/TDD.md), [T11 계약](../issue-11-recruitment-reopen/TDD.md)은 준비 문서다. 실제 API·helper와 병합 후 대조한다.

## 결과 (Consequences)

- **좋은 점**: 과거 동의를 보존하면서 새 시각의 전원 동의를 분리하고 충원 경합에서도 사용자가 본 시각을 지킨다.
- **트레이드오프 / 위험**: 바꾼 시각이 과거 교집합에 없을 수 있으므로 UI는 추천된 공통 시간으로 표현하지 않는다. 기존 기간 밖 변경은 이 명령의 범위가 아니다.
- **되돌리는 법 (rollback)**: 새 revert PR로 기능을 되돌리고 old/new proposal·응답·알림 이력은 삭제하지 않는다. 새 잠정 제안은 기존 T09 화면에서 계속 응답할 수 있어야 한다.
