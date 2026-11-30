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

작업자는 만기 DM, Steam 목록, Steam 인기도, Discord 예약 이벤트를 별도 루프로 실행한다. DM과 예약 이벤트는 기본 15초마다 확인하며 Steam 키가 없으면 목록·인기도의 정기 동기화를 생략한다. `pnpm worker -- --once`는 각 작업의 한 batch를 함께 시작한 뒤 종료한다. 실행 환경의 설정과 대기 작업에 따라 실제 DM 발송·이벤트 생성/정리가 일어날 수 있다. `Ctrl+C` 또는 `SIGTERM`에서 새 발송을 멈추고 대기·외부 요청을 중단한다.

게임 인기도는 관리 목록의 주요 게임에 대해 공식 Steam 동시접속자 수를 수집한다. 정상 요청은 전체 작업자 사이 최소 5초 간격이며 각 게임을 1시간 후 갱신한다. 6시간 이상 지난 값은 정렬에서 제외하되 이름 검색은 유지한다. 한글명·별칭은 `src/modules/games/search-metadata.ts`에서 앱 ID와 함께 관리하며 숫자 인기값을 직접 입력하지 않는다.

Discord 작업 없이 Steam 인기도만 초기 수집하려면 DB 마이그레이션·카탈로그 동기화 후 다음 명령을 실행한다. 실행한 환경의 DB에 캐시를 저장하고 최대 80개 due 게임을 조회한 뒤 종료한다. 등록된 주요 게임 전체가 due면 약 5–7분 걸릴 수 있다. API 키 없이 공개 API를 호출하지만 게임 카탈로그 자체에는 기존 Steam 키가 필요하다. 이 명령은 지속 실행 작업자가 아니므로 이후 정기 갱신은 worker 실행이 필요하다.

```sh
pnpm games:refresh-popularity
```

예약 이벤트는 관리자 게시 설정을 활성화한 뒤 새로 확정하는 약속부터 처리한다. 게시를 꺼도 기존 이벤트의 정리 작업은 처리한다. `/admin/discord-events`에서 DB에 기록된 게시 상태를 읽고 원격 상태 확인·복구를 요청한다. 조회 실패와 원격 게시 실패는 별개이며, 활성화 자체가 Discord 연결 성공의 근거는 아니다. 실제 서버 검증 준비는 [예약 이벤트 연동 안내](integrations.md#discord-예약-이벤트-d04-구현-중)를 따른다.

Discord 인증 오류로 전체 발송이 보류되면 로컬 환경의 봇 설정을 고친 뒤 운영자 CLI로 해제한다. 호출 제한은 제공자가 준 시각까지 기다리며 DM 차단은 해당 수신자의 실패로 남긴다.

```sh
pnpm notifications reset-provider
pnpm notifications requeue <workspace-id> <notification-id>
```

재큐잉은 등록된 종류/버전, 현재 사건·수신 준비, 유효 기한과 발송 한도를 통과한 작업에만 적용한다. T06에는 제품용 알림 종류가 아직 등록되지 않았으며 T07부터 해당 업무와 함께 추가한다. 확인용 DM은 기존처럼 즉시 발송하고 원문 확인 토큰을 outbox에 저장하지 않는다. nonce는 짧은 시간의 중복을 줄이며 정확히 한 번 도착을 보장하지 않는다.

개발 DB는 `127.0.0.1:55432/game_schedule`, 테스트 DB는 `127.0.0.1:55433/game_schedule_test`로 고정한다. 두 포트는 loopback에만 바인딩한다. 테스트 명령은 `TEST_DATABASE_URL`이 loopback의 테스트 DB 이름과 포트를 정확히 가리키지 않으면 실행하지 않는다. `docker compose down`은 컨테이너만 내리고 개발 DB 볼륨을 보존한다. 테스트 DB는 tmpfs라 컨테이너 종료 때 사라진다.

```sh
pnpm db:migrate:test
TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@localhost:55433/game_schedule_test pnpm test
```

시험 URL은 실행할 전용 DB를 명시한다. 같은 기기에서 IPv4와 IPv6 시험 DB를 분리한 경우 `[::1]:55433`을 명시하면 브라우저 fixture와 앱 시험 서버도 같은 DB를 사용한다. 마이그레이션 시험은 시험용 스키마·데이터를 초기화하므로 실제 사용할 개발 데이터와 분리된 DB에서 실행한다. 동시에 여러 담당이 같은 시험 DB나 브라우저 포트 3100을 초기화하지 않도록 순서대로 검증한다.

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

## Discord 수신 작업자

D01 수신부는 inbox와 암호화된 응답 토큰을 저장하고 기존 worker의 독립 loop가 기본 1초 간격으로 처리한다. 실제 제품 명령을 등록하기 전에는 production handler 목록이 비어 있다. 웹 화면과 기존 DM·Steam·예약 이벤트 loop는 별도로 동작한다. `.env.example`의 Discord interaction 설정은 웹과 worker에 동일하게 전달한다.

`pnpm test`의 interaction 시험은 시험용 서명과 실제 격리 PostgreSQL을 사용한다. HTTP 시험은 별도의 로컬 포트에서 서버를 시작하고 종료한다. 실제 Discord에 endpoint를 등록하거나 메시지를 보내는 시험은 아니다. `tests/discord-interactions*.test.ts` 및 `docs/notes/issue-21-discord-interactions/TEST-MATRIX.md`에 검증 범위를 기록한다.
