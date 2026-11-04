# ADR-0002: 알림 처리기와 실제 수신자·제공자 제어 경계

- **상태**: Superseded by ADR-0003
- **날짜**: 2026-11-04
- **작업**: issue-6-notification-worker · 브랜치 `feature/issue-6-notification-worker`
- **관련**: [GitHub #6](https://github.com/mskwon1/game-schedule-arrange/issues/6), [TDD.md](TDD.md)

## 맥락 (Context)

T06은 모집 알림보다 먼저 구현하는 공통 작업자다. 실제 사건별 유효성은 T07 이후가 소유한다. 확정 후 방장 양도에서도 방장 대상 알림은 발송 시점의 현재 방장에게 가야 하고, Discord 재연결은 이전 대상의 작업을 그대로 보내면 안 된다. T04 확인 DM의 원문 토큰은 DB에 저장하지 않는다.

## 결정 (Decision)

공통 runner에 종류별 준비 함수를 주입한다. T06 production registry에는 가짜 알림 종류를 넣지 않으며, 실제 종류는 첫 사용 작업에서 등록한다. 테스트 전용 handler와 외부 HTTP 대역으로 공통 runner를 검증한다. 알 수 없는 종류는 격리하고 전송하지 않는다.

의미 키의 수신자 부분은 `recipient_key`이며, handler가 현재 실제 member를 해석한다. enqueue는 현재 member/binding revision snapshot도 함께 저장한다. 발송 직전에 현재 회원·수신 동의·연결 확인과 사건을 다시 검사하고, 같은 회원의 재연결과 현재 방장처럼 의도적으로 다른 회원이 되는 경우를 구분한다. Discord ID와 DM 본문은 outbox에 저장하지 않는다.

runner가 매 polling에서 미래 작업과 paused_binding을 재평가한다. 새 revision을 예정 시각 전에 확인한 유효 작업만 상태·revision을 원자적으로 되돌려 발송 대상에 넣는다. 예정 시각 뒤 확인된 같은-member 작업은 cancelled(missed_after_reconnect)로 종료한다. T04 확인 요청이 outbox를 직접 수정하는 결합은 만들지 않는다.

한 전달 cycle은 DM 채널 생성과 메시지 전송을 포함하고 전체 8초 deadline을 공유한다. 최초 1회와 재시도 최대 5회, 총 6 cycle로 제한한다. 전역 429와 401 중단 상태는 작업자와 T04 직접 확인 DM이 같은 gateway에서 확인한다. T04 확인 DM은 outbox로 옮기지 않는다.

## 고려한 대안 (Alternatives)

1. **T04 확인 DM을 큐에 넣기** — 지연 발송을 위해 원문 확인 토큰을 보존하거나 발급 시점을 바꿔야 한다. 기존 hash-only 경계를 유지한다.
2. **T06에 모집 알림을 먼저 구현** — 사건 상태와 첫 사용 이슈의 소유 범위를 흐린다. 테스트용 registry로 기반만 검증한다.
3. **수신 member를 의미 키에 고정** — 양도 후 현재 방장을 동적으로 해석하기 어렵다. opaque recipient key와 실제 발송 member를 분리한다.

## 근거 · 증거 (Rationale & Evidence)

- [아키텍처](../../architecture.md)의 현재 방장 해석·lease fencing·외부 HTTP 경계.
- [Discord API 근거](../issue-4-discord-readiness/API-RESEARCH.md)의 두 단계 DM·rate limit·nonce 한계.
- 독립 architect `t06_worker_boundary_advice`가 cycle·수신자 snapshot·현재 revision 확인 시각·대상별 nonce 계약을 CLEAR로 검토했다. 상세 상태 계약은 TDD에 둔다.

## 결과 (Consequences)

- **좋은 점**: T06의 기반 범위를 지키며 재시작·경쟁·대상 변경을 실제 PG로 시험할 수 있다. 확인 토큰을 큐에 복제하지 않는다.
- **트레이드오프 / 위험**: 종류별 handler와 운영자 resume 절차가 필요하다. 외부 수락 후 결과 기록 전에 종료하면 중복 도착할 수 있다. nonce도 짧은 중복 완화일 뿐이다.
- **되돌리는 법 (rollback)**: 작업자를 정지하고 outbox를 보존한다. 기존 작업을 삭제하거나 일괄 성공 처리하지 않는다. 호환되는 runner로 재개할 때 현재 사건·대상·기한을 다시 검사한다.
