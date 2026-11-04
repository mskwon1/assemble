# ADR-0001: 재현 가능한 웹·작업자 실행을 먼저 검증한다

- **상태**: Accepted
- **날짜**: 2026-11-04
- **작업**: issue-1-runtime-foundation · 브랜치 `feature/issue-1-runtime-foundation`
- **관련**: 커밋 — · PR — · [GitHub #1](https://github.com/mskwon1/game-schedule-arrange/issues/1)

## 맥락 (Context)

다음 기능을 같은 환경에서 만들고 확인할 수 있는 최소 실행 기반을 만든다. 선행 작업은 없음이며 [전체 계획의 ADR](../20261104-mvp-delivery/ADR-0001-delivery-slices.md)과 [아키텍처](../../architecture.md)를 구체화한다.

## 결정 (Decision)

TanStack Start Vite 앱과 별도 Node 작업자를 한 패키지에 둔다. PostgreSQL은 Drizzle의 커밋된 SQL 마이그레이션으로 관리하고 테스트 DB를 별도로 둔다.

## 고려한 대안 (Alternatives)

1. **화면마다 개별 처리** — 초기 작성은 빠르지만 권한·상태·동시성·디자인 계약이 어긋나기 쉬워 기각한다.
2. **전체 시스템을 한 번에 구현** — 독립 검증과 되돌리기 범위가 커진다. 이슈의 수용기준을 검증 가능한 단위로 유지한다.

## 근거 · 증거 (Rationale & Evidence)

- [현재 요구사항](../../requirements.md), [아키텍처](../../architecture.md), [검토된 T01 계약](../20261104-mvp-delivery/TASKS.md).
- 사용자 지시: GitHub 이슈 번호에 맞춰 dev-notes를 작성하고 작업별 PR을 병합한다.
- 여기의 설계는 구현 계약이다. 실행 결과는 후속 VERIFICATION.md에 별도로 기록한다.

## 결과 (Consequences)

- **좋은 점**: 변경 책임과 검증 범위가 이슈 하나로 추적된다.
- **트레이드오프 / 위험**: 선행 코드나 제공자 실제 동작이 다르면 TDD와 후속 ADR로 차이를 기록해야 한다.
- **되돌리는 법 (rollback)**: 해당 PR을 새 revert PR로 되돌리고 의존 작업을 보류한다. 이미 적용한 데이터 변경은 백업/보완 마이그레이션으로 복구하며 이력을 재작성하지 않는다.
