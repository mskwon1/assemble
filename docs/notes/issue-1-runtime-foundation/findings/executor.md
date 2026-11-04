# T01 구현 발견 사항

## 확인한 내용

- `pnpm dlx @tanstack/cli@latest create`로 임시 공식 빈 앱을 생성해 Start 1.169.4, Router 1.170.46, React 19.3.1, Vite 8.3.5의 실제 설치·빌드를 확인했다. 이 저장소는 아키텍처 문서에 맞춰 Nitro 3.0.261029-rc를 추가하고 Vite 플러그인 순서를 `tanstackStart()`, `nitro()`, `react()`으로 고정했다.
- PostgreSQL 17.11 컨테이너의 실제 digest는 `sha256:3b0cda93be7c8dba2ed484d19393d93845dc3dafb88973e248ba8e6d99d784e1`이다. 개발과 테스트 포트는 loopback으로만 연다.
- Drizzle Kit이 생성한 `drizzle/meta/_journal.json`과 SQL을 사용하며, 실행은 `drizzle-orm/node-postgres/migrator`가 담당한다. 별도 마이그레이션 추적 테이블을 만들지 않는다.

## 구현 중 수정한 위험

- 테스트 DB URL은 `localhost`·`127.0.0.1`·`::1`의 loopback, `55433`, `game_schedule_test`, query/hash 없음만 허용한다. 일반 개발 DB나 URL query로 우회한 대상에는 migration/test를 실행하지 않는다.
- 초기 worker는 시그널 listener만 두면 Node event loop가 즉시 끝날 수 있어 keep-alive interval을 추가하고 `SIGINT`/`SIGTERM`에서 해제하도록 했다.

## 실행 근거

- 로컬 개발 DB: Drizzle migration 두 번, `worker -- --once`, 장기 worker의 `SIGTERM` 종료를 확인했다.
- 로컬 테스트 DB: URL guard 3건과 빈 DB migration/re-run 통합 테스트를 통과했다.
- 새 임시 복사본: `pnpm install --frozen-lockfile`, typecheck, lint, build, production smoke를 통과했다. 개발 서버의 직접 `/status` 접근도 확인했다.
- production smoke는 빌드된 Node 서버를 두 번 시작하여 SSR의 server-function 결과, 직접 경로, CSS asset, 재시작을 검사한다.

## 독립 검토 1차 보완

- 1차 검토는 migration test가 Drizzle의 실제 `drizzle.__drizzle_migrations` 저널을 지우지 않아 빈 DB를 증명하지 못한 점을 FAIL로 판정했다. fixture는 이제 보호된 테스트 DB에서만 `runtime_schema_version`과 공식 저널 행을 초기화하고, 첫 실행의 테이블·저널 생성과 두 번째 실행의 데이터·저널 보존을 확인한다. Vitest 파일 병렬 실행도 끈다.
- 1차 검토는 production smoke가 고정 포트와 늦은 `exit` listener 때문에 다른 프로세스를 검사하거나 종료 후 대기할 수 있음을 지적했다. 검사는 매번 loopback 임시 포트를 고르고, child error/exit를 시작 직후 감시하며, 준비·종료 모두 제한 시간을 둔다. 조기 종료 child가 실패로 보고되는 음성 검사를 먼저 실행한다.
- 보완 후 새 임시 checkout에서 `pnpm install --frozen-lockfile`, `.env.example` 기반 실제 PostgreSQL test, typecheck, lint, build, production smoke를 다시 통과했다.

## 남은 범위

- T03 이후에만 실제 Kakao/Discord/Steam 자격 증명과 연동을 검증한다. T01은 비밀값 없이 실행된다.
