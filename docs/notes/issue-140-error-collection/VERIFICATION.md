# 검증 기록

## 설계와 구현

독립 설계 검토에서 PRD R1~R4와 Terraform, Lambda, 워커의 트랜잭션 및 배포 경로를 대조했다. 독립 구현 검토에서 DM 미지원 작업, 카드 생성 결과 불명, 예약 이벤트 원격 삭제 및 불일치의 직접 상태 갱신을 찾아 보완했다. 수정 후 독립 검토를 통과했다.

## 운영 실측

2026-12-02 10:01 KST에 운영 커밋 `08b4ade`를 확인했다.

| 검증 | 결과 |
| --- | --- |
| 운영 브라우저 | 헤드리스 Chrome으로 로그인 페이지에서 합성 URIError를 발생시켰다. Faro가 HTTP 202를 반환했다. Grafana Loki에서 해당 커밋과 예외를 조회했고 배포된 로그인 자산의 1행 307열이 원본 `src/routes/login.tsx` 20행으로 복원됐다. |
| 비공개 소스맵 | 업로드 API가 자바스크립트 파일 52개의 맵을 각각 수락했다. 공개 배포 디렉터리를 재귀 검사한 결과 소스맵 0개였다. |
| API 실패 연결 | 인증 서명이 없는 테스트 요청이 401을 반환했다. Grafana의 서로 다른 CloudWatch 로그 그룹에서 같은 요청 ID, 게이트웨이 처리 시간 176ms, 앱 작업 `/api/discord/interactions`, 배포 커밋을 대조했다. |
| 민감정보 | 가짜 인증 쿼리와 예외 메시지에 고유 표식을 넣었다. Faro 송신 본문·Grafana 수신 이벤트에서 제외됐다. 같은 시간대의 API 접근 로그 6개와 웹 Lambda 메시지 37개에서 검색 결과가 각각 0건이었다. |
| Discord | AWS에서 실제 필터 패턴에 조치 필요·재시도·DM 차단 샘플을 넣었다. 조치 필요 1건만 매칭됐다. 워커 상태 갱신 및 커밋/롤백은 로컬 테스트에서 검증했다. |
| 경보 | 두 운영 규칙이 정상적으로 평가됐다. 5분간 5xx 3건 이상과 Discord 조치 필요 1건 이상을 감지한다. 10:01 KST 기준 두 규칙 상태는 inactive, 평가 상태는 ok였다. |

[운영 대시보드](https://crimsongopher1037.grafana.net/d/assemble-production) · [브라우저 오류](https://crimsongopher1037.grafana.net/a/grafana-kowalski-app/apps/4/overview) · [운영자 경보](https://crimsongopher1037.grafana.net/alerting/list)

## 자동 검증

서버·브라우저 정제 회귀를 포함한 66개 파일, 532개 테스트를 통과했다. Node 22 타입 검사와 린트, Terraform 모의 검증 4개, 패키징된 Lambda SSR·서명 PING·쿠키·작업 분기 검증을 통과했다. 마지막 SDK 버전 필드 변경 후 관련 테스트 2개와 타입 검사·린트·패키지 검증을 다시 통과했다.

## 알림 수신

2026-12-02 운영자 요청으로 전용 이메일 수신처 `assemble-operator-email`을 설정했다. Grafana API에서 `assemble-api-5xx`와 `assemble-discord-attention` 규칙을 다시 읽어 두 규칙이 이 수신처를 사용하는지 확인했다. Grafana 연락처 테스트가 성공했고, 같은 제목의 메일 한 건이 11:28 KST에 운영자 Gmail 받은편지함에 도착했다.
