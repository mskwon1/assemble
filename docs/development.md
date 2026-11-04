# 개발 환경

## 요구 사항

- Node.js 22.12 이상 23 미만과 pnpm 10
- Docker Desktop

TanStack Start 1.169.4, Vite 8.3.5, Nitro 3.0.261029-rc 조합을 lockfile로 고정한다. Vite/Nitro 플러그인 순서와 Node 프로덕션 출력은 [TanStack Start 호스팅 가이드](https://tanstack.com/start/latest/docs/framework/react/guide/hosting)를 따른다. PostgreSQL 접근과 SQL 마이그레이션은 [Drizzle PostgreSQL 가이드](https://orm.drizzle.team/docs/get-started/postgresql-new)를 따른다.

## 처음 실행

```sh
pnpm install --frozen-lockfile
test -e .env.local || cp .env.example .env.local
docker compose up -d --wait
pnpm db:migrate
pnpm dev
```

`http://localhost:3000/status`에서 서버 시간 표시를 확인한다. 홈(`/`)은 로그인 전 `/login`으로 이동한다. 외부 제공자 값이 비어 있으면 로그인 설정 안내를 보여 주며 대체 로그인은 제공하지 않는다. 현재 로그인과 관리자 CLI는 [Discord 전환 계획](notes/issue-20-discord-first-plan/README.md)에 따라 Discord 신원을 사용한다. [연동 안내](integrations.md)에 callback·개인 설정·봇 설치와 초기 관리자 절차를 정리했다. 기존 회원이 있는 DB의 자동 신원 이전은 허용하지 않는다.

## 작업자와 데이터베이스

웹과 별도로 다음 명령을 실행한다.

```sh
pnpm build
pnpm worker
```

작업자는 애플리케이션 DB에 연결한 뒤 대기하며 `Ctrl+C` 또는 `SIGTERM`에서 종료한다. 한 번만 연결을 검사하려면 `pnpm worker -- --once`를 쓴다.

개발 DB는 `127.0.0.1:55432/game_schedule`, 테스트 DB는 `127.0.0.1:55433/game_schedule_test`로 고정한다. 두 포트는 loopback에만 바인딩한다. 테스트 명령은 `TEST_DATABASE_URL`이 loopback의 테스트 DB 이름과 포트를 정확히 가리키지 않으면 실행하지 않는다. `docker compose down`은 컨테이너만 내리고 개발 DB 볼륨을 보존한다. 테스트 DB는 tmpfs라 컨테이너 종료 때 사라진다.

```sh
pnpm db:migrate:test
TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@localhost:55433/game_schedule_test pnpm test
```

## 검증과 프로덕션 출력

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm verify:production
pnpm exec playwright install chromium
pnpm test:e2e
```

`pnpm build`는 Nitro의 `.output/server/index.mjs`와 별도 작업자 JavaScript를 만든다. `pnpm start`는 이 Node 출력을 실행한다. `verify:production`은 빌드 결과를 일시적으로 실행해 SSR 문서를 검사하고 종료한다.

`pnpm test:e2e`는 360px, 390px, 430px, 데스크톱에서 공통 UI와 키보드 Dialog 동작을 검사한다. 처음 한 번 Chromium을 설치해야 한다. 시험 서버는 일반 개발 포트와 분리된 `127.0.0.1:3100`에서 시작하며 포트 충돌 시 다른 포트로 이동하지 않는다. `CI=true pnpm test:e2e`로 기존 서버를 재사용하지 않는 시작부터 확인한다. 이미 이 시험 포트를 사용 중이면 먼저 자신이 실행한 시험 서버를 종료한다.

새 checkout에서도 `pnpm install --frozen-lockfile`을 사용한다. `.env.local`과 실제 OAuth·Discord·Steam 키는 커밋하지 않는다. 제공자별 준비는 [integrations.md](integrations.md)를 따른다.
