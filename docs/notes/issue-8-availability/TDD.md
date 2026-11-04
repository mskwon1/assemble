# TDD — 가능한 시간 입력·공통 구간·기한 관리

- **작업**: issue-8-availability
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-8-availability` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

AvailabilityEditor/TimeRangeField/공통 후보 목록, 회차별 제출·교집합 계산, 기간 변경·입력 기한 연장.

## 2. 기술 목표 (Goals)

- 30분 구간을 서버에서 정규화하고 모든 현재 참가자의 제출 후 연속 공통 구간만 계산한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #7. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

현재 회차 → drag/manual 편집 → 초안 보존 → 서버 검증 제출 → 전원 여부 → 연속 intersection → 방장 후보.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/events/availability*` | 가능한 시간 입력·공통 구간·기한 관리의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/components/availability/` | 가능한 시간 입력·공통 구간·기한 관리의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/server/availability.functions.ts` | 가능한 시간 입력·공통 구간·기한 관리의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/parties/` | 가능한 시간 입력·공통 구간·기한 관리의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/` | 가능한 시간 입력·공통 구간·기한 관리의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

UTC instant로 저장, 한국 주/월 범위·월요일 시작을 계산한다. overlapping/adjacent range는 정규화한다. 회차/participation ID를 제출에 묶는다. deadline 기본 24h이며 초과 후 연장 전에는 제출 불가. 기간 변경은 새 회차와 전원 재요청이다.

## 7. API / 상호작용 (API & Interaction)

FullCalendar Standard 일/주 timegrid를 사용하고 작은 화면에 직접 시간 입력 대안을 둔다. 오류 시 draft는 보존한다. 기한 초과는 자동 동의/자동 탈퇴가 아니다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 기간/30분/한국자정/월요일/월말 경계, 불연속 합산 거부, 탈퇴한 응답 제외, 전원 제출 전 후보 미노출, stale round/기한 연장, 브라우저 편집을 시험한다.

- PRD AC1–AC5 → 아래 TASKS의 T08 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 일정 제안·동의·최종 확정, 사람별 Premium 리소스 뷰.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
