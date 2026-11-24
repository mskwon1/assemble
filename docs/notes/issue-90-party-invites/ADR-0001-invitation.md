# ADR-0001 — 모집 초대 전송

- 상태: Accepted
- 날짜: 2026-11-24

## 맥락 (Context)

초대 자체는 참가 신청이 아니다.

## 결정 (Decision)

기존 notification_outbox에 모집·수신자당 한 행을 저장하고 상태와 중복 방지에 사용한다. Discord 사용자 표기와 parse 빈 배열을 결합한다.

## 고려한 대안 (Alternatives)

별도 초대 테이블은 같은 수신자와 수명주기를 중복 저장한다. 방장의 표시 이름을 복사하면 Discord 프로필로 연결되지 않는다.

## 근거 · 증거 (Rationale & Evidence)

notifications/service.ts의 enqueueNotification이 kind, semantic_key, recipient_key 고유 제약으로 중복 삽입을 건너뛴다. discord-client.ts는 이미 자동 멘션 알림을 억제한다.

## 결과 (Consequences)

기존 행을 보존하는 동안 재초대하지 않는다. 추후 outbox 보존 정책 변경 시 초대 중복 키도 보존해야 한다. 되돌릴 때 신규 초대를 중단하고 대기 건을 취소할 수 있다.
