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

작업자는 15초마다 만기 알림을 처리하고 Steam 목록 동기화를 별도 루프로 실행한다. Steam 키가 없으면 알림 루프만 실행한다. `pnpm worker -- --once`는 만기 알림 한 batch와 설정된 Steam 한 페이지를 함께 시작한 뒤 종료하므로 실제 DM 발송이 일어날 수 있다. `Ctrl+C` 또는 `SIGTERM`에서 새 발송을 멈추고 대기·외부 요청을 중단한다.

Discord 인증 오류로 전체 발송이 보류되면 로컬 환경의 봇 설정을 고친 뒤 운영자 CLI로 해제한다. 호출 제한은 제공자가 준 시각까지 기다리며 DM 차단은 해당 수신자의 실패로 남긴다.

```sh
pnpm notifications reset-provider
pnpm notifications requeue <notification-id>
```

재큐잉은 등록된 종류/버전, 현재 사건·수신 준비, 유효 기한과 발송 한도를 통과한 작업에만 적용한다. T06에는 제품용 알림 종류가 아직 등록되지 않았으며 T07부터 해당 업무와 함께 추가한다. 확인용 DM은 기존처럼 즉시 발송하고 원문 확인 토큰을 outbox에 저장하지 않는다. nonce는 짧은 시간의 중복을 줄이며 정확히 한 번 도착을 보장하지 않는다.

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
