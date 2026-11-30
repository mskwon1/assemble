# ADR-0001 — PostgreSQL 작업 기록과 SQS 기동 신호

상태: Accepted · 2026-11-30

## 맥락 (Context)
웹 요청과 분리된 기존 작업자는 DB에서 실행할 일과 재시도 시점을 선점한다.
## 결정 (Decision)
서울 HTTP API·Lambda, 정적 자산용 비공개 S3와 CloudFront, Supabase 트랜잭션 풀러를 사용한다. SQS에는 고정 기동 신호만 넣는다. 웹 요청에 제한된 시간만 쓰고 DB에 기록된 작업은 분당 점검이 복구한다. Steam은 별도 주기로 호출한다. Terraform으로 AWS 리소스를 선언한다.
## 고려한 대안 (Alternatives)
상시 VM은 기존 배포가 간단하다. 전 작업의 분당 폴링은 Discord 조작 뒤 대기 시간이 길다.
## 근거 · 증거 (Rationale & Evidence)
[Discord 응답 기한](https://docs.discord.com/developers/interactions/receiving-and-responding) · [Lambda의 SQS 재시도](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html) · [DB 연결](https://supabase.com/docs/guides/database/connecting-to-postgres)
## 결과 (Consequences)
DB가 중복 선점과 외부 전송 복구의 기준이다. 큐와 스케줄을 중단하고 기존 워커로 돌아갈 수 있다. 외부 응답의 정확히 한 번 전송까지 보장하지 않는다.
