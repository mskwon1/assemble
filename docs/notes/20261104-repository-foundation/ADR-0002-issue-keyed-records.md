# ADR-0002: 신규 구현 기록을 GitHub 이슈 번호로 식별

- **상태**: Accepted
- **날짜**: 2026-11-04
- **작업**: 20261104-repository-foundation · 브랜치 `docs/issue-delivery-records`
- **관련**: 커밋 — · PR —

## 맥락 (Context)

사용자가 T01–T13 각각의 GitHub 이슈를 만들고 이슈 번호 기반 dev-notes, 구현, PR 병합 순서로 진행하도록 요청했다. 기존 ADR-0001은 날짜를 작업 키로 사용했다.

## 결정 (Decision)

코드와 기록을 같은 개인 GitHub 저장소에서 관리하는 원칙은 유지하고 신규 구현 폴더를 `docs/notes/issue-<번호>-<task>/`로 식별한다. README·PRD·ADR·TDD·TASKS, 독립 검토, README 상태와 INDEX 미러 규칙을 유지한다. 기존 날짜형 기록과 Git 이력은 보존한다. 브랜치·커밋·PR에도 같은 이슈 번호를 사용한다.

## 고려한 대안 (Alternatives)

1. **날짜 키 유지** — 기존 방식과 같지만 이슈 번호를 기준으로 추적하라는 사용자 요청을 반영하지 못한다.
2. **과거 폴더까지 모두 변경** — 이름은 통일되지만 이미 공유된 링크를 깨므로 신규 작업부터 적용한다.

## 근거 · 증거 (Rationale & Evidence)

- 2026-11-04 사용자 요청과 생성한 [이슈 #1–#13](https://github.com/mskwon1/game-schedule-arrange/issues).
- [작업 연결표](../DELIVERY.md), [CONTRIBUTING.md](../../../CONTRIBUTING.md).

## 결과 (Consequences)

- **좋은 점**: 이슈 번호로 코드·계획·검증·PR을 찾는다.
- **트레이드오프 / 위험**: 날짜형과 이슈형 폴더가 공존한다. 색인과 연결표로 탐색한다.
- **되돌리는 법 (rollback)**: 새 ADR로 차후 명명 규칙을 변경하되 기존 폴더와 이력을 보존한다.
