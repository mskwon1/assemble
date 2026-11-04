# TDD — 방장 양도·수락·이전 방장 불참

- **작업**: issue-13-host-transfer
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-13-host-transfer` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

양도 요청/수락/거절 UI·서버 명령, 양도 DM·방장 변경 안내, 현재 방장 수신 대상 검사.

## 2. 기술 목표 (Goals)

- 요청이 있는 동안 기존 방장을 유지하고 대상자가 수락한 트랜잭션에서 유일한 방장을 교체한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #10. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

host request → target DM → accept/decline → current request/participant row lock → host swap → 안내 → 이전 host leave 허용.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/events/transfers*` | 방장 양도·수락·이전 방장 불참의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/server/transfers.functions.ts` | 방장 양도·수락·이전 방장 불참의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/parties/` | 방장 양도·수락·이전 방장 불참의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/modules/notifications/` | 방장 양도·수락·이전 방장 불참의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/` | 방장 양도·수락·이전 방장 불참의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

양도 요청 ID/대상 participation/요청 상태를 저장한다. 신규 요청은 이전 요청을 대체한다. 대상 탈퇴·거절은 기존 host 유지. 현재 host는 수락 전 개인 탈퇴 불가. role swap은 proposal/vote/deadline을 바꾸지 않는다.

## 7. API / 상호작용 (API & Interaction)

양도 후보 없으면 전체 취소를 안내한다. 방장 대상 알림은 실행 시 현재 host를 다시 조회하고 obsolete transfer는 발송하지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG accept/leave/duplicate/stale/target withdrawal 경합, 모든 phase+재모집 상태에서 schedule 보존, 새 host에게 탈퇴 알림 라우팅과 UI를 시험한다.

- PRD AC1–AC4 → 아래 TASKS의 T13 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 관리자 강제 양도·공동 방장·역할 체계 확대.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
