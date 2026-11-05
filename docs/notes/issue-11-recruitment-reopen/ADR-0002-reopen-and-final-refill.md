# ADR-0002: 재오픈은 모집만 열고 확정 시간 충원은 새 참여에 동의를 결합한다

- **상태**: Accepted
- **날짜**: 2026-11-05
- **작업**: issue-11-recruitment-reopen · 브랜치 `feature/issue-11-recruitment-reopen`
- **관련**: 커밋 — · PR — · [GitHub #11](https://github.com/mskwon1/game-schedule-arrange/issues/11)

## 맥락 (Context)

T09 작성 소스는 `events`의 모집 상태와 일정 phase를 나누고, 현재 회차·제안 포인터와 참여 이력을 보존한다. 현재 `joinEvent`와 `closeEvent`는 uncoordinated 모집을 닫을 때 새 시간 입력 회차를 만든다. 이 동작을 final 충원에도 적용하면 이미 확정한 시간을 잃는다. T10의 미래 리마인더 helper는 아직 구현 전이다. 이 문서는 준비안이며 T09/T10a 병합 소스 대조와 독립 문서 검토 뒤 구현한다.

## 결정 (Decision)

1. 방장 전용 `reopenRecruitment`는 빈자리가 있고 현재 모집이 closed인 경우만 새로 수행한다. 탈퇴는 모집을 자동으로 열지 않는다. cancelled, 정원 충족, 이미 열린 모집, 기간이 끝났거나 지정된 약속이 이미 시작한 경우는 거절한다. exact receipt 재생은 현재 상태 검사보다 먼저 처리한다.
2. availability/proposed의 재오픈은 `recruitment_status=open`, `phase=uncoordinated`로 전환한다. 이전 회차는 닫고 pending 제안은 cancelled로 종료하며 current proposal은 비운다. 이전 요청은 recoverable 상태만 취소하고 lease를 무효화한다. 새 입력 회차·기한·요청은 이때 만들지 않는다.
3. 이전 current round 포인터는 닫힌 초안 원본으로 보존한다. 재마감할 때만 새 24시간 회차를 만들고, 계속 참가 중인 동일 participation의 draft 범위를 복사한다. 새 응답의 submitted_at은 null이고 submitted 범위·옛 동의는 복사하지 않는다. 탈퇴 후 재참가자는 새 participation이므로 옛 초안과 동의를 물려받지 않는다. 원본 이력은 삭제하지 않는다.
4. final의 재오픈은 모집 상태만 open으로 바꾼다. current final proposal, 정확한 시각, 기존 동의, 캘린더와 기존 참가자의 알림 작업을 그대로 유지한다. 다시 닫거나 마지막 자리가 채워져도 모집만 닫으며 시간 입력을 시작하지 않는다.
5. 보통 참가 `joinEvent`와 별도로 `acceptFinalTime({commandId,eventId,proposalId})`를 제공한다. event 잠금 이후 활성 회원·수신 준비·빈자리·open/final·현재 final proposal·미래 시작을 확인한다. 신규 participation과 그 참여의 agree, 해당 신규 참가자의 확정 안내 및 미래 리마인더를 한 transaction에 기록한다. 사용자가 확인한 proposalId가 달라졌으면 실패시키고 최신 시간 확인을 요구한다.
6. 새 명령은 기존 activeMember/existingCommand/saveResult/withEventTransaction을 사용한다. 같은 payload 재시도는 원래 결과를 반환하고 다른 payload의 같은 command ID는 거절한다. event row lock으로 마지막 자리 경쟁·재마감·전체 취소를 직렬화한다. 외부 HTTP는 명령 transaction에서 실행하지 않는다.
7. 초대된 활성 미참가자도 모집 상세에서 현재 final 시각을 읽을 수 있게 최소한의 일정 요약을 DTO에 포함한다. 원본 가능 시간, 다른 사람의 응답 상세, 과거 proposal 목록은 공개하지 않는다. 기존 참가자 전용 제안 화면의 권한을 넓히지 않는다.
8. T10의 enqueue helper를 신규 participation 한 건으로 호출한다. 신규 확정 안내도 기존 kind·의미 키를 사용하며 전체 finalizer를 재호출하지 않는다. 이미 지난 리마인더는 소급 생성하지 않는다. 기존 참가자 작업의 상태·예약시각·시도 이력을 바꾸지 않는다.

## 고려한 대안 (Alternatives)

1. **재오픈 직후 새 입력 요청 발송** — 모집이 끝나기 전에 사람마다 다른 회차를 입력하게 되고 재마감의 새 24시간 정책과 충돌해 기각한다.
2. **기존 join에 final 허용 boolean 추가** — 정확한 시각에 동의했다는 명령 의도가 흐려져 별도 함수를 선택한다.
3. **충원 때 전원 동의·안내 재실행** — 기존 확정 시간을 유지하고 새 참가자만 동의한다는 요구와 달라 기각한다.
4. **이전 참여 행 재활성화** — 이전 동의·초안·알림을 새 참여로 오인할 수 있어 새 participation을 만든다.

## 근거 · 증거 (Rationale & Evidence)

- 사용자 확정: 빈자리는 방장이 재오픈하고, 최종 확정 후 충원은 확정 시간을 유지하며 새 참가자만 동의한다.
- [PRD AC1–AC5](PRD.md), [ADR-0001](ADR-0001-implementation-boundary.md), [T10 준비 계약](../issue-10-calendar-reminders/TDD.md).
- 실제 T09 작성 소스 `service.ts`의 beginAvailabilityRound/joinEvent/lockedEvent, `proposals.ts`의 draft-only 재조율, `proposal-transitions.server.ts`의 확정 안내, active participation 유니크 인덱스. T10 구현 API는 후속 소스 대조 대상이다.

## 결과 (Consequences)

- **좋은 점**: 모집과 일정 상태를 분리하고 이미 확정된 사람의 약속을 보존한다.
- **트레이드오프 / 위험**: 닫힌 current round가 초안 원본으로 남을 수 있으므로 회차 조회·수정은 phase와 closed_at을 함께 검사해야 한다. UI 비활성화에 의존하지 않는다.
- **되돌리는 법 (rollback)**: 별도 revert PR로 변경을 되돌리고 신규 참여·동의·알림 이력은 삭제하지 않는다. 이미 충원된 약속은 기존 상세에서 조회할 수 있어야 하며 데이터 변경이 필요하면 보완 migration으로 처리한다.
