# TDD — 공통 UI와 앱 화면 틀

- **작업**: issue-2-shared-ui
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-2-shared-ui` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

생성 CSS 토큰 연결, Button/Field/Card/Badge/Avatar/Dialog, 로딩·빈 결과·오류 패턴, 모집·내 약속·캘린더 탐색 틀.

## 2. 기술 목표 (Goals)

- DESIGN.md에서 생성된 CSS 변수를 사용하고 Button/Field/Card/Badge/Avatar/Dialog 및 앱 탐색 틀을 한 번 구현한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #1. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

DESIGN.md → design/tokens.css → 공통 UI → 앱 셸 / 집중 입력 셸 → 각 화면.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/components/ui/` | 공통 UI와 앱 화면 틀의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/components/layout/` | 공통 UI와 앱 화면 틀의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/ui.tsx` | 공통 UI와 앱 화면 틀의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/styles.css` | 공통 UI와 앱 화면 틀의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `tests/e2e/ui.spec.ts` | 공통 UI와 앱 화면 틀의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

UI 상태는 loading/error/empty/disabled를 명시한다. 임시 검토 화면은 가짜 회원 데이터를 실서비스 정보처럼 표시하지 않는다. Dialog focus/escape/return은 검증된 접근성 primitive로 처리한다.

## 7. API / 상호작용 (API & Interaction)

모집/내 약속/캘린더 탭과 집중 입력 셸을 분리한다. 업무 데이터와 로그인 구현은 다음 작업이다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

360/390/430/1280px 가로 넘침, 키보드 focus/escape/복귀와 상태별 렌더, sync_design.py --check를 검사한다.

- PRD AC1–AC3 → 아래 TASKS의 T02 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 모든 제품 카드·캘린더 편집기·앱 업무 로직.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
