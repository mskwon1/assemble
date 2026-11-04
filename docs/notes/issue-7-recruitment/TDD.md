# TDD — 모집 만들기·참가·마감·취소

- **작업**: issue-7-recruitment
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-7-recruitment` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

모집 생성/목록/상세·내 약속, PartyCard/PartyStatusPair/참가자 조합, 참가·탈퇴·수동/자동 마감·전체 취소 명령.

## 2. 기술 목표 (Goals)

- 모집 open/closed와 일정 phase를 분리하고 참가·마감·취소 명령에서 DB 상태와 사건 알림을 함께 갱신한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #5, #6. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

활성/Discord ready → 검증된 명령 → 공고 row lock → 현재 권한/정원 → 참여/회차/알림 변경 → 최신 상세 조회.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/events/` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/server/events.functions.ts` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/components/parties/` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/parties/` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/index.tsx` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/mine.tsx` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

host 포함 capacity, desired minimum은 권고값. 활성 참여 unique와 새 참여 ID를 둔다. 명령 ID는 actor+payload에 묶는다. 수동/자동 마감은 같은 조율 시작 함수를 호출한다. 전체 취소 안내의 대상은 취소 당시 참가자로 보존한다.

## 7. API / 상호작용 (API & Interaction)

create/join/leave/close/cancel 조회는 입력검증·active member·업무권한을 서버에서 확인한다. 비밀계정·원문 토큰을 DTO로 보내지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG 마지막자리/중복/동시마감/취소를 검증한다. T07a 서버·DB와 T07b 목록/내약속/상세/공유 UI를 별도 PR로 내고 모두 통과해야 이슈를 닫는다.

- PRD AC1–AC6 → 아래 TASKS의 T07 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 가능 시간 편집·전원 동의·재오픈·양도.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
