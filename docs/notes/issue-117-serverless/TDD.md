# Lambda 배포 설계

## 1. 개요 / 범위 (Overview)
A1–A6. 기존 PostgreSQL 스키마와 웹·워커 서비스 함수를 재사용한다.
## 2. 기술 목표 (Goals)
동일 버전의 두 패키지, SQS 신호와 분당 복구, 안전한 계정 연결 및 실행 근거를 제공한다.
## 3. 배경 / 제약 (Context)
src/worker/index.ts의 무한 루프와 10,000건 Steam 페이지를 Lambda 제한 내 유한 배치로 전환한다. Discord 응답 내부 예산은 2.5초다.
## 4. 상위 설계 / 데이터 흐름 (High-Level Design)
CloudFront에서 /assets/*는 S3 OAC로, 나머지는 HTTP API로 전달한다. Nitro 응답을 준비한 뒤 성공한 변경 요청에만 짧은 SQS 신호를 보낸다. 대기 작업은 DB에 먼저 남는다. Scheduler가 매분 같은 DB를 확인하며 Steam만 별도 배치로 실행한다.
## 5. 핵심 모듈 / 컴포넌트 (Key Modules)
예정 경로 infra/aws에 Terraform과 운영 안내, scripts와 src/worker에 배포 빌드와 유한 작업 진입점을 둔다. 기존 상시 워커와 Lambda는 기존 배치 함수를 공유한다.
## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)
기존 작업 선점·lease와 Steam 커서를 유지한다. 정적 파일에만 공개 캐시를 사용한다. 웹 쿠키·인증·Discord POST는 캐시하지 않는다.
## 7. API / 상호작용 (API & Interaction)
A6 [300ms 결정](ADR-0004-discord-response-delay.md). type 5 기동 신호는 즉시 발행한다. 접수 INSERT의 statement_timestamp()를 created_at과 updated_at에 사용한다. 전달 직전 기존 조회에서 DB 시각 기준 경과 시간을 구하고 300ms 중 남은 시간만 트랜잭션 밖에서 기다린다. 기동 신호와 분당 복구가 같은 함수를 사용한다. Worker 로그에는 전달 시도별 경과 시간, 대기 시간, HTTP 상태와 초기 404 여부를 기록한다.
HTTP API v2의 원본 바디와 쿠키를 Nitro에 전달한다. Discord의 지연 응답을 알리는 type 5는 빠르게 큐로 전달하며 PING·자동완성은 그대로 돌려준다. 메시지 유실·큐 실패 시 1분 스윕, 중복 시 DB 선점을 사용한다.
## 8. 보안 · 성능 고려 (Security / Performance)
SSM Standard SecureString 단일 JSON을 런타임 IAM으로 가져오고 프로세스에 캐시한다. 공개 origin은 IaC가 제공한다. 워커 횟수와 동시 실행을 제한하고 DLQ와 유한 로그 보관을 둔다. 운영 표준의 postgres TLS와 Data API 노출을 점검한다.
## 9. 테스트 전략 (Testing)
A6 패키지에서 Discord와 웹의 큐 지연 0초 및 즉시 응답 경로를 확인한다. PostgreSQL 통합 시험으로 빠른 명령의 전달 시각과 오래된 명령의 추가 대기 여부, 404 재전달 시 업무 실행 횟수를 확인한다. 운영은 배포 전후의 지연 분포와 실패 건수, 배포 후 초기 404 로그를 확인하고 표본 부족을 구분한다.
A1 실제 Lambda 패키지로 가상 HTTP v2 로그인 화면·서명 PING. A2 성공·실패·중복 기동·복구 경로와 ACK 시간 예산. A3 독립 Steam과 분당 워커 경로, DB 작업 회귀. A4 Terraform fmt·validate·모의 plan, 배포 절차와 설정 전제. A5 클라우드 확인은 계정 준비 후 기록한다.
### 독립 검토 후 보강하는 경계

[추가 결정](ADR-0002-rollout.md)에 따라 최초 수신 기한·초기 404 재시도·버스트 소비·인박스 지연 시 알림 독립성을 시험한다. 정적 파일 두 릴리스와 설정 버전 롤백, 최초 가입·승격 절차, Steam의 백로그 처리량을 검증한다.

SSM이나 Nitro가 취소 신호를 무시할 때도 래퍼가 수신 시각 기준 2.5초에서 HTTP 대기를 끝내고 늦은 결과의 큐 전송을 생략한다. Nitro import 뒤, route 진입 및 DB 커밋 전에도 남은 시간을 검사한다. DB가 이미 커밋을 수락한 뒤 HTTP 응답만 유실된 상황은 DB inbox의 재처리·중복 방지 규칙을 적용한다.

## 10. 범위 밖 (Out of Scope)
실제 계정 생성, 과금, 운영 Discord 엔드포인트 변경은 후속 단계다.
## 11. 기각한 접근 (Alternatives Considered)
모든 업무를 한 Lambda에서 1초마다 폴링하면 유휴 실행 시간이 발생한다.
