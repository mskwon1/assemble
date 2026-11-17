# issue-67-steam-search — 한글 검색과 Steam 인기도

- **상태**: 리뷰
- **갱신일**: 2026-11-17
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-67-steam-search` (base `main`) · **커밋**: 계획 `a15825e` · **PR**: —
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#67](https://github.com/mskwon1/game-schedule-arrange/issues/67)

## 한 줄 요약
한글명·별칭으로 게임을 찾고 Steam 동시접속자 수로 웹과 Discord 검색 결과를 정렬한다.

## 문서
- [PRD](PRD.md): 요구와 수용기준
- [ADR-0001](ADR-0001-steam-popularity.md): 공식 API 캐시와 검색 범위
- [TDD](TDD.md): 저장·수집·검색·화면 설계
- [TASKS](TASKS.md): 구현과 검증 순서

## 핵심 결정 (요약)
- 사용자 확정: 한글/영문/별칭 검색, Steam 인기도만 사용. 서비스 모집 빈도는 제외.
- 구현 기본안: 주요 게임의 한글명·별칭을 관리하고 해당 게임의 실제 동시접속자 수를 수집한다. 전체 카탈로그 이름 검색은 유지한다.
- 실제 Discord 명령 등록·DM/채널 전송 검증 중단을 유지한다.

## 진행 / 다음 할 일
서버445개·Chromium142개·production WebKit11개, 타입·린트·빌드·디자인 검사 통과. 독립 구현 검토 및 초기 수집 보완 검토 PASS. 실제 개발 DB 데이터 보존 반영 완료. 초기 수집·CI·main 확인을 진행한다.

## 부속 산출물 (선택)
- [근거](findings.md): 조사 및 검증 기록.
- [VERIFICATION.md](VERIFICATION.md): 독립 계획·구현 검토.
- [모바일 검색 화면](screenshots/t3-games-korean-popular-360.png): 360px 한글명·원래 이름·인기도 표시.
