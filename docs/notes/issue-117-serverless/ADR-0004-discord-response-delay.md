# ADR-0004 — Discord 원본 응답 수정 시점

상태: Accepted · 2026-12-09

## 맥락 (Context)
[ADR-0002](ADR-0002-rollout.md)의 1초 지연은 빠른 Worker가 Discord의 최초 응답 등록을 앞지를 위험을 낮춘다. 사용자가 약 300ms로 단축해 경과를 보길 원한다.
## 결정 (Decision)
SQS는 즉시 기동한다. DB 접수 INSERT를 기준으로 300ms가 지난 뒤에만 Worker가 원본 응답을 수정한다. 명령 실행과 기동에 쓴 시간을 포함한다. 초기 404 재시도와 저장된 결과 재사용을 유지한다.
## 고려한 대안 (Alternatives)
SQS DelaySeconds는 정수 초를 사용한다. Web에서 대기하면 최초 응답까지 늦어진다. 큐 소비 시마다 고정 대기하면 오래된 작업까지 늦어지고 분당 복구나 다른 기동 신호가 먼저 처리할 수 있다.
## 근거 · 증거 (Rationale & Evidence)
[SQS 타이머](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_SendMessage.html) · [Discord 최초 응답과 원본 수정](https://docs.discord.com/developers/interactions/receiving-and-responding). DB 저장 시각은 Discord가 실제 수신한 시각의 근사치다. 300ms에서의 경합 빈도는 운영 관찰 대상이다.
## 결과 (Consequences)
최대 300ms 동안 Worker 실행 시간과 DB 연결을 사용한다. 대기 중에는 트랜잭션을 열어 두지 않는다. 중단 시 기존 lease 만료·재선점으로 저장된 응답을 복구한다. 로그는 수치와 범주만 남긴다. 장애 증가 시 이전 패키지로 복귀할 수 있다.
