# issue-67-steam-search — 한글 검색과 Steam 인기도

- **상태**: 운영
- **갱신일**: 2026-12-02
- **대상 레포**: game-schedule-arrange (개인 github.com)
- **브랜치**: `feature/issue-67-steam-search` (base `main`) · **커밋**: 계획 `a15825e`, 구현 `e62a3fb`, main `f73390b` · **PR**: [#68](https://github.com/mskwon1/assemble/pull/68)
- **FE 업무**: — · **마일스톤**: —
- **기획 업무**: [#67](https://github.com/mskwon1/assemble/issues/67)

## 한 줄 요약
웹과 Discord에서 같은 한글 게임명을 같은 순서로 검색하고 Steam 동시접속자 수로 정렬한다.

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
서버445개·Chromium142개·production WebKit11개, 타입·린트·빌드·디자인 검사 및 독립 검토 PASS. PR #68 CI 서버445/브라우저142 통과 후 main `f73390b`에 병합했다. 실제 개발 DB의 모집·참가·회원·게임200,598개 보존과 주요64개 Steam 수집 완료, 로컬 실행본 반영 및 /status HTTP200을 확인했다.

후속: 한글명·인기도 범위는 현재 주요64개이며 필요할 때 seed를 확장한다. 정기 갱신은 worker 실행 시 동작한다. 실제 Discord 등록·전송 검증은 기존 중단 상태를 유지한다.

## 부속 산출물 (선택)
- [게임 검색 한글 정규화](HANGUL-145.md) · 같은 모양의 ‘스’가 빈 목록을 반환한 운영 재현과 검증.
- [근거](findings.md): 조사 및 검증 기록.
- [VERIFICATION.md](VERIFICATION.md): 독립 계획·구현 검토.
- [모바일 검색 화면](screenshots/t3-games-korean-popular-360.png): 360px 한글명·원래 이름·인기도 표시.
