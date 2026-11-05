# T11 소스 검토 — 초기 판정

- **검토일**: 2026-11-05
- **범위**: `src/modules/events/service.ts`, `src/server/events.functions.ts`, availability/proposal/reminder/notification 경계와 T11 PRD·TDD·ADR-0002
- **판정**: REQUEST CHANGES

이 기록은 구현 중인 초기 변경을 읽기 전용으로 검토한 결과다. 이후 수정이 이뤄져도 이 발견과 당시 위치는 보존하며, 해결 판정은 별도 재검토에서만 기록한다.

## 발견

### HIGH — 확정 후 재모집을 다시 마감할 수 없음

- **위치**: `src/modules/events/service.ts:90`, `:53-55`, `:120`
- `canClose`는 `open/final` 방장에게 true를 반환하지만 `closeEvent`는 `beginAvailabilityRound`를 호출한다. 후자는 `open/uncoordinated`만 허용하므로, 확정 후 빈자리 모집을 연 방장이 다시 모집을 마감하면 실패한다.
- **영향**: ADR-0002와 AC4의 “정원 도달 또는 수동 마감은 모집만 닫고 기존 시간·동의·알림을 유지” 계약을 충족하지 못한다.
- **필요 수정**: `open/final`을 별도 분기로 처리해 모집 상태만 `closed`로 갱신하고 proposal, 시간, vote, 기존 outbox를 변경하지 않는다. 실제 PG 검증으로 이 불변성을 증명한다.

### MEDIUM — 상세 DTO와 참가자 목록이 동일한 스냅샷이 아님

- **위치**: `src/modules/events/service.ts:125`
- `getEventDetail`은 summary와 participants를 기본 격리 수준의 별도 SELECT로 읽는다. 그 사이 `acceptFinalTime`이 커밋되면 `participantCount`·`canAcceptFinalTime`과 roster가 서로 다른 시점을 가리킬 수 있다.
- **영향**: T11 병합 소스 대조에 기록한 event/proposal/current roster의 일관된 snapshot 계약을 위반하며 UI가 오래된 참가 가능 상태를 보일 수 있다.
- **필요 수정**: repeatable-read 읽기 트랜잭션 또는 하나의 일관된 조회로 summary와 roster를 묶는다.

### MEDIUM — 신규 충원 확정 알림의 만료 정책이 기존 확정과 다름

- **위치**: `src/modules/events/service.ts:113-114`, 비교 기준 `src/modules/events/internal/proposal-transitions.server.ts:36`
- 기존 finalizer는 확정 안내의 만료를 시작 시각과 현재+24시간 중 이른 시각으로 제한한다. 신규 충원 경로는 시작 시각까지 두어 수신 준비 또는 제공자 장애가 길면 오래된 확정 안내를 늦게 재시도한다.
- **영향**: 같은 `event-confirmed.v1` 의미 키의 전달 정책이 경로마다 달라지고, 사용자가 이미 알고 있는 확정 시간을 한참 뒤에 다시 받는다.
- **필요 수정**: event lock 이후 한 번 잡은 `now`를 reminder와 confirmation에 함께 사용하고 기존 finalizer와 같은 만료 계산을 적용한다.

### MEDIUM — 필수 createdAt 데이터 계약 오류를 1970년으로 숨김

- **위치**: `src/modules/events/service.ts:120`
- 새 fallback은 non-null `created_at`이 누락되거나 조회 계약이 깨져도 1970년 날짜를 반환한다.
- **영향**: 요청 범위와 무관하게 DTO/query 결함을 감추고 사용자가 잘못된 날짜를 보게 한다.
- **필요 수정**: 기존처럼 직접 ISO 변환해 데이터 계약 오류를 드러낸다.

## 실행한 정적 검사

- `git diff --check`: 통과
- `pnpm typecheck`: 통과
- `pnpm lint`: 경고·오류 0

DB·브라우저 검증은 이 검토에서 실행하지 않았다. 전용 T11 통합 시험은 당시 작성 중이어서 이 판정의 통과 근거에 포함하지 않았다.

## 해결 상태

## 수정 후 소스 재검토 — 2026-11-05

변경 소스와 T11 웹 계약을 다시 읽었다. 이 재검토는 DB·브라우저 실행을 대신하지 않는다.

### 초기 발견 해결 확인

1. **HIGH: 확정 후 재모집 마감** — 해결됨. `closeEvent`는 `open/final`에서 모집 상태만 closed로 바꾸고 `beginAvailabilityRound`로 가지 않는다. proposal·vote·outbox를 변경하지 않는 전용 통합 시험도 추가됐다.
2. **MEDIUM: 상세 snapshot** — 해결됨. `getEventDetail`이 `REPEATABLE READ` 안에서 summary와 roster를 함께 읽는다. `activeMember`의 `FOR KEY SHARE` 때문에 readonly transaction을 쓰지 않은 점도 적절하다.
3. **MEDIUM: 신규 확정 안내 TTL** — 해결됨. `acceptFinalTime`은 lock 뒤 캡처한 `now`로 reminder와 confirmation을 함께 만들고, confirmation의 만료를 기존 finalizer처럼 시작 시각과 now+24시간 중 이른 시각으로 제한한다.
4. **MEDIUM: createdAt fallback** — 해결됨. 필수 createdAt의 직접 ISO 변환을 복원했다.

### 새 발견

#### MEDIUM — 잠정 제안이 이미 시작했을 때도 재오픈 버튼이 노출됨

- **위치**: `src/modules/events/service.ts:120-122`
- `canReopen`은 `final.starts_at`만 읽어 시작 시각을 판단한다. `phase='proposed'`에서는 현재 proposal이 pending이므로 left join 결과가 null이다. 기간 종료 전이지만 제안 시작 시각이 지난 경우, 서버의 `reopenRecruitment`는 `events.current_proposal_id`를 직접 읽어 거절하지만 UI는 `canReopen: true`를 반환해 방장에게 버튼을 보인다.
- **영향**: AC1의 이미 시작한 약속 재오픈 불가 계약과 웹의 최신 상태 안내가 불일치한다. 사용자는 가능한 행동으로 표시된 작업을 눌러 오류를 받는다.
- **필요 수정**: DTO 조회에 current proposal의 시작 시각을 포함해 final/proposed 모두 같은 시작 경계를 `canReopen`에 적용한다. finalSchedule 공개는 final 상태로 계속 제한한다.

### 웹 소스 확인

- 확정 시간 수락은 loader가 보여 준 `finalSchedule.proposalId`를 그대로 command payload에 고정한다. 새 proposal ID로 자동 치환하지 않는다.
- 네트워크 실패와 서버 거절은 dialog를 닫지 않고 같은 command ID/payload로 재시도한다. 상위 `busy` 상태가 모든 변경 행동을 hydration 전과 요청 중에 잠근다.
- 최종 일정은 공통 `ScheduleTimeFacts`로 시작·종료·플레이 시간을 각각 Asia/Seoul 표기로 보여 주므로 밤샘 일정도 혼동하지 않는다.

### 정적 검사

- `pnpm typecheck`: 통과
- `pnpm lint`: 경고·오류 0
- `git diff --check`: 이전 검토에서 통과; 이번 재검토에서는 코드 수정 없이 소스와 정적 검사만 확인했다.

## 현재 판정

초기 네 건은 해결됐지만, 새 MEDIUM을 수정·검증하기 전에는 소스 승인을 내릴 수 없다. 이 기록은 formal verifier의 실제 PostgreSQL·브라우저 검증을 대체하지 않는다.

## 최종 소스 재검토 — 2026-11-05

- **MEDIUM: 잠정 제안 시작 후 재오픈 노출** — 해결됨. `eventSelect`이 현재 proposal의 시작 시각을 별도로 조회하고, `canReopen`은 final/proposed를 구분하지 않고 그 current 시작 경계로 판정한다. finalSchedule 공개는 final proposal일 때만 유지된다.
- 확정 후 수동 마감은 모집 상태만 닫고, 재오픈과 신규 동의는 현재 proposal ID·event lock·같은 command ID 재시도 경계를 유지한다.
- 상세 화면은 loader가 보여 준 finalSchedule proposal ID를 바꾸지 않고 재시도에 재사용한다. 서버 거절·네트워크 실패는 성공처럼 닫지 않고 최신 상태 확인을 제공한다. 공통 일정 요약은 시작·종료·플레이 시간을 각각 한국 시간으로 표시한다.
- 360px에서 dialog 행동 영역과 일정 요약은 한 열로 전환하며, 공통 버튼의 최소 터치 높이를 유지한다.
- `pnpm typecheck`, `pnpm lint`, `git diff --check`를 이 재검토에서 다시 실행해 통과했다. DB·브라우저 검증은 실행하지 않았다.

## 최종 판정

**SOURCE APPROVE.** 초기 다섯 발견은 현재 소스에서 해결됐고 새 actionable blocker는 찾지 못했다. 이 승인은 실제 PostgreSQL/브라우저 수용 기준, 알림 전달, 경합 검증을 위한 독립 formal verifier 판정을 대체하지 않는다.
