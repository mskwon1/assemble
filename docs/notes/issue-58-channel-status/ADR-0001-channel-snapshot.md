# ADR-0001: 모집별 채널 상태를 현재 DB 스냅샷으로 동기화

- **상태**: Accepted
- **날짜**: 2026-11-16
- **작업**: issue-58-channel-status · 브랜치 `feature/issue-58-channel-status`
- **관련**: 커밋 — · PR —

## 맥락 (Context)

마감·응답·참가 취소·제안 거절·기간 변경이 서로 다른 업무 모듈에서 발생한다. 이 친구용 서비스에는 초 단위 현황이면 충분하며 모든 전이에 별도 외부 전송 결합을 추가할 필요가 없다.

## 결정 (Decision)

독립 worker가 5초마다 DB의 현재 상태를 읽고 fingerprint가 달라진 메시지만 변경한다. event당 binding 하나를 유지하며 새 회차도 같은 메시지를 재사용한다. 개별 가용 시간 테이블은 읽지 않는다. 설정과 binding 두 테이블을 추가하고 binding에 lease, 생성 시도 식별자·시각·결과 불명 상태를 영속화한다. 생성 결과 불명은 자동 POST 재시도하지 않는다. 관리자는 중복 위험을 확인한 재게시를 선택할 수 있다.

기존 명령 채널을 설정 활성화 시 저장하고 기본 꺼짐으로 둔다. 과거 조율은 소급 게시하지 않는다. 설정을 끄면 알려진 메시지를 중지 문구로 정리한다. 재활성화 전에 정리를 마쳐야 하며 다른 서버/채널로 묵시적 이동하지 않는다. 첫 생성의 참가자 태그만 호출을 허용하고 모든 PATCH는 `allowed_mentions.parse=[]`이다. 40명은 태그 100개와 본문 2,000자 한도 안에서 전원 식별을 보장하는 보수적 지원선이며 렌더된 본문도 별도 검증한다.

## 고려한 대안 (Alternatives)

- 업무 함수마다 enqueue: 즉시 반영되지만 여러 전이의 훅 유지·누락 위험이 커 기각.
- 회차별 메시지: 이전 회차와 현재 회차가 섞이고 반복 요청이 채널에 쌓이므로 기각.
- 기존 DM outbox 재사용: 수신자별 DM 수명과 공유 채널 메시지 수명이 달라 기각.
- 생성 실패 무조건 재시도: nonce 보장이 최근 수분으로 한정돼 늦은 재시작 중복 위험이 있어 기각.

## 근거 · 증거 (Rationale & Evidence)

기존 `src/modules/events/service.ts`, `availability.ts`, `proposals.ts`가 각 전이를 담당한다. `src/db/schema.ts`의 availability_responses.submittedAt으로 빈 제출도 식별한다. `src/worker/index.ts`는 독립 루프를 지원한다. `src/modules/discord-events/worker.server.ts`에 lease와 복구 선례가 있다.

[Discord Message API](https://docs.discord.com/developers/resources/message)는 사용자 태그, allowed_mentions, create/edit와 nonce의 최근 수분 중복 방지를 정의한다. [Channel API](https://docs.discord.com/developers/resources/channel)의 guild_id·type으로 대상 검증, [Rate Limits](https://docs.discord.com/developers/topics/rate-limits)의 retry_after를 따른다. 실제 제공자 동작은 미검증이다.

## 결과 (Consequences)

- **좋은 점**: 업무 서비스 무수정, 재시작 후 현재 상태 복원, 시간 정보 비공개, 같은 메시지 유지.
- **트레이드오프 / 위험**: 약 5초 지연과 소규모 DB 스캔. 불명확한 생성은 자동 복구 대신 관리자 재게시가 필요하다. 중지 정리 중 권한 오류는 관리자 조치가 필요하다.
- **되돌리는 법 (rollback)**: 관리자가 설정 중지 후 알려진 메시지의 정리를 확인한다. worker 루프를 비활성화해도 웹·DM·예약 이벤트는 유지한다. 추가 테이블을 즉시 파괴하지 않는다.
