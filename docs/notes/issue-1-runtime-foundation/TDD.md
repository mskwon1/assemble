# TDD — 앱 실행·DB·검증 기반

- **작업**: issue-1-runtime-foundation
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-1-runtime-foundation` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

## 1. 개요 / 범위 (Overview)

TanStack Start 프로젝트, 버전/lockfile, 웹·작업자 실행 명령, PostgreSQL 마이그레이션, 환경 예제와 최소 CI.

## 2. 기술 목표 (Goals)

- TanStack Start Vite 앱과 별도 Node 작업자를 한 패키지에 둔다. PostgreSQL은 Drizzle의 커밋된 SQL 마이그레이션으로 관리하고 테스트 DB를 별도로 둔다.

## 3. 배경 / 제약 (Context)

선행 이슈: 없음. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

구현한 조합은 Node 22.18.0 / pnpm 10.17.1, Start 1.169.4 / Router 1.170.46 / React 19.3.1, Vite 8.3.5 / Nitro 3.0.261029-rc, Drizzle ORM 0.45.4 / Kit 0.31.10 / pg 8.23.1이다. `package.json`과 `pnpm-lock.yaml`을 기준으로 설치한다. Nitro는 RC이므로 빌드된 Node 출력의 시작·재시작을 실제 검사한다. 공식 플러그인 순서는 [Start 호스팅 가이드](https://tanstack.com/start/latest/docs/framework/react/guide/hosting), 마이그레이션은 [Drizzle PostgreSQL 가이드](https://orm.drizzle.team/docs/get-started/postgresql-new)에 근거한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

설치 → route 생성 → 개발 웹 / 프로덕션 빌드 → Node 웹 시작. 별도 작업자 시작 → DB 상태 검사 → 종료 신호 처리. 빈 테스트 DB → migrate → 같은 migrate 재실행 → 검증.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `package.json` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `pnpm-lock.yaml` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `vite.config.ts` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `tsconfig.json` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/router.tsx` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/db/` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/worker/` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `compose.yaml` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `.github/workflows/ci.yml` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `.env.example` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `docs/development.md` | 앱 실행·DB·검증 기반의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

현재 업무 테이블을 미리 만들지 않는다. 최소 schema version/health 확인에 필요한 것만 생성한다. DATABASE_URL과 TEST_DATABASE_URL을 분리하며 테스트가 일반 DB를 초기화하지 못하도록 DB명·주소를 검사한다. Node/pnpm과 실제 설치 가능한 호환 버전을 고정한다.

구현은 Drizzle Kit의 SQL·journal과 공식 `drizzle-orm/node-postgres/migrator`를 사용한다. 테스트 URL은 loopback의 55433 포트와 `game_schedule_test`에 한정하고 query/hash를 거절한다. 개발 DB는 별도 55432 포트이며 두 Docker 포트는 127.0.0.1에만 바인딩한다. 이미지 digest와 CI Action commit도 고정했다.

## 7. API / 상호작용 (API & Interaction)

개발/프로덕션 HTTP 200, SSR 문구, 정적 자원, 직접 URL, 서버 함수 호출과 재시작을 검사한다. 작업자 시작/종료는 웹 없이 확인한다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

새 임시 checkout 또는 복사본에서 frozen install, typecheck, lint, 단위/실제 PG 통합 테스트, build, production smoke를 실행한다. 빈 DB migrate 2회와 DB 분리 거부 테스트를 포함한다.

- PRD AC1–AC3 → 아래 TASKS의 T01 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 업무 전체 스키마·인증·알림 로직·유료 배포.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
