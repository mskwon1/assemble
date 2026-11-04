# ADR-0002: 첫 공통 UI는 로컬 컴포넌트와 브라우저 Dialog로 구성

- **상태**: Accepted
- **날짜**: 2026-11-04
- **작업**: issue-2-shared-ui · 브랜치 `feature/issue-2-shared-ui`
- **관련**: 커밋 — · PR — · [GitHub #2](https://github.com/mskwon1/game-schedule-arrange/issues/2)

## 맥락 (Context)

사용자는 반복 UI를 공통화한 디자인 시스템을 원한다. 상위 추천안은 Tailwind와 shadcn/ui였고 첫 구현은 여섯 기본 요소만 필요하다. 이 프로젝트의 시각 기준은 기존 DESIGN.md와 생성 토큰이다.

## 결정 (Decision)

Button·Field·Card·Badge·Avatar·Dialog의 로컬 소스를 직접 관리한다. Tailwind v4와 생성 토큰을 연결하며 shadcn CLI 생성물로 표기하지 않는다. Dialog는 브라우저 `dialog.showModal()`을 얇은 공통 컴포넌트로 감싸고 제목·설명 연결, 키보드 포커스 격리·복귀와 반응형 위치를 실제 브라우저에서 검증한다. 사용하지 않는 headless UI 의존성은 남기지 않는다.

## 고려한 대안 (Alternatives)

1. **shadcn CLI와 Base UI 구성 생성** — 표준 조합과 많은 기능을 얻지만 현재 필요한 작은 구성은 이미 있는 토큰과 브라우저 기능으로 구현할 수 있다. 초기 시제품의 열림 동작 문제는 라이브러리 전체의 결함으로 일반화하지 않는다.
2. **페이지마다 기본 요소 직접 작성** — 변경할 위치와 접근성 처리가 늘어난다. 같은 의미의 UI는 로컬 공통 컴포넌트와 스타일을 재사용한다.

## 근거 · 증거 (Rationale & Evidence)

- [DESIGN.md](../../../DESIGN.md)와 [공통 컴포넌트 계약](../../design/components.md)의 여섯 기본 요소와 공유 토큰.
- T02 수용기준은 특정 생성 도구보다 공통 상태·키보드·모바일 결과를 요구한다.
- 실제 명령과 화면 검증은 [VERIFICATION.md](VERIFICATION.md)에 기록한다. 이 결정만으로 브라우저 검증 통과를 주장하지 않는다.

## 결과 (Consequences)

- **좋은 점**: 프로젝트가 소스와 스타일을 소유하고 현재 필요한 기능만 유지한다.
- **트레이드오프 / 위험**: 접근성 ID와 controlled state 연결은 앱의 책임이다. T02는 Chromium에서 검증하고 T14에서 실제 기기와 카카오 내부 브라우저를 확인한다.
- **되돌리는 법 (rollback)**: 공통 Dialog의 호출 계약을 보존하면서 새 ADR로 검증된 다른 primitive를 도입한다. 페이지에 대화상자 구현을 복제하지 않는다.
