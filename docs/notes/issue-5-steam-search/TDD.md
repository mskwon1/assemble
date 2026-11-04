# TDD — Steam 게임 검색·선택

- **작업**: issue-5-steam-search
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-5-steam-search` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

페이지 단위 목록 동기화·재개, DB 검색, 공통 게임 선택 입력과 이미지 대체 표시.

## 2. 기술 목표 (Goals)

- Steam 목록을 페이지 단위로 DB에 저장하고 사용자는 로컬 캐시에서 게임을 검색·선택한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #3. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

주기 작업 → 원격 한 페이지 → 검증/upsert/커서 저장 → 다음 페이지; 회원 입력 → DB 검색 → appid 선택.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/games/` | Steam 게임 검색·선택의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/components/games/` | Steam 게임 검색·선택의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/server/games.functions.ts` | Steam 게임 검색·선택의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/worker/` | Steam 게임 검색·선택의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/` | Steam 게임 검색·선택의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

appid unique, 이름·이미지 메타와 sync cursor/lastSuccessAt을 저장한다. 24시간 주기로 갱신하고 페이지마다 커밋해 재시작 가능하게 한다. 사용자가 제출한 게임명 대신 캐시 appid로 검증한다.

## 7. API / 상호작용 (API & Interaction)

활성 회원만 검색하며 요청 길이·결과 수를 제한한다. 외부 목록 언어 지원을 실제 응답으로 확인하고 제공하지 않는 한국어 번역을 있다고 표시하지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 목록 일부 수집과 페이지/재시작/중복 제거, 키보드 선택/빈결과/이미지 실패를 확인한다. 원격 timeout 중 별도 작업이 진행되는지 확인하고 T06에서 실제 DM 큐 공존을 검사한다.

- PRD AC1–AC4 → 아래 TASKS의 T05 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- Steam 로그인·보유 게임·추천·한국어 번역 데이터 추가.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
