# Discord 중심 전환의 공식 근거

2026-11-04 독립 researcher `discord_first_research`, `discord_login_plan_evidence`가 공식 문서와 Better Auth 1.7.16을 확인했다. 실제 계정 동의·명령·DM 성공 근거는 아니다.

- Discord `identify`로 `/users/@me`의 ID·username·global_name·avatar를 얻으며 이메일은 별도 scope다. [OAuth2](https://docs.discord.com/developers/topics/oauth2), [User](https://docs.discord.com/developers/resources/user#user-object).
- Better Auth 1.7.16의 Discord 기본 scope는 identify+email이다. `disableDefaultScope:true`, `scope:['identify']`, `mapProfileToUser`에서 `${profile.id}@discord.placeholder.invalid`, `emailVerified:false`를 명시한다. 표시 이름/아바타는 기본 제공자 매핑을 사용한다. [이메일 없는 제공자](https://better-auth.com/docs/concepts/oauth#handling-providers-without-email), [정확한 태그 소스](https://github.com/better-auth/better-auth/blob/93edae16ebae910f57df360d0f43c2dcfa9f8c20/packages/core/src/social-providers/discord.ts).
- 이메일 값은 DB 호환용이며 연락처나 인증된 이메일로 표시하지 않는다. 이메일 로그인·복구·메일 발송을 열지 않는다. 계정 연결을 꺼도 OAuth provider/account 기록은 필요하다. [계정 연결](https://better-auth.com/docs/concepts/users-accounts#account-linking).
- guild command는 지정 서버에만 노출된다. 설치 유형과 실행 context는 별개이며 guild command를 DM slash command로 사용할 수 없다. 이번 기본값은 한 친구 서버·명령 채널, 개인 설치와 DM slash command 제외다. [Application Commands](https://docs.discord.com/developers/docs/interactions/slash-commands).
- interaction은 Gateway 또는 HTTP webhook으로 수신한다. HTTP 경로는 raw body의 Ed25519 서명·timestamp를 확인하고 PING에 응답한다. [Interaction overview](https://github.com/discord/discord-api-docs/blob/main/developers/interactions/overview.mdx).
- 최초 응답은 3초 이내, interaction token은 15분 유효하다. 오래 걸리는 처리는 defer와 후속 응답을 사용한다. 24시간 뒤 버튼 클릭은 원래 전송 token을 재사용하는 게 아니라 새로운 interaction이므로 새 응답 기한이 생긴다. [Receiving/responding](https://github.com/discord/discord-api-docs/blob/main/developers/interactions/receiving-and-responding.mdx).
- 명령 응답의 ephemeral은 호출자만 본다. DM은 원래 수신자 대화이며 DM component actor도 별도로 일치 검증한다. [Ephemeral FAQ](https://support-apps.discord.com/hc/en-us/articles/26501839512855-Ephemeral-Messages-FAQ).
- slash/components 위주라 일반 메시지 내용을 받는 MESSAGE_CONTENT intent는 필요하지 않다. [Gateway](https://github.com/discord/discord-api-docs/blob/main/developers/events/gateway.mdx).
- 명령 성공은 DM 가능성의 증거가 아니다. 사용자가 DM을 차단할 수 있으므로 기존 수신 동의·본인 확인을 유지한다. [DM privacy](https://support.discord.com/hc/en-us/articles/217916488-Blocking-Privacy-Settings).

한 서버·ephemeral 기본값, 웹 전체 흐름, 저장형 inbox 선택은 위 제약에 맞춘 제품/설계 결정이다. 실제 provider 호환성은 T03b/T04b/D01b–D03b에서 검증한다.
