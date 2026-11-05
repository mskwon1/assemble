# ADR-0002: 확정 제안 원본을 조회하고 현재 참가자에게 미래 리마인더만 예약한다

- **상태**: Accepted
- **날짜**: 2026-11-05
- **작업**: issue-10-calendar-reminders · 브랜치 `feature/issue-10-calendar-notes`
- **관련**: 커밋 — · PR — · [GitHub #10](https://github.com/mskwon1/game-schedule-arrange/issues/10)

## 맥락 (Context)

T06의 outbox·lease·실패 기록과 T08의 달력 어댑터를 재사용한다. T09의 검토된 제안 계약은 `events.current_proposal_id`가 가리키는 제안의 시작·종료 시각을 확정 원본으로 정한다. 이 문서는 T09 구현 중 공개된 실제 finalizer 계약을 대조한 준비안이다. T09 병합 후 최종 소스와 다시 대조하고 별도 문서 검토를 통과한 뒤 구현한다.

## 결정 (Decision)

1. 캘린더용 일정 사본은 만들지 않는다. 활성 초대 회원의 조회에서 event와 current proposal이 모두 final인 일정만 반환한다. `[조회 시작, 조회 종료)`와 겹치는 일정을 조회하므로 전날 시작한 밤샘 일정도 포함한다. 과거 확정 일정 조회와 미래 알림 자격은 별도 조건이다.
2. 조회 인자는 offset이 명시된 ISO instant 두 개다. 실제 날짜, 시작 < 종료, 최대 93일을 검사한다. 93일은 월/주/목록을 지원하면서 무제한 조회를 막기 위한 작성자 기본안이다. 개인정보는 게임·시간·방장 표시명·참여 인원·본인 참여 여부로 제한하며 원본 가능 시간과 Discord 식별자는 내보내지 않는다.
3. FullCalendar Standard의 월/주/목록을 사용한다. 확정 시간은 읽기 전용이며 상세로 이동해 후속 행동을 한다. T08의 테마·토큰·KST 변환을 재사용한다. 모바일 기본은 목록, 데스크톱 기본은 월이다. 화면에서 월/주/목록을 직접 전환할 수 있다.
4. T09 공통 finalizer의 같은 트랜잭션 안에서 현재 참여자별 시작 24시간 전/1시간 전 작업을 생성한다. 하나의 서버 현재 시각을 기준으로 예약 시각이 엄격히 미래인 작업만 넣는다. 지나갔거나 현재와 같은 시각의 알림은 소급 예약하지 않는다. 확정 안내는 T09의 별도 알림이다.
5. 작은 events 내부 helper가 현재 event/proposal/participation을 확인하고 기존 `enqueueNotification`을 사용한다. 의미 키는 proposal + participation + offset이다. 현재 동의 generation을 기록한다. T11의 신규 참가자도 같은 helper를 사용하며 기존 참가자 작업을 다시 만들지 않는다. 현재 단계에는 사용하지 않는 범용 예약 프레임워크를 만들지 않는다.
6. 예약 리마인더 handler는 발송 직전 active member, 현재 participation, final event, 동일 current final proposal, 미래 시작을 다시 확인한다. 만료는 약속 시작이다. 예약 이후 재시도는 시작 이전까지만 허용한다. 과거 예약을 새로 만드는 소급 처리와 이미 예약된 작업의 제한된 재시도를 구분한다. 실제 문구는 한국 시간 날짜·시작·종료와 상세 링크를 사용한다.
7. 전체 취소·참가 취소·후속 재조율은 미발송 작업을 기존 outbox 취소 규칙으로 무효화하고 lease를 fencing한다. 이미 전달된 알림과 실패 이력은 보존한다. worker도 현재 상태를 재검증하므로 변경 직전 claim한 옛 작업을 다시 보내지 않는다. 이미 시작한 외부 HTTP를 되돌리는 보장은 하지 않는다.
8. 기존 T06 동의 철회·재동의 정책을 유지한다. 예약 시각 이후 새로 확인된 수신 준비로 과거 리마인더를 재생하지 않는다. 작업자 재시작·retry·provider 차단 처리는 기존 service가 책임진다. 웹 요청이나 브라우저 타이머가 DM을 발송하지 않는다.
9. T10a는 실제 PG와 외부 HTTP 대역을 사용하는 자동 검증, T10b는 승인된 시험 계정의 실제 DM 수신·실패 기록이다. T10a 병합만으로 실제 제공자 성공이나 전체 이슈 완료를 주장하지 않는다. 후속 T11–T13은 검증된 T10a를 사용할 수 있다.

## 고려한 대안 (Alternatives)

1. **캘린더 전용 테이블에 시각 복사** — 현재 제안과 동기화해야 하는 원본이 늘어 기각한다.
2. **확정이 늦어도 하루 전 안내 즉시 발송** — 이미 지난 알림을 보내지 않는 사용자 정책에 맞지 않아 기각한다.
3. **매번 전체 일정을 읽고 브라우저에서 필터링** — 접근 범위와 응답량을 서버에서 제한할 수 없어 기각한다.
4. **별도 예약 라이브러리 도입** — 이미 검증된 outbox와 재시도·lease 규칙을 중복하므로 기각한다.

## 근거 · 증거 (Rationale & Evidence)

- [PRD AC1–AC4](PRD.md), [ADR-0001](ADR-0001-implementation-boundary.md), [T09 확정 계약](../issue-9-proposal-consent/ADR-0002-proposal-transitions.md).
- 현재 `src/modules/notifications/service.ts`의 `enqueueNotification`, `runNotificationBatch`, `reevaluateReadiness`와 versioned `NotificationHandler`.
- 현재 `src/modules/events/notifications.ts`는 event별 handler가 현재 참여와 회차를 확인하고 실제 수신자를 해석하는 구조다.
- 현재 `src/routes/calendar.tsx`는 보호된 빈 화면이며 기능 검증 근거가 아니다. T09 함수와 T08 달력 경로는 병합된 소스로 다시 대조한다.

## 결과 (Consequences)

- **좋은 점**: 확정·예약의 원자성과 현재 시각·현재 참여에 대한 판단을 서버에서 유지한다.
- **트레이드오프 / 위험**: 시작 직전 확정하면 리마인더가 없을 수 있어 확정 안내와 화면에 실제 예약 여부를 구분한다. 외부 제공자 수락과 사용자 수신은 별도 근거다.
- **되돌리는 법 (rollback)**: 새 revert PR로 앱 변경을 되돌린다. 이미 저장된 outbox·제안 이력을 지우지 않으며 해당 kind를 보내지 않도록 기존 registry/운영 제어를 사용한다.
