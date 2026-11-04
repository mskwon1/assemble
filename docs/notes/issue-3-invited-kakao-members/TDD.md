# TDD — 관리자 초대·카카오 로그인

- **작업**: issue-3-invited-kakao-members
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-3-invited-kakao-members` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

관리자 초대 발급/회수 화면, 일회용 초대, 카카오 로그인·세션·활성 회원 경계, 최소 관리자 지정 절차.

## 2. 기술 목표 (Goals)

- Kakao는 유일한 로그인 제공자다. Better Auth 계정이 생겨도 초대 소비 트랜잭션을 통과한 active member만 서비스에 접근한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #1, #2. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

초대 확인 → 서버에 묶인 OAuth state → Kakao callback → 계정 → 초대 단일 소비/회원 활성화 → 보호 화면.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/identity/` | 관리자 초대·카카오 로그인의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/server/identity.functions.ts` | 관리자 초대·카카오 로그인의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/api/auth/$.ts` | 관리자 초대·카카오 로그인의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/login.tsx` | 관리자 초대·카카오 로그인의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/invite/` | 관리자 초대·카카오 로그인의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/admin/` | 관리자 초대·카카오 로그인의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/` | 관리자 초대·카카오 로그인의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

초대 기본 유효기간 7일, 난수 32바이트, 해시만 저장한다. 동시 소비는 행 잠금으로 한 번만 성공한다. 최초 관리자는 명시한 Kakao subject만 허용한다. 이메일 없는 profile은 설치된 provider source의 immutable ID 매핑을 확인해 .invalid 호환 주소로 처리하고 이메일 기능은 제공하지 않는다.

배포본 확인 결과와 정확한 hook은 [AUTH-RESEARCH.md](AUTH-RESEARCH.md)를 따른다. Better Auth 1.7.16의 Kakao subject는 `profile.id`다. 인증 계정 생성 후에도 앱 초대 소비와 active member 활성화가 원자적으로 끝나기 전에는 회원 데이터를 제공하지 않는다. 개인 앱의 실제 callback 검증은 이 소스 확인과 별개다.

## 7. API / 상호작용 (API & Interaction)

세션 조회와 active member 검사는 각 보호 server function/route에 적용한다. 초대 URL을 외부 로그에 남기지 않고 취소/오류는 재시도 화면으로 복귀한다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG 초대 동시 소비/만료/회수/직접 접근 차단을 시험한다. 실제 개인 Kakao 앱의 이메일 없는 callback·SSR·클라이언트 이동을 별도 확인하며 자격 증명 없이는 실제 연동 AC를 완료하지 않는다.

- PRD 원래 AC 전체는 TASKS T03a(로컬 구현/자동 검증)와 T03b(실제 제공자 확인)를 합쳐 대응한다. 실제 연동 조건은 b에 유지하고 a 통과를 전체 완료로 취급하지 않는다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- Discord 준비 완료 판정·모집·개인정보 관리 기능 확대.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
