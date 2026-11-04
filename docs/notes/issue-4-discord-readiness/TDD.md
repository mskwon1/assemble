# TDD — Discord 연결·DM 수신 준비

- **작업**: issue-4-discord-readiness
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-4-discord-readiness` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

설정 화면, 명시적 계정 연결·수신 동의, 최소 DM 클라이언트, 일회용 수신 확인, 수신 준비 상태.

## 2. 기술 목표 (Goals)

- Kakao 로그인 회원의 명시적 연결만 허용하고 수신 동의와 일회용 테스트 링크 확인을 모두 통과해야 모집·참가할 수 있게 한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #3. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

active member → link intent → identify OAuth → 연결 회차 → 동의 → 테스트 DM → 본인 링크 확인 → ready.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/identity/discord*` | Discord 연결·DM 수신 준비의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/modules/notifications/discord-client*` | Discord 연결·DM 수신 준비의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/settings*` | Discord 연결·DM 수신 준비의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/notifications/confirm*` | Discord 연결·DM 수신 준비의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/` | Discord 연결·DM 수신 준비의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

Discord ID 유일성, 현재 연결 revision, consentAt, confirmedAt과 확인 토큰 해시/만료를 저장한다. 연결 변경은 기존 확인을 무효화한다. 테스트 링크는 30분 유효하고 1회 사용하며 본인 세션과 일치해야 한다.

## 7. API / 상호작용 (API & Interaction)

직접 Discord 가입/로그인을 서버에서 거절한다. Kakao profile은 유지한다. Discord bot HTTPS client는 제한시간·429·50007을 구분하며 T06이 재사용한다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG 중복 연결/이전 확인/타회원 확인 거부와 OAuth endpoint 우회, HTTP 오류 기록을 검사한다. 승인된 개인 계정으로 실제 DM을 받기 전에는 실수신 AC를 완료하지 않는다.

- PRD 원래 AC 전체는 TASKS T04a(로컬 구현/자동 검증)와 T04b(실제 제공자 확인)를 합쳐 대응한다. 실제 연동 조건은 b에 유지하고 a 통과를 전체 완료로 취급하지 않는다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 모집 알림·예약 리마인더·DM 안에서의 일정 응답.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
