# ADR-0001 — AWS 로그와 Grafana Faro
- 상태: Accepted
## 맥락 (Context)
HTTP 성공 뒤 Discord 발송에 실패할 수 있고 브라우저 예외는 Lambda에 도달하지 않는다.
## 결정 (Decision)
AWS 오류는 CloudWatch에 남기고 Grafana에서 조회한다. Faro는 운영 브라우저 예외만 수집한다.
## 고려한 대안 (Alternatives)
전체 요청을 Loki에도 복사하거나 별도 오류 관리 제품을 추가할 수 있다.
## 근거 · 증거 (Rationale & Evidence)
기존 Grafana AWS 지표·Supabase 연결과 Lambda의 7일 로그 보관을 재사용한다. 공식 Grafana CloudWatch Logs, Faro source maps 문서 및 운영 AWS 설정을 대조한다.
## 결과 (Consequences)
두 수집 경로에 같은 release를 쓰고 접근 로그, 앱 오류, 비동기 최종 상태를 따로 검증한다. 롤백 시 이전 빌드와 Terraform 단계 설정을 복원한다.
