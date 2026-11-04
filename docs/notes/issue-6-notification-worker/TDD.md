# TDD — 저장형 DM 발송 작업자

- **작업**: issue-6-notification-worker
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-6-notification-worker` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

알림 테이블·트랜잭션 참여 enqueue 계약, 작업자 점유·임대·재시도, 수신 실패 표시·운영 로그.

## 2. 기술 목표 (Goals)

- DB outbox와 별도 작업자로 알림을 보존한다. 발송 유효성은 사건 종류별로 검사하고 HTTP는 DB 트랜잭션 밖에서 수행한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #1, #4, #5. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

업무 tx → 의미 키 유일 outbox → due claim/lease → 현재 대상/유효성 검사 → Discord → lease token 조건 결과 저장.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/notifications/` | 저장형 DM 발송 작업자의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/worker/` | 저장형 DM 발송 작업자의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/modules/games/` | 저장형 DM 발송 작업자의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/` | 저장형 DM 발송 작업자의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

15초 polling, HTTP timeout 10초 미만, lease 60초, 최대 5회 재시도(429 retry_after 존중, 만료 사건은 중단)를 기본으로 한다. unknown kind는 발송하지 않는다. binding 변경 시 새 확인 전 보류, 확인 후 유효 미래 작업만 새 대상으로 재활성화한다.

## 7. API / 상호작용 (API & Interaction)

다중 작업자는 SKIP LOCKED로 소량 점유한다. Steam 동기화 한 페이지/HTTP 대기가 due DM polling을 막지 않도록 분리 실행한다. 실패 로그에 토큰·DM 개인내용을 남기지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG 중복 예약/두 작업자/lease 만료 복구/롤백, 제어 HTTP 429·timeout·blocked 및 느린 Steam과 due DM 1분 내 시도, 재연결 후 유효 미래 알림을 검사한다.

- PRD AC1–AC5 → 아래 TASKS의 T06 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 모집·제안·양도별 유효성 구현 전체, 리마인더 일정 계산.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
