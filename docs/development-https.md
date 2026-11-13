# Discord 실제 시험용 HTTPS 준비

2026-11-13 확인. 이 문서는 설정 안내이며 실제 터널·Discord 연동을 실행한 결과가 아니다. 기존 봇 설치와 로그인 키는 재사용한다. 시험은 최신 작업 체크아웃에서 진행하고 원래 작업 폴더의 미커밋 변경을 덮어쓰지 않는다.

## 1. 임시 주소 만들기

macOS에서는 다음 명령으로 Cloudflare Quick Tunnel을 사용할 수 있다. 계정·도메인이 필요하지 않으며 운영 배포용 주소는 아니다. 터널이 실행 중인 동안 로컬 웹을 외부에서 열 수 있다. [공식 설치](https://developers.cloudflare.com/tunnel/downloads/), [Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

```sh
brew install cloudflared
# 웹 터미널
pnpm dev --strictPort
# 별도 터미널 — 시험 중 계속 실행
cloudflared tunnel --url http://localhost:3000
```

출력된 `https://<random>.trycloudflare.com`이 시험 주소다. 터널은 유지한 채 웹만 멈추고 아래 설정을 마친 뒤 재시작한다. 터널을 새로 실행하면 주소도 바뀔 수 있다. 주소가 바뀌면 이 문서의 웹 origin·허용 hostname·Discord URL을 함께 갱신한다.

## 2. 로컬 설정과 웹·작업자

Git에서 제외된 `.env.local`에 아래 설정이 필요하다. 값은 대화·이슈·PR에 붙이지 않는다. Public Key는 Client Secret이나 Bot Token과 다르며 Developer Portal → General Information에서 찾는다.

| 변수 | 설정 |
| --- | --- |
| `BETTER_AUTH_URL` | 위 HTTPS origin, 경로 없이 |
| `DISCORD_APPLICATION_ID` | 기존 Discord 앱의 Application ID (`DISCORD_CLIENT_ID`와 같은 앱) |
| `DISCORD_PUBLIC_KEY` | 같은 앱의 Public Key |
| `DISCORD_GUILD_ID` | 이미 봇을 설치한 시험 서버 ID |
| `DISCORD_COMMAND_CHANNEL_ID` | `/약속`을 허용할 시험 채널 ID |
| `DISCORD_INTERACTION_ENCRYPTION_KEY` | 별도의 무작위 32바이트 Base64 키; 기존 값이 있으면 유지 |
| `DISCORD_EVENTS_PUBLIC_ORIGIN` | D04 예약 이벤트도 시험한다면 같은 HTTPS origin |

기존 `DATABASE_URL`, `BETTER_AUTH_SECRET`, Discord 로그인 ID/secret와 bot token은 유지한다. 암호화 키가 없으면 `openssl rand -base64 32`로 생성해 파일에만 저장한다. 서버·채널 ID는 Discord의 사용자 설정 → 고급 → 개발자 모드를 켠 뒤 해당 항목 우클릭 → ID 복사로 확인한다.

Vite에는 터널의 **정확한 hostname 하나**를 허용한다. 아래 `your-tunnel`을 실제 hostname으로 바꾼다. `https://`나 경로를 붙이지 않는다. Vite의 추가 허용 호스트 환경변수를 사용하므로 소스 설정을 바꿀 필요가 없다. [Vite allowedHosts](https://vite.dev/config/server-options.html#server-allowedhosts).

```sh
# 웹 터미널
__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=your-tunnel.trycloudflare.com pnpm dev --strictPort
# 작업자 터미널 — 같은 .env.local을 읽는 체크아웃에서
pnpm worker:dev
```

## 3. Discord Developer Portal

기존 앱의 [Developer Portal](https://discord.com/developers/applications)에서 다음 두 주소를 각각 설정한다.

| 위치 | 주소 |
| --- | --- |
| General Information → Interactions Endpoint URL | `https://<random>.trycloudflare.com/api/discord/interactions` |
| OAuth2 → Redirects → 추가 | `https://<random>.trycloudflare.com/api/auth/callback/discord` |

기존 localhost Redirect URI는 유지해도 된다. Endpoint 저장 시 Discord가 서명된 PING을 보낸다. 웹·터널이 켜져 있고 수신부 설정이 모두 있어야 저장된다. 로그인 callback과 Interaction Endpoint는 다른 기능이며 한 곳에 같은 경로를 넣지 않는다. [Discord interactions](https://docs.discord.com/developers/interactions/overview), [OAuth2](https://docs.discord.com/developers/topics/oauth2).

봇을 이미 설치했다면 다시 만들 필요가 없다. 시험 서버 설치에 `bot`·`applications.commands` scope가 포함됐는지 확인한다. Cloudflare의 브라우저 PIN 인증을 Endpoint 앞에 두면 Discord가 PING/명령을 보낼 수 없으므로 이번 webhook 시험에는 적용하지 않는다.

## 4. 등록과 실제 확인

```sh
# 현재 명령 확인
pnpm discord:commands
# 이 앱 소유의 /약속 명령만 생성·수정
pnpm discord:commands --apply
```

공개 HTTPS 주소에서 로그인하고 시험 채널의 `/약속 목록`부터 확인한다. 로컬 호스트 로그인 쿠키는 새 HTTPS 호스트에 공유되지 않으므로 그 주소에서 다시 로그인한다. 이후 [D03 DM 시험 순서](integrations.md#d03-제안-dm-버튼-시험)를 따른다. 사용자 둘 이상의 동의와 Discord 화면 결과는 실제 시험 근거로 따로 기록한다.

시험을 마치면 터널을 종료한다. 로컬 사용으로 돌아갈 때 `BETTER_AUTH_URL`을 `http://localhost:3000`으로 되돌리고 웹·작업자를 재시작한다. 고정 도메인·운영 배포는 T14에서 다룬다.
