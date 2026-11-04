# 개인 개발용 외부 연동 설정

개발 주소는 `http://localhost:3000`이다. 앱 설정을 만든 뒤 저장소 루트의 `.env.local`에 값을 저장한다. 이 파일은 Git에서 제외한다. 키·토큰·Client Secret은 대화나 이슈·PR에 붙이지 않는다. 이 문서는 준비 절차이며 실제 로그인·DM 성공 기록은 각 이슈의 검증 문서에 남긴다.

## 카카오 로그인

1. [Kakao Developers](https://developers.kakao.com/)에서 개인 앱을 만든다.
2. 카카오 로그인을 활성화하고 REST API 키를 확인한다. REST API 키를 `KAKAO_CLIENT_ID`로 사용한다. JavaScript 키와 혼동하지 않는다.
3. Client Secret을 생성·활성화하고 `KAKAO_CLIENT_SECRET`으로 저장한다.
4. 카카오 로그인 Redirect URI에 `http://localhost:3000/api/auth/callback/kakao`를 등록한다. 프로토콜·호스트·포트·경로가 앱 설정과 일치해야 한다.
5. 닉네임·프로필 사진 동의 항목을 확인한다. 앱은 이메일 권한 없이 가입할 수 있도록 구현한다. 개인 운영 앱의 `account_email` 권한을 전제하지 않는다.

근거: [앱 키·Client Secret·Redirect URI](https://developers.kakao.com/docs/ko/app-setting/app), [카카오 로그인 사전 설정](https://developers.kakao.com/docs/ko/kakaologin/prerequisite), [동의 항목](https://developers.kakao.com/docs/ko/kakaologin/utilize).

최초 관리자도 첫 방문자에게 자동 부여하지 않는다. 로그인 연동 구현 후 자신의 검증된 카카오 회원번호를 명시적으로 지정하는 절차를 제공한다. 카카오 계정 이메일·닉네임을 관리자 식별자로 사용하지 않는다.

## Discord 연결과 DM 봇

1. [Discord Developer Portal](https://discord.com/developers/applications)에서 Application을 만든다.
2. OAuth2 설정에 `http://localhost:3000/api/auth/callback/discord`를 Redirect URI로 등록한다.
3. Client ID와 Client Secret을 각각 `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`으로 저장한다. 회원 연결 시 앱이 요청하는 scope는 `identify`다.
4. Bot 탭에서 봇과 토큰을 만들고 `DISCORD_BOT_TOKEN`으로 저장한다. 봇 토큰과 OAuth Client Secret은 서로 다르다.
5. 친구들에게 알림을 보내기 전에 본인만 사용하는 시험용 서버에 봇을 설치한다. 설치 링크의 `bot` scope와 회원 연결의 `identify` scope는 목적이 다르다. 관리자 권한이나 Message Content privileged intent는 이 서비스에 필요하지 않다.
6. 시험 계정도 같은 서버에 참여시키고 그 서버의 DM 수신을 허용한다. 앱의 “DM 테스트”를 본인이 누른 뒤 받은 링크를 같은 로그인 계정으로 열어 확인한다.

봇과 같은 서버에 있어도 개인 수신 설정·차단·가입 심사 상태에 따라 DM은 실패할 수 있다. 서버 채널의 `Send Messages` 권한이 개인 DM 성공을 보장하지 않는다. 실패하면 앱에서 설정을 확인하고 다시 시험한다.

근거: [봇 생성과 시험 서버 설치](https://docs.discord.com/developers/quick-start/getting-started), [OAuth2 scopes](https://docs.discord.com/developers/topics/oauth2), [DM 실패 조건](https://support.discord.com/hc/en-us/articles/360060145013-Why-isn-t-my-DM-going-through).

## Steam 게임 목록

1. 본인 Steam 계정으로 [Web API 키 등록](https://steamcommunity.com/dev/apikey)에 접속해 등록 조건과 약관을 확인한다.
2. 등록 화면에서 요구하는 서비스 도메인을 지정하고 발급받은 값을 `STEAM_API_KEY`로 저장한다. 발급 자격이 없거나 등록이 막히면 그 오류만 공유하고 키 값은 공유하지 않는다.
3. 키를 준비하면 서버에서 목록 API 접근을 시험한다. 사용자 검색 때마다 Steam에 요청하지 않고 목록을 DB에 동기화해 검색한다.

기존 `ISteamApps/GetAppList`는 공식 문서에서 deprecated다. `IStoreService/GetAppList`를 사용하되 일반 사용자 키와 호스트의 실제 접근 가능 여부는 T05에서 확인한다. 문서의 partner 호스트 예시만으로 일반 키 접근 성공을 가정하지 않는다.

근거: [Web API 키 인증](https://partner.steamgames.com/doc/webapi_overview/auth), [IStoreService/GetAppList](https://partner.steamgames.com/doc/webapi/IStoreService), [기존 API 폐기 안내](https://partner.steamgames.com/doc/webapi/ISteamApps).

## 로컬 파일에 넣을 항목

실행 환경 작업(T01)의 `.env.example`을 기준으로 `.env.local`을 만든 뒤 다음 값을 채운다. 비어 있는 제공자 설정은 해당 연동을 사용할 수 없는 상태로 표시한다.

```dotenv
KAKAO_CLIENT_ID=
KAKAO_CLIENT_SECRET=
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=http://localhost:3000
DISCORD_CLIENT_ID=
DISCORD_CLIENT_SECRET=
DISCORD_BOT_TOKEN=
STEAM_API_KEY=
```

`BETTER_AUTH_SECRET`은 `openssl rand -base64 32`처럼 무작위로 생성한 서버 전용 값이며, `.env.local`에서만 관리한다. 출력 값을 대화·이슈에 붙이지 않는다. `BETTER_AUTH_URL`은 등록한 Redirect URI의 origin과 맞춘다. 비어 있거나 카카오 키가 없으면 로그인 시작은 실패하며 대체 로그인은 제공하지 않는다.

## 최초 관리자 준비

먼저 [로컬 실행 안내](development.md)에 따라 DB 마이그레이션과 개발 서버를 실행하고 카카오 설정을 채운다. 아직 active admin이 없을 때 다음 CLI로 초대 token을 발급한다. 첫 방문자에게 권한을 주는 HTTP 경로는 없다.

```sh
pnpm identity bootstrap-invite
# 발급된 원문은 한 번만 전달하고 저장소·이슈에는 기록하지 않는다.
```

브라우저에서 `http://localhost:3000/invite/발급된토큰`을 열고 본인 카카오 계정으로 가입한다. CLI는 token만 출력하므로 URL의 `발급된토큰` 부분을 그 값으로 바꾼다. 가입을 마친 뒤 회원 목록에서 본인 subject를 확인한다.

```sh
pnpm identity list-members
pnpm identity promote YOUR_KAKAO_SUBJECT
```

`YOUR_KAKAO_SUBJECT`를 `list-members`에 표시된 본인 active 회원의 정확한 Kakao subject로 바꾼다. 승격 후 `/admin/invitations`에서 친구용 초대를 발급한다. admin이 생기면 bootstrap 초대 발급은 거부된다.

웹과 작업자는 같은 서버 설정을 사용한다. 브라우저로 노출되는 `VITE_` 접두사에 비밀값을 넣지 않는다. 실제 배포 주소는 T14에서 정하고 각 제공자에 HTTPS Redirect URI를 추가한다. 개발용 주소를 운영 주소로 임의 변경하지 않는다.

준비가 끝나면 비밀값 대신 “`.env.local` 설정 완료”와 시험에 사용할 본인 계정이 준비됐는지만 알려주면 된다. 실제 제공자 검증이 끝나기 전에는 T03·T04·T05·T10의 해당 완료 조건을 체크하지 않는다.
