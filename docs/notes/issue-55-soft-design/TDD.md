# TDD — 부드러운 공통 UI와 레이아웃

- **작업**: issue-55-soft-design
- **작성일**: 2026-11-16
- **관련**: 브랜치 `feature/issue-55-soft-design` · 커밋 — · PR —
- **입력 문서**: PRD.md · ADR-0001-soft-design-system.md · ADR-0002-discord-dark.md

## 1. 개요 / 범위 (Overview)
기능을 보존하는 시각 개선. 토큰과 공통 CSS가 대부분의 화면을 담당하고 헤더·홈·공통 모집 카드만 의미 있는 구조를 정리한다.

## 2. 기술 목표 (Goals)
CSS 토큰 기반 간격/색상/형태, 예측 가능한 읽기 폭, 4개 viewport에서 기존 행동 유지.

## 3. 배경 / 제약 (Context)
TanStack Start/React/FullCalendar와 기존 로컬 primitives 사용. 새 의존성·서버 함수·loader 데이터 변경 없음. 현재 fixed action bar·SSR hydration 잠금·서버 경계를 보존한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)
DESIGN.md → scripts/sync_design.py → design/tokens.css + .stitch/DESIGN.md → src/styles.css → 기존 컴포넌트/페이지. 기존 데이터/명령 흐름 그대로. 시안의 가짜 필터·다음 일정·회원수·초대 링크 버튼은 옮기지 않는다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)
| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| DESIGN.md, docs/design/components.md | 정본과 적용 규칙 | main 작성 |
| scripts/sync_design.py | 시스템 이름과 위험 버튼 글자색을 생성 | theme.name 및 on-error 별칭 |
| src/styles.css | 모든 spacing/색/형태/읽기 폭/미디어 규칙 | CSS 담당 단독 소유 |
| src/components/layout/app-shell.tsx | 브랜드·탐색·프로필/계정 조작 배치 | 계정 버튼/권한 유지 |
| src/components/ui/icon.tsx (예정) | 작은 공통 장식 아이콘 | SVG aria-hidden, 링크/버튼 텍스트 유지 |
| src/components/parties/party-ui.tsx | 모집 카드 정보/하단 행동 정렬 | 상태 mapping/type/명령 보존 |
| src/routes/index.tsx | 타이틀/응답 카드/모집 섹션 위계 | 기존 h1·링크·상태 유지 |
| .stitch/metadata.json | 새 참고 시안 출처와 제외 내용 | 기존 시안 provenance 보존 |
| tests/e2e/soft-design.capture.spec.ts (임시 예정) | 가상 데이터의 실제 앱 캡처 | 사진 검증 도구, 최종 저장 여부는 품질 검토 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)
새 상태/캐시/DB 모델 없음. UI 요소 재배치 때 key, controlled field, callback, hydration과 dialog 초점 계약을 유지한다. 서버/worker 파일은 수정하지 않는다.

## 7. API / 상호작용 (API & Interaction)
기존 API만 호출한다. 브랜드/탐색 아이콘은 장식이며 기존 링크를 사용한다. PC 헤더의 탐색과 모바일 하단 탐색은 동일한 nav를 반응형으로 배치한다. showNavigation=false 입력/동의 화면에는 주요 탐색을 추가하지 않는다. 관리자 링크·로그아웃은 항상 접근 가능하다.

## 8. 보안 · 성능 고려 (Security / Performance)
시안·스크린샷에는 가상 회원만 사용. 외부 폰트/아이콘 CDN 추가 없음. 작은 SVG와 기존 게임 이미지 fallback 사용. 본문 대비4.5:1·입력 경계3:1을 계산해 기록. 토큰 없는 경계2px/아이콘 stroke/달력 치수는 의미 있는 geometry 예외이며 임의 레이아웃 여백으로 확장하지 않는다.

## 9. 테스트 전략 (Testing)
AC1/AC5: 토큰 생성 검사, CSS 사용처·문서·provenance 대조.
AC2/AC3: 변경 전 가상 상태 캡처 후 동일 fixture로 홈/상세/생성/시간 입력/동의/캘린더/설정의 desktop1280·mobile390 비교; 기존 ui/web-acceptance가360/390/430/1280·긴 이름·관리/초대 화면을 확인. 필요한 레이아웃 회귀는 기존 시험에만 보강.
AC4: 기존 E2E 전부, 서버 전체, typecheck/lint/build/production smoke. 먼저 관련 UI/E2E, 실패 해소 후 전체와 독립 검증.
DB는 사용자 승인된 game-schedule-t13-isolated-test의 [::1]:55433/game_schedule_test만 사용하고 한 명씩 실행한다. 실제 DB55432/실제 메시지 발송 금지. 현재 production3000은 최종 빌드 교체 때만 별도 확인 후 재시작한다.

## 10. 범위 밖 (Out of Scope)
새 제품 기능/외부 서비스 동작 변경·UI 라이브러리 교체·전체 구조 리팩터링.

## 11. 기각한 접근 (Alternatives Considered)
전체 파일 끝에 덮어쓰기 CSS를 계속 누적하지 않고 원래 규칙을 수정한다. 필요 없는 래퍼/만능 컴포넌트 대신 명시적 class hook만 추가한다. Stitch 시안과 픽셀 일치가 아니라 제품 계약과 전후 시각 개선으로 검증한다.

### 어두운 테마 변경 (ADR-0002)
기존 구현 범위 안에서 토큰을 교체하고 destructive-foreground를 추가한다. FullCalendar의 실제 classic button/neutral 변수와 native input color-scheme까지 연결한다. AppShell은 PC에서 브랜드/탐색 행과 계정 행을 명확히 정렬하고 모바일에서는 계정을 별도 행으로 배치해 이름을 자르지 않는다. 커버는 원본 가로 비율을 보존하고 대체 UI도 동일 영역을 차지한다. 어두운 배지/위험 버튼/포커스 대비와 4개 viewport를 기존 회귀에서 확인한다.

GameCover 보완: src/components/games/game-picker.tsx에서 imageUrl 우선, 없으면 검증된 양의 정수 appId로 Steam CDN header 경로 파생. 실패 상태는 URL에 귀속시켜 게임 변경 시 복구한다. API 키/추가 조회/DB migration 없음. Playwright에서 이미지 응답을 가로채 커버 성공/실패/교체를 확인하고 외부 통신에 테스트 결과를 의존시키지 않는다. AC6은 T2 구현 및 T3 게임 검색/이미지 회귀에 연결한다.
