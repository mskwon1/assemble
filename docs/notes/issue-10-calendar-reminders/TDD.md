# TDD — 확정 캘린더·예약 리마인더

- **작업**: issue-10-calendar-reminders
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-10-calendar-reminders` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

회원 공용 캘린더·일정 상세 연결, 하루 전/1시간 전 작업 생성·유효성 검사.

## 2. 기술 목표 (Goals)

- 캘린더 복사본 없이 final event를 조회하고 확정과 동시에 미래의 하루 전/1시간 전 알림만 저장한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #9. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

final tx → 미래 reminder insert → private calendar query; worker → current final/proposal/participation/start 검증 → DM.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/events/calendar*` | 확정 캘린더·예약 리마인더의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/modules/notifications/reminders*` | 확정 캘린더·예약 리마인더의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/calendar.tsx` | 확정 캘린더·예약 리마인더의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/components/calendar/` | 확정 캘린더·예약 리마인더의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/` | 확정 캘린더·예약 리마인더의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

UTC 기준 24h/1h offsets, Asia/Seoul 표시. 의미 키에 proposal과 participation을 포함한다. 시작 시각이 지났거나 취소/탈퇴/구 proposal이면 폐기한다.

## 7. API / 상호작용 (API & Interaction)

월/주/목록에서 동일 event detail로 이동한다. fullcalendar drag로 확정 시간을 직접 변경하지 않는다. 초대 active member만 조회한다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

고정 시계·실제 PG로 늦은 확정/재예약/취소/탈퇴/시작 후 폐기 검사. 승인된 실제 DM 시험은 별도이며 bot 설정이 없으면 실발송 AC는 미완료다.

- PRD 원래 AC 전체는 TASKS T10a(로컬 구현/자동 검증)와 T10b(실제 제공자 확인)를 합쳐 대응한다. 실제 연동 조건은 b에 유지하고 a 통과를 전체 완료로 취급하지 않는다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 외부 공개 캘린더·Google/카카오 캘린더 자동 등록·재모집.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
