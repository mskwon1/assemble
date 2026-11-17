# ADR-0001 — 공식 Steam 동시접속자 캐시와 관리형 검색 메타데이터

- **상태**: Accepted
- **날짜**: 2026-11-17
- **작업**: issue-67-steam-search · 브랜치 `feature/issue-67-steam-search`
- **관련**: 커밋 — · PR —

## 맥락 (Context)
사용자는 한글 검색과 Steam 인기도 정렬을 요청했고 서비스 모집 빈도는 제외했다. 공식 GetAppList는 번역 이름이나 전체 인기 순위를 제공하지 않는다. GetNumberOfCurrentPlayers는 앱별 공개 조회다([근거](findings.md)).

## 결정 (Decision)
전체 카탈로그와 별개로 주요 게임 한글명/별칭 및 실제 동시접속자 캐시를 저장한다. 약 60–80개 주요 게임부터 수집하며 숫자는 API 응답만 사용한다. 모든 일치 후보에 인기 내림차순을 적용한 후 제한한다. 미측정 게임은 검색 가능하고 빈 검색어는 유효 측정 게임만 제공한다. 수집은 별도 worker loop와 Steam 전용 일회성 CLI를 사용한다.

## 고려한 대안 (Alternatives)
전체 앱별 폴링은 개인 서비스에 요청량이 크다. SteamDB/스토어 비공식 엔드포인트 의존은 계약·응답 안정성이 불명확하다. 서비스 모집 횟수·수동 점수는 사용자 선택에 맞지 않는다. 검색 요청 중 API 호출은 지연과 제한을 야기한다.

## 근거 · 증거 (Rationale & Evidence)
[findings.md](findings.md)의 공식 문서와 실제 API 응답, 기존 shared search 코드. PRD AC1–5/TDD §9로 검증하며 중단된 Discord 실전송은 재개하지 않는다.

## 결과 (Consequences)
수집 집합 밖 게임은 한글명/인기 보장이 없지만 기존 이름 검색은 유지된다. 최신 인기의 근사값이며 실시간/전세계 전체 순위가 아니다. lease·재시도·stale 처리를 추가해야 한다.

- **되돌리는 법 (rollback)**: 검색·수집 코드를 이전 버전으로 되돌려도 기존 steam_games와 모집을 유지한다. 추가 테이블은 구버전과 호환된다. 운영 데이터 삭제는 하지 않는다.
