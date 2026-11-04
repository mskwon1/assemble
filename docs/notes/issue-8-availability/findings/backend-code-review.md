# T08a 서버 코드 검토

- **검토일**: 2026-11-05
- **범위**: T08a 스키마·migration·가능 시간 명령·알림 처리. T07 완료 기록과 T08b 웹 계약은 범위 밖이다.
- **실행 제약**: test PostgreSQL 55433·build·3100은 acceptance 담당이 독점 중이어서 이 검토에서는 실행하지 않았다. source/diff와 수정 파일의 정적 진단을 읽었다.

## Code Review Summary

**Files Reviewed:** 10
**Total Issues:** 1

### By Severity

- CRITICAL: 0
- HIGH: 1 (must fix)
- MEDIUM: 0
- LOW: 0

### Issues

#### [HIGH] 연장된 기한이 provider-pause 상태의 미발송 요청에 반영되지 않는다

- **File:** `src/modules/events/availability.ts:142-147`
- **Issue:** `setAvailabilityDeadline`의 첫 update는 `scheduled`, `retry_wait`, `paused_readiness`만 새 `expires_at`으로 바꾼다. 그러나 `paused_provider`도 아직 발송되지 않은 outbox 상태이며, readiness worker는 이 상태가 기한을 넘기면 `cancelled/expired`로 바꾼다 (`src/modules/notifications/service.ts:78-80,128-130`). 따라서 Discord credential/configuration 문제가 있던 동안 방장이 유효한 새 미래 deadline으로 연장해도, 해당 요청은 기존 deadline에서 만료되어 이후 provider를 복구해도 재전송할 수 없다.
- **Impact / root cause:** ADR-0002와 TDD의 “미제출 현재 참가자의 미발송 요청 만료 시각 갱신” 및 parent acceptance contract의 “all unsent”을 깨뜨린다. `paused_provider`를 pending state 집합에서 빠뜨린 상태-분류 누락이다. 이 상태는 `requeueBlockedNotification`으로만 다시 `retry_wait`가 될 수 있으므로, 이미 옛 기한을 지났다면 재큐도 거절된다.
- **Fix:** 만료 갱신 대상은 state/cycle을 보존한 채 redispatch 가능한 미발송 상태인 `scheduled`, `retry_wait`, `paused_readiness`, `paused_provider`, `blocked_unsupported_kind`, `leased`로 명시한다. `cancelled + expired`만 재활성화하고 delivered, 다른 취소 사유, `failed_terminal`(특히 cycle limit)은 되살리거나 cycle을 초기화하지 않는다. `leased`는 metadata update만으로 충분하지 않다. worker의 `prepare`가 claim 때 복사한 `job.expiresAt`으로 만료를 판단한다 (`notifications/service.ts:70-75`)는 stale-deadline race가 있으므로, prepare transaction에서 `id + lease_token + leased` row를 잠그고 fresh `expires_at`을 다시 읽은 뒤 handler/expiry 판단을 해야 한다. Worker는 event lock을 추가로 잡지 않아 deadline command의 event → outbox lock order를 역전하지 않는다.
- **Repro / regression proof:** 실제 PG fixture에서 availability request 하나를 `state='paused_provider', failure_code='configuration'`으로, round deadline보다 약간 이른 만료로 설정한다. host가 round deadline을 미래로 연장한 뒤 그 job의 `expires_at`이 새 deadline인지, cycle/state가 그대로인지 assert한다. 옛 deadline을 지난 뒤 provider 복구/requeue 시 request가 `expired`로 취소되지 않고 재개 가능한지도 고정한다. 별도로 old deadline으로 claim한 `leased` job을 prepare 전에 연장하여 stale in-memory expiry로 cancel하지 않음을 interleaving test로 고정한다.

### Reviewed regressions now addressed in source

- `getAvailability`는 `phase !== 'availability'` 또는 `closed_at` round를 current DTO로 반환하지 않는다 (`availability.ts:172-179`); acceptance가 실제 PG cancel-read case를 통과시켰다고 별도 기록했다.
- query는 repeatable-read transaction에서 event, participation, ranges, statuses를 읽어 mixed snapshot을 피한다 (`availability.ts:28,169-187`).
- submitted count/intersection은 current participation만 대상으로 한다 (`availability.ts:123-134`). 탈퇴자의 old range는 candidate set에 반영되지 않는다.
- normalized exact receipt는 current/deadline 검증 전에 재조회되고, draft upsert는 update timestamp를 갱신한다 (`availability.ts:72-103`).
- typed query DTO는 본인 range와 participant submitted status만 노출하며 다른 참여자의 raw range를 내보내지 않는다 (`availability.ts:17-23,178-186`).
- 정적 검토에서 modified server source에 하드코딩 credential, raw SQL interpolation of user input, silent command failure fallback은 확인하지 못했다. SQL user values are parameterized.

## Verification boundary

이 reviewer는 DB/build를 실행하지 않았다. acceptance 기록의 `14/14 availability`, `110/110 full`, typecheck/lint 결과는 별도 실행 증거이며 이 결함의 회귀 증거는 아니다. 위 HIGH를 고치고 해당 `paused_provider` PG case를 추가한 뒤, acceptance lane이 다시 검증해야 한다.

## Recommendation

**REQUEST CHANGES**
