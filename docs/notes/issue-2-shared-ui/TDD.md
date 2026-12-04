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

선행 이슈: #1. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래는 구현된 경로이며, 검증 결과는 VERIFICATION.md에 기록한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

DESIGN.md → design/tokens.css → 공통 UI → 앱 셸 / 집중 입력 셸 → 각 화면.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/components/ui/` | Button/Field/Card/Badge/Avatar/Dialog | 여섯 기본 요소의 로컬 소스 |
| `src/components/layout/app-shell.tsx` | 앱 탐색과 집중 입력 셸 | 주요 탐색과 집중 화면의 복귀·행동 영역을 분리 |
| `src/routes/ui.tsx`, `src/routes/focus-demo.tsx` | 기본 상태와 집중 입력 검토 | 회원 데이터 없는 검토 화면 |
| `src/styles.css` | 생성 토큰·Tailwind 연결, 공통 스타일 | 화면별 팔레트 복제 금지 |
| `tests/e2e/ui.spec.ts` | 반응형·키보드·상태 브라우저 시험 | 실제 Chromium |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

UI 상태는 loading/error/empty/disabled를 명시한다. 임시 검토 화면은 가짜 회원 데이터를 실서비스 정보처럼 표시하지 않는다. [ADR-0002](ADR-0002-native-ui-primitives.md)에 따라 Dialog는 브라우저 `showModal()`을 감싸며, 제목/설명의 유일 ID 연결과 focus/escape/return을 실제 브라우저에서 검증한다. 컴포넌트는 프로젝트가 관리하는 로컬 소스다.

## 7. API / 상호작용 (API & Interaction)

모집/내 약속/캘린더 탭과 집중 입력 셸을 분리한다. 업무 데이터와 로그인 구현은 다음 작업이다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

360/390/430/1280px 가로 넘침, 키보드 focus/escape/복귀와 상태별 렌더, sync_design.py --check를 검사한다. Dialog의 마지막 요소 다음 Tab과 첫 요소 이전 Shift+Tab을 모두 검사한다. Avatar는 이미지가 사라지고 이니셜 대체 요소가 나타나는지 확인하며 새 이미지 URL의 재시도도 검사한다.

- PRD AC1–AC3 → 아래 TASKS의 T02 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 모든 제품 카드·캘린더 편집기·앱 업무 로직.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.

## 2026-12-04 단일 상단 탐색

공통 AppShell에서 주요 링크 세 개와 기존 Outline Icon, 실제 Avatar를 사용한다. 360px에서도 아이콘과 짧은 탭 이름, 44px 타깃을 유지한다. 상세·작성은 모집 탭의 하위 위치로 표시한다. 공개 셸에는 계정 조작을 렌더하지 않는다. 네이티브 details 드롭다운에 기존 서버 선택·로그아웃 명령의 hydration·오류·pending 처리와 서버별 관리자 조건을 보존한다. Escape 복귀·바깥 클릭·포커스 이탈·페이지 이동 닫기를 제공한다. 시간 입력·공통 시간·동의·양도의 복귀 링크와 게임 정보를 같은 헤더에 묶는다.
