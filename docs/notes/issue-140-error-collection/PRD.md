# 운영 오류 수집
## 1. 문제 (Problem)
운영 4xx와 Discord 작업 실패의 원인을 집계하기 어렵다.
## 2. 배경 / 현재 동작 (Context)
서울 HTTP API는 기본 라우트 하나와 접근 로그 미설정 상태다. 세 Lambda 로그 보존은 7일이다.
## 3. 목표 (Goals)
R1 API 실패 진단, R2 비동기 실패 진단, R3 브라우저 예외 수집, R4 알림과 민감정보 보호.
## 4. 비목표 (Non-goals)
전 요청 본문 기록과 사용자 세션 재생은 제외한다.
## 5. 대상 사용자 / 페르소나 (Target / Personas)
운영자가 Grafana에서 어떤 기능에 조치가 필요한지 찾는다.
## 6. 제약 (Constraints)
기존 데이터·재시도·Discord 응답 기한을 보존한다.
## 7. 요구사항 / UX (Requirements · Before → After)
R1 정규화한 작업, 요청 ID, 오류 종류, 상태, 릴리스를 연결한다. R2 DM, 카드, 예약 이벤트의 재시도·조치 필요 결과를 구분한다. R3 브라우저 미처리 오류를 원본 소스 위치와 연결한다. R4 운영자에게 반복 5xx 및 조치 필요 Discord 실패를 알린다.
## 8. 수용 기준 (Acceptance)
허용 필드와 카나리 검사로 OAuth 값, 경로 토큰, 쿠키, 사용자 입력·본문이 수집되지 않음을 확인한다. 운영자가 로그 조회와 두 경보의 상태를 확인할 수 있다.
## 9. 성공 지표 (Success Metrics)
운영 QA 요청 하나를 두 AWS 로그에서 연결하고 브라우저 테스트 예외 한 건을 Grafana에서 조회한다.
## 10. 미해결 / 후속 (Open questions / Follow-ups)
기존 운영 알림 수신처의 전달 가능 여부를 확인한다.
## 11. 결정 로그 (Decisions)
2026-12-02 사용자가 CloudWatch Logs, Grafana Faro 및 두 알림 설정을 승인했다.
