# TDD — 시간 제안·전원 동의·거절 후 재조율

- **작업**: issue-9-proposal-consent
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-9-proposal-consent` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

제안/응답 화면·ScheduleSummary/ResponseProgress, 제안·동의·거절·동의 기한 연장, 확정 안내.

## 2. 기술 목표 (Goals)

- 방장 제안 시 자신의 동의를 기록하고 같은 제안에 현재 참가자 전원이 동의할 때만 최종 확정한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #8. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

전원 제출 → host 후보 제안 → proposal/host vote/요청 → agree 또는 reject → row lock/current roster → final 또는 새 조율.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/events/proposals*` | 시간 제안·전원 동의·거절 후 재조율의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/server/proposals.functions.ts` | 시간 제안·전원 동의·거절 후 재조율의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/components/schedule/` | 시간 제안·전원 동의·거절 후 재조율의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/parties/` | 시간 제안·전원 동의·거절 후 재조율의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/` | 시간 제안·전원 동의·거절 후 재조율의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

proposal은 immutable. vote unique(proposal,participation). 거절은 기존 동의 무효화와 새 시간 입력 회차로 돌아간다. 기본 24h 동의 기한/연장 적용. 탈퇴 때도 전원 동의 조건을 재계산한다.

## 7. API / 상호작용 (API & Interaction)

제안/응답에 현재 ID를 필수로 받아 이전 DM·오래된 화면의 응답을 차단한다. host 외 제안 거절, 최소 미달은 허용한다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG 동의/거절/탈퇴 경합·중복 final 방지·이전 proposal/만료 응답 거절, 홈 요청카드와 DM 링크가 최신 상태를 보여주는 브라우저 흐름을 검사한다.

- PRD AC1–AC5 → 아래 TASKS의 T09 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 캘린더·하루 전/1시간 전 리마인더, 확정 후 시간 변경.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
