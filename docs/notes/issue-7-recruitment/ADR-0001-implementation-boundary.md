# ADR-0001: 공고 명령은 공고 행 잠금 아래 원자적으로 수행한다

- **상태**: Accepted
- **날짜**: 2026-11-04
- **작업**: issue-7-recruitment · 브랜치 `feature/issue-7-recruitment`
- **관련**: 커밋 — · PR — · [GitHub #7](https://github.com/mskwon1/game-schedule-arrange/issues/7)

## 맥락 (Context)

게임 공고를 만들고 정원 안에서 참가자를 받아 시간 조율을 시작한다. 선행 작업은 #5, #6이며 [전체 계획의 ADR](../20261104-mvp-delivery/ADR-0001-delivery-slices.md)과 [아키텍처](../../architecture.md)를 구체화한다.

## 결정 (Decision)

모집 open/closed와 일정 phase를 분리하고 참가·마감·취소 명령에서 DB 상태와 사건 알림을 함께 갱신한다.

## 고려한 대안 (Alternatives)

1. **화면마다 개별 처리** — 초기 작성은 빠르지만 권한·상태·동시성·디자인 계약이 어긋나기 쉬워 기각한다.
2. **전체 시스템을 한 번에 구현** — 독립 검증과 되돌리기 범위가 커진다. 이슈의 수용기준을 검증 가능한 단위로 유지한다.

## 근거 · 증거 (Rationale & Evidence)

- [현재 요구사항](../../requirements.md), [아키텍처](../../architecture.md), [검토된 T07 계약](../20261104-mvp-delivery/TASKS.md).
- 사용자 지시: GitHub 이슈 번호에 맞춰 dev-notes를 작성하고 작업별 PR을 병합한다.
- 여기의 설계는 구현 계약이다. 실행 결과는 후속 VERIFICATION.md에 별도로 기록한다.

## 결과 (Consequences)

- **좋은 점**: 변경 책임과 검증 범위가 이슈 하나로 추적된다.
- **트레이드오프 / 위험**: 선행 코드나 제공자 실제 동작이 다르면 TDD와 후속 ADR로 차이를 기록해야 한다.
- **되돌리는 법 (rollback)**: 해당 PR을 새 revert PR로 되돌리고 의존 작업을 보류한다. 이미 적용한 데이터 변경은 백업/보완 마이그레이션으로 복구하며 이력을 재작성하지 않는다.
