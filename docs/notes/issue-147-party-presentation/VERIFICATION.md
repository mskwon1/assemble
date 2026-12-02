# 독립 검증과 실행 근거

설계 A1–A4 및 확장 A5를 별도 검토자가 코드와 대조해 두 차례 범위별로 PASS 판정했다. 전체 명단은 현재 서버와 활성 참가를 기준으로 조회하고 미리보기의 인원 수 계산과 분리한다. 초대 후보가 없는 경우에도 서버 멤버 찾기에 진입할 수 있어야 한다.

게임 찾기 검토에서 IME, 입력 경합, 상위 다섯 개의 키보드 경계, 동일 게임의 두 하트 상태, Steam·모집 링크의 독립 동작을 확인 대상으로 지정했다.

## 로컬 실행 결과

- Vitest 67개 파일의 541개 단위·통합 검사와 헤드리스 Chromium 전체 168개 시나리오를 통과했다. 타입 검사, 린트, 일반 운영 빌드, 운영 빌드 기동 및 디자인 토큰 검사도 통과했다.
- 검색 중 응답을 보류해서 버튼의 위치·높이·너비와 다음 섹션 좌표가 유지됨을 비교했다. 검색 후보 7개를 준비해 5개 표시와 마지막 후보에서의 방향키 경계를 확인했다. 선택 카드와 친구 목록의 하트 상태, Steam 상점 URL, 모집 초안의 gameAppId를 검사했다.
- 방장과 친구 4명이 참가한 모집에서 프로필 3개와 추가 인원 1명, 전체 5명 명단, Escape 후 원래 버튼에 돌아오는 포커스, 카드 빈 영역의 상세 이동을 검증했다. 로컬 테스트 DB로 초대 알림 생성, 솔로 취소 확인 후 돌아가기, 기간 대기·조율·제안·확정·취소도 검증했다.

| 실제 브라우저 화면 | 360px | 1280px |
| --- | --- | --- |
| 게임 검색 | [드롭다운](screenshots/games-search-360.png) | [드롭다운](screenshots/games-search-1280.png) |
| 게임 선택·관심 | [카드](screenshots/games-cards-360.png) | [카드](screenshots/games-cards-1280.png) |
| 모집 목록 | [카드](screenshots/party-card-360.png) | [카드](screenshots/party-card-1280.png) |
| 모집 상세 | [상세](screenshots/party-detail-360.png) | [상세](screenshots/party-detail-1280.png) |
| 참가자 5명 | [명단](screenshots/party-roster-360.png) | [명단](screenshots/party-roster-1280.png) |

[친구 초대](screenshots/invite-360.png) · [방장 단독 전체 취소 확인](screenshots/solo-cancel-360.png). 화면은 테스트 회원과 카탈로그를 사용해 캡처했다.
