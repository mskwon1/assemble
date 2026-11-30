# 개인 개발용 외부 연동 설정

개발 주소는 `http://localhost:3000`이다. 앱 설정을 만든 뒤 저장소 루트의 `.env.local`에 값을 저장한다. 이 파일은 Git에서 제외한다. 키·토큰·Client Secret은 대화나 이슈·PR에 붙이지 않는다. 이 문서는 준비 절차이며 실제 로그인·DM 성공 기록은 각 이슈의 검증 문서에 남긴다.

## 계획 전환과 현행 코드

계획 변경 #20으로 카카오 로그인·프로필·알림톡 연동을 제거한다. 새 카카오 앱이나 키를 준비할 필요가 없다. 현재 코드와 `.env.example`은 Discord 단일 로그인을 사용한다. 기존 Kakao 회원이 있는 DB의 자동 전환은 migration에서 중단하며 명시적인 소유 확인 없는 계정 이전을 하지 않는다. 실제 제공자 검증 결과는 T03 기록을 따른다.

## Discord 로그인·DM 봇·명령

1. [Discord Developer Portal](https://discord.com/developers/applications)에서 개인 Application을 만든다. General Information의 Name과 Bot의 Username은 모두 `하면하지`로 설정한다.
2. OAuth2에 `http://localhost:3000/api/auth/callback/discord`를 Redirect URI로 등록한다. 웹 로그인은 `identify`만 요청하며 이메일 권한을 요구하지 않는다.
3. Client ID/Secret을 `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`으로 보관한다. 봇 토큰은 별도 `DISCORD_BOT_TOKEN`이다. 비밀값을 대화·이슈에 붙이지 않는다.
4. Application → Installation에서 Guild Install을 활성화한다. 설치 scope는 `bot`, `applications.commands`, 봇 권한은 `0`으로 시작한다. 아래 설치 링크에서 `YOUR_APPLICATION_ID`만 본인의 공개 가능한 Application/Client ID로 바꿔 서버를 선택하고 승인한다. 설치자는 해당 서버의 서버 관리(Manage Server) 권한이 있어야 한다. Administrator 권한·MESSAGE_CONTENT intent는 필요하지 않다.
5. 시험 계정도 같은 서버에 참여시키고 해당 서버의 DM 수신을 허용한다. 웹에서 수신 동의 후 테스트 DM을 요청하고 받은 링크를 같은 로그인 계정으로 확인한다. 명령 실행 성공만으로 DM 수신 가능하다고 판단하지 않는다.
6. D01 실제 검증 때 application ID/public key, 단일 시험 guild ID와 허용 channel ID를 설정한다. Interactions Endpoint URL은 개발용 공개 HTTPS 주소의 `/api/discord/interactions`이며, 서명 검증/PING을 구현한 뒤 등록한다. 개발용 주소는 승인된 tunnel 또는 시험 환경을 사용하며 T14 유료 운영 배포가 먼저 필요하지 않다.
7. D02 구현 후 이 앱이 관리하는 guild command를 명시적으로 등록하고 D01b/D02b를 함께 검증한다. slash command는 서버/허용 채널에서, 제안 버튼은 해당 수신자의 bot DM에서 시험한다.

봇 설치 링크 형식은 다음과 같다. Client Secret·봇 토큰·웹 로그인 callback은 설치 링크에 넣지 않는다. 설치 링크는 회원 로그인과 별개이며 봇 설치만으로 서비스 회원이 되지 않는다.

```text
https://discord.com/oauth2/authorize?client_id=YOUR_APPLICATION_ID&scope=bot%20applications.commands&permissions=0&integration_type=0
```

설치한 봇은 서버 멤버 목록에서 확인한다. 본인 앱의 테스트 설치라면 Public Bot을 켜지 않아도 앱 소유자가 설치할 수 있다. 봇 권한 `permissions=0`과 명령의 `default_member_permissions`는 다른 설정이므로 서로 복사하지 않는다. [공식 봇 설치 흐름](https://docs.discord.com/developers/docs/topics/oauth2#bot-authorization-flow), [Guild Install 설정](https://docs.discord.com/developers/docs/resources/application#configuring-an-install-link-and-default-install-settings).

봇 설치·OAuth scope 동의·서비스 관리자 초대·DM 수신 확인은 서로 다른 절차다. Discord 서버 역할은 앱 가입/관리 권한을 부여하지 않는다. [OAuth2](https://docs.discord.com/developers/topics/oauth2), [명령 등록](https://docs.discord.com/developers/docs/interactions/slash-commands), [Interactions](https://github.com/discord/discord-api-docs/blob/main/developers/interactions/overview.mdx), [DM 수신 설정](https://support.discord.com/hc/en-us/articles/360060145013-Why-isn-t-my-DM-going-through).

## Discord 예약 이벤트 (D04a 구현·검증 완료, D04b 실제 시험 준비)

기존 개인 앱/봇을 재사용한다. 초기 DM 설치의 권한 0만으로는 이벤트를 만들 수 없다. D04 구현/실제 시험 때 대상 친구 서버의 봇 역할에 서버 수준 **Create Events**를 추가한다. 봇 자신의 이벤트만 관리하므로 Administrator/Manage Events를 기본 요구하지 않는다. 사용자 로그인 OAuth scope는 늘리지 않는다.

첫 유형은 External이고 웹 상세 링크를 location/description에 연결한다. 로컬 구현·자동 검증에는 실제 서버 설정을 바꿀 필요가 없다. D04b 실제 검증 때 다음을 준비한다.

1. **시험 서버**: 친구들과 사용할 서버 한 곳을 정한다. Discord의 개발자 모드를 켠 뒤 서버 메뉴에서 서버 ID를 복사한다. ID는 비밀키가 아니며 서버 설정 `DISCORD_GUILD_ID`에 넣는다.
2. **봇 역할**: 서버 설정 → 역할에서 설치한 봇의 역할에 **이벤트 만들기(Create Events)** 권한을 부여한다. 기존 봇을 다시 만들거나 토큰을 새로 발급할 필요는 없다. 봇이 만든 이벤트만 다루므로 관리자 권한은 요구하지 않는다.
3. **시험 주소**: 친구 기기에서도 열리는 HTTPS 앱 주소를 준비한다. `localhost`는 다른 기기에서 사용할 수 없다. 유료 도메인·T14 배포가 선행 조건은 아니며 시험 환경이나 임시 공개 주소를 사용할 수 있다. 주소가 정해지면 Discord OAuth Redirect URI에도 그 주소의 `/api/auth/callback/discord`를 등록하고 실제 앱의 인증 주소를 맞춘다.
4. **게시 동의**: 앱 관리자 화면에서 서버 전체에 게임명·시각·웹 링크가 보이는 범위를 확인한 뒤 게시를 켠다. 앱에 가입하지 않은 서버 멤버에게도 이벤트의 요약 정보가 보이므로 친구 서버의 구성원 범위를 먼저 확인한다.
5. **시험 참여자**: 본인 외에 초대 가입·DM 수신 확인을 마친 친구 또는 시험 계정 한 명을 준비하면 전원 동의·취소·재확정과 예약 DM을 함께 검증할 수 있다.

공개 링크의 기준은 서버 설정 `DISCORD_EVENTS_PUBLIC_ORIGIN`이며, 생략하면 `BETTER_AUTH_URL`을 사용한다. HTTPS·자격 증명 없음·localhost/loopback 아님을 검사한다. 관리자 활성화 때 서버 ID와 origin을 저장하고, 이후 환경값이 바뀌면 다시 확인해야 한다. 실제 운영에서는 이 origin을 실제 앱 주소와 일치시킨다. 자동 브라우저 시험의 가상 HTTPS origin은 외부 접속 성공의 근거가 아니다.

관리자 화면에서 서버 전체에 게임명·시간·웹 링크가 보인다는 안내를 확인하고 게시를 활성화한다. 앱 초대와 서버 가입은 별개다. 비활성화하면 새 게시를 막고 기존 봇 이벤트 정리를 진행한다. 노출 범위가 맞지 않으면 켜지 않는다. 자세한 실제 시험·오류 복구 계약은 [D04 TDD](notes/issue-36-discord-scheduled-events/TDD.md), 공식 근거는 [API 조사](notes/issue-36-discord-scheduled-events/API-RESEARCH.md)에 있다.

활성화는 게시 요청을 허용하는 설정이며 연결 성공을 보장하지 않는다. 작업자가 실제 봇 신원을 확인한 뒤 게시하고, 웹에 결과를 표시한다. 활성화 전에 확정한 약속을 소급 게시하지 않는다. 상세·관리 화면의 로컬 검증과 실제 Discord 서버에서의 검증은 [D04 작업 기록](notes/issue-36-discord-scheduled-events/README.md)에서 구분한다. 이 안내를 작성하면서 실제 봇 권한·서버 설정·원격 이벤트를 변경하지 않았다.

## Steam 게임 목록

1. 본인 Steam 계정으로 [Web API 키 등록](https://steamcommunity.com/dev/apikey)에 접속해 등록 조건과 약관을 확인한다.
2. 등록 화면에서 요구하는 서비스 도메인을 지정하고 발급받은 값을 `STEAM_API_KEY`로 저장한다. 발급 자격이 없거나 등록이 막히면 그 오류만 공유하고 키 값은 공유하지 않는다.
3. 키를 준비하면 서버에서 목록 API 접근을 시험한다. 사용자 검색 때마다 Steam에 요청하지 않고 목록을 DB에 동기화해 검색한다.

2026-11-05 localhost로 등록했다고 사용자가 알려 준 키로 public 호스트의 실제 목록 접근·20,000개 부분 동기화와 검색을 확인했다. [실제 제공자 검증](notes/issue-5-steam-search/LIVE-VERIFICATION.md)에 범위와 한계를 기록한다. 공개 문서는 localhost 허용 형식/Origin 제한을 명시하지 않으므로 운영 도메인 등록 정보는 배포 때 다시 확인한다.

기존 `ISteamApps/GetAppList`는 공식 문서에서 deprecated다. `IStoreService/GetAppList`를 사용하되 일반 사용자 키와 호스트의 실제 접근 가능 여부는 T05에서 확인한다. 문서의 partner 호스트 예시만으로 일반 키 접근 성공을 가정하지 않는다.

근거: [Web API 키 인증](https://partner.steamgames.com/doc/webapi_overview/auth), [IStoreService/GetAppList](https://partner.steamgames.com/doc/webapi/IStoreService), [기존 API 폐기 안내](https://partner.steamgames.com/doc/webapi/ISteamApps).

## 로컬 파일에 넣을 항목

실행 환경 작업(T01)의 `.env.example`을 기준으로 `.env.local`을 만든 뒤 다음 값을 채운다. 비어 있는 제공자 설정은 해당 연동을 사용할 수 없는 상태로 표시한다.

```dotenv
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=http://localhost:3000
DISCORD_CLIENT_ID=
DISCORD_CLIENT_SECRET=
DISCORD_BOT_TOKEN=
# D04 예약 이벤트. 실제 시험 주소를 정한 뒤 설정한다.
DISCORD_GUILD_ID=
DISCORD_EVENTS_PUBLIC_ORIGIN=
# D01 수신부 설정. 제품 명령은 D02 등록 후 사용한다.
DISCORD_APPLICATION_ID=
DISCORD_PUBLIC_KEY=
DISCORD_COMMAND_CHANNEL_ID=
DISCORD_INTERACTION_ENCRYPTION_KEY=
STEAM_API_KEY=
```

`BETTER_AUTH_SECRET`은 `openssl rand -base64 32`처럼 무작위로 생성한 서버 전용 값이며, `.env.local`에서만 관리한다. 출력 값을 대화·이슈에 붙이지 않는다. `BETTER_AUTH_URL`은 등록한 Redirect URI의 origin과 맞춘다. D01의 `DISCORD_INTERACTION_ENCRYPTION_KEY`는 별도의 무작위 32바이트 키를 생성해 서버에서만 사용하며 AES-256-GCM 암호화에 사용한다. 수신부 설정이 빠지면 요청을 접수하지 않는다. 비어 있거나 Discord 로그인 키가 없으면 로그인 시작은 실패하며 대체 로그인은 제공하지 않는다.

## 최초 관리자 준비

먼저 [로컬 실행 안내](development.md)에 따라 DB 마이그레이션과 개발 서버를 실행하고 Discord 전환 구현과 설정을 채운다. 현재 CLI는 Discord subject를 사용한다. active admin이 없을 때 초대 token을 발급한다. 첫 방문자에게 권한을 주는 HTTP 경로는 없다.

```sh
pnpm identity bootstrap-invite
# 발급된 원문은 한 번만 전달하고 저장소·이슈에는 기록하지 않는다.
```

브라우저에서 `http://localhost:3000/invite/발급된토큰`을 열고 본인 Discord 계정으로 가입한다. CLI는 token만 출력하므로 URL의 `발급된토큰` 부분을 그 값으로 바꾼다. 가입을 마친 뒤 회원 목록에서 본인 subject를 확인한다.

```sh
pnpm identity list-members
pnpm identity promote YOUR_DISCORD_SUBJECT
```

`YOUR_DISCORD_SUBJECT`를 `list-members`에 표시된 본인 active 회원의 정확한 Discord subject로 바꾼다. 승격 후 `/admin/invitations`에서 친구용 초대를 발급한다. admin이 생기면 bootstrap 초대 발급은 거부된다.

웹과 작업자는 같은 서버 설정을 사용한다. 브라우저로 노출되는 `VITE_` 접두사에 비밀값을 넣지 않는다. 실제 배포 주소는 T14에서 정하고 각 제공자에 HTTPS Redirect URI를 추가한다. 개발용 주소를 운영 주소로 임의 변경하지 않는다.

준비가 끝나면 비밀값 대신 “`.env.local` 설정 완료”와 시험에 사용할 본인 계정이 준비됐는지만 알려주면 된다. 실제 제공자 검증이 끝나기 전에는 T03·T04·T05·T10·D01–D04의 해당 실제 완료 조건을 체크하지 않는다.

## Discord 수신부 로컬 검증과 실제 연결의 구분

D01은 `/api/discord/interactions`에서 원문 서명과 호출 위치를 검사하고, 접수한 작업을 DB에 저장해 별도 worker가 처리한다. `DISCORD_APPLICATION_ID`는 같은 Discord 앱의 Application ID이며 OAuth Client ID와 같은 앱을 가리켜야 한다. `DISCORD_PUBLIC_KEY`는 해당 앱 General Information의 공개 키다. `DISCORD_COMMAND_CHANNEL_ID`는 명령을 허용할 단일 서버 채널이다. 암호화 키는 로그인 secret·bot token과 별도로 생성한다.

웹과 worker에 같은 설정을 전달한다. 키를 바꾸면 이전 키로 저장한 짧은 수명의 응답 토큰은 복호화되지 않으므로, 진행 중 작업이 없는 시점에 교체한다. 토큰·서명 요청 원문은 대화나 이슈에 올리지 않는다.

D02 production 연결은 `/약속 목록`, `/약속 내일정`, `/약속 만들기`, `/약속 마감`을 제공한다. 실제 명령 등록·사용과 D03 제안 DM 버튼, D01b–D03b의 실제 HTTPS 검증은 별도다. 로컬 시험은 생성한 시험 서명과 격리 DB를 사용하며 실제 Discord 계정으로 메시지를 보내지 않는다.

## D02 모집 명령 등록과 시험

앱 서버와 별도 worker를 함께 실행하고 위 D01 설정을 준비한다. `BETTER_AUTH_URL`은 카드의 웹 링크 기준이다. Interactions Endpoint URL에는 접근 가능한 HTTPS 주소를 설정한다. preview도 Discord 목록을 읽으므로 bot token과 네트워크 연결이 필요하다.

```sh
pnpm discord:commands
pnpm discord:commands --apply
```

`--apply`만 `/약속`을 개별 생성·수정한다. 다른 명령을 삭제하거나 전체 목록을 덮어쓰지 않으며 worker 시작 시 자동 등록하지 않는다. 실제 적용·시험은 D02b에서 수행하고 결과를 기록한다.

초대된 active 회원으로 지정 채널에서 `/약속 만들기`를 실행한다. 게임명 일부를 입력해 Steam 캐시의 선택지를 고른다. STRING 선택값을 서버에서 app ID로 검증한다. 주 모집은 월요일 기준일, 월 모집은 연도·월을 입력한다. 최소/최대 인원에는 방장이 포함되고 플레이 시간은 30분 배수다.

목록은 본인에게만 네 모집씩 표시된다. 버튼 번호와 카드 번호가 같은 모집을 가리킨다. 버튼은 15분 뒤 만료되므로 `/약속 목록`을 다시 실행한다. 참가 취소·마감·확정 빈자리 참가도 웹과 같은 권한·상태 검사를 거친다. 전체 취소·재오픈·시간 조율·양도는 웹에서 수행한다.

자동 시험은 외부 HTTP 대역을 사용했다. 실제 Discord의 게임명 자동완성, ephemeral 카드·버튼과 웹 결과 일치를 확인하기 전에는 D02b 완료로 표시하지 않는다.

## D03 제안 DM 버튼 시험

D03a는 로컬 구현·독립 자동 검증을 마쳤으며 실제 Discord 성공은 아직 확인하지 않았다. 실제 시험에서는 D01과 같은 HTTPS ingress 및 worker 설정에서 아래 흐름을 확인한다. 제안 버튼에는 별도 slash command 등록이 필요하지 않다.

1. 관리자 초대를 받은 시험 회원 둘 이상이 로그인하고 각자 DM 수신 동의·확인을 마친다.
2. 모집·가능 시간 제출을 완료하고 방장이 시간을 제안한다. 다른 참가자의 DM에 게임명, 날짜·요일·시작/종료·플레이 시간·한국 시간, 응답 기한과 웹 링크가 보이는지 확인한다.
3. 한 제안에서 ‘동의’를 눌러 웹의 동의 수와 최종 확정 여부가 일치하는지 확인한다. 다른 제안에서는 ‘어려워요’를 눌러 새 시간 입력으로 돌아오는지 확인한다.
4. 이미 답했거나 기한이 지난 원문 버튼, 재제안 전 DM, 참가 취소·수신 동의 철회 후 DM이 새 일정에 답하지 않는지 확인한다. 응답을 바꾸거나 기한 연장 후 원래 버튼이 만료된 경우 웹으로 이동한다.
5. 원문 버튼 제거에 실패해 버튼이 남아도 이미 저장한 응답을 되돌리지 않고, 재클릭 시 현재 상태를 안내하는지 확인한다. 실제 DM에서 응답 표시 방식도 확인한다.

시험 결과는 [D03 검증 기록](notes/issue-23-discord-proposal-actions/VERIFICATION.md)에 남긴다. 토큰·개인 DM 본문·개인 프로필은 기록하지 않는다. API 대역 테스트 통과는 이 실제 D03b 검증을 대신하지 않는다.

공개 주소가 아직 없다면 [개발용 HTTPS 준비](development-https.md)의 Quick Tunnel·정확한 Vite hostname 허용·Discord Portal 설정 순서를 따른다.

## 채널 시간 입력 현황 (#58)

개인 DM과 함께 지정 채널에서 응답 여부를 공유한다. 기존 `DISCORD_GUILD_ID`, `DISCORD_COMMAND_CHANNEL_ID`, `DISCORD_BOT_TOKEN`, `DISCORD_EVENTS_PUBLIC_ORIGIN`을 사용한다. 별도 명령 등록이나 메시지 내용 읽기용 privileged intent는 필요하지 않다. 대상은 같은 서버의 일반 텍스트 채널이며, 봇에게 채널 보기와 메시지 보내기 권한을 준다. 웹과 worker에는 같은 환경변수를 전달한다.

관리자 화면 `/admin/discord-channel-status`에서 공개 범위를 확인하고 게시를 켠다. 그 이후 새로 시간 조율을 시작하는 모집부터 대상이다. 과거 모집을 한꺼번에 게시하지 않는다. 채널을 읽는 사람은 참가자 Discord 태그와 제출 여부를 볼 수 있으며, 개인별 가능 시간은 공개하지 않는다. 웹 시간 입력에는 기존 로그인·참가 권한이 필요하다.

처음 시간 입력을 요청하는 메시지에서만 참가자 호출을 허용한다. 이후 응답·참가 취소·재조율은 같은 메시지를 약 5초 간격으로 갱신하고 재호출하지 않는다. 빈 시간을 제출해도 응답 완료로 표시하며 초안 저장은 미응답이다. 40명을 넘거나 메시지 한도를 넘는 모집은 상태판 게시 실패로 표시하지만 웹과 DM은 유지한다.

서버의 별도 worker를 실행해야 현황이 갱신된다. 생성 요청의 결과를 알 수 없거나 메시지가 삭제되면 자동으로 다시 만들지 않는다. 관리자 화면에서 상태를 확인하고 복구한다. 재게시 시 이전 메시지가 남아 중복될 수 있으므로 Discord 채널을 확인한다. 게시를 끄면 알려진 메시지의 신원과 입력 버튼을 제거하며, 권한 문제가 있으면 관리자 확인이 필요하다. 생성 결과를 알 수 없어 메시지 ID가 없는 경우에는 정리 완료로 간주하지 않으므로 실제 채널도 확인한다.

실제 시험은 새 모집 마감 → 최초 태그와 입력 링크 → 초안 저장 시 미응답 유지 → 제출 시 같은 메시지 갱신 → 재조율·중지 순서로 확인한다. [검증 기록](notes/issue-58-channel-status/VERIFICATION.md)의 실제 제공자 항목은 대역 테스트와 별도로 남긴다.
