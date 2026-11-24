# 검증 기록

1차 설계 검토에서 요청 재시도 계약, 웹 DTO와 상태 표시, 링크 형식, 게임명과 Discord ID 검증 조건의 명시가 필요하다는 의견을 받았다. TDD §7–9에 반영했다.

독립 2차 설계 검토 PASS. 기존 outbox 고유키, 권한과 재시도, 표시용 멘션과 HTTP 본문 검증, A1–A4와 태스크 대응을 확인했다. 실제 Discord 앱에서의 표시 확인은 별도다.

격리 PostgreSQL과 가짜 Discord HTTP 전송기를 사용했다. 웹에서 실제 초대 명령으로 outbox에 접수하고 메시지 본문과 수신자, 멘션 알림 차단, 정원 범위, 재시도, 마감·양도·이미 참가한 초대를 검사했다. 기능 전용 서버 시험 11개와 모바일 Chromium을 포함한 모집 초대 브라우저 시험 2개가 통과했다. 빌드, 타입 검사, 린트, 배포 빌드 기동을 확인했다.

독립 구현 검토 PASS. 최종 소스에서 기능 전용 PostgreSQL 시험 11개와 Chromium 시험 2개를 재실행해 통과했다. 전체 서버 회귀 485개, 브라우저 회귀 153개, 배포 빌드 브라우저 시험 1개가 통과했다. 타입 검사, 린트와 디자인 동기화 검사도 통과했다. [GitHub CI](https://github.com/mskwon1/game-schedule-arrange/actions/runs/45355322271) 통과 후 [PR #91](https://github.com/mskwon1/game-schedule-arrange/pull/91)을 main에 병합했다.
