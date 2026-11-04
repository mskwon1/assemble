# TDD — 확정 시간 변경·이전 응답 무효화

- **작업**: issue-12-reschedule
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-12-reschedule` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

방장 재제안 명령·변경 안내, 이전 캘린더/동의/알림 무효화, 최신 일정 유도.

## 2. 기술 목표 (Goals)

- 시간 변경은 모집을 닫고 새 proposal로 돌아가며 기존 final 조회·votes·future jobs는 무효화한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #10. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

host change → event row lock → recruitment close → new proposal+host agree → 요청 → 전원 re-agree → final/new reminders.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/events/proposals*` | 확정 시간 변경·이전 응답 무효화의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/server/proposals.functions.ts` | 확정 시간 변경·이전 응답 무효화의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/parties/` | 확정 시간 변경·이전 응답 무효화의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `tests/` | 확정 시간 변경·이전 응답 무효화의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

proposal revision을 변경 명령에도 요구한다. 현재 roster를 기준으로 새 동의 집합을 시작한다. 이전 final을 별도 calendar 테이블에 남기지 않는다.

## 7. API / 상호작용 (API & Interaction)

게임/플레이 시간 변경은 포함하지 않는다. 과거 링크는 최신 제안을 보여주되 과거 동의를 새 동의로 바꾸지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG change/join/vote 경합·old job invalid·재확정 미래 reminder, 브라우저 재제안/캘린더 제거·복귀를 검사한다.

- PRD AC1–AC4 → 아래 TASKS의 T12 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 게임·플레이 시간 변경, 자동 일정 추천.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
