# D02/D03 Discord adapter 공식 근거 — 2026-11-13

독립 researcher가 같은 날 Discord 공식 문서를 확인한 결과다. 실제 앱 등록·메시지 전송 증거가 아니다.

- Guild 명령은 개별 POST/PATCH/DELETE로 관리할 수 있다. 동일 이름/type/scope의 POST는 그 명령을 갱신하며 bulk overwrite는 전체 명령 집합을 대체하므로 사용하지 않는다. 명령/옵션 이름은 Unicode 문자를 지원해 한국어를 사용할 수 있다. 이름 1–32자, 설명 1–100자, 옵션 최대25개이고 필수 옵션을 앞에 둔다. [Application Commands](https://docs.discord.com/developers/interactions/application-commands).
- 자동완성은 STRING/INTEGER/NUMBER 옵션의 focused 부분 입력을 받는다. 고정 choices와 함께 쓰지 않고 callback type8로 최대25개를 응답한다. 처음 응답은3초 안에 끝내야 한다. [Application Commands](https://docs.discord.com/developers/interactions/application-commands), [Receiving and Responding](https://docs.discord.com/developers/interactions/receiving-and-responding).
- 본인 전용 지연 응답은 type5/flags64이며 원본 응답 PATCH를 사용한다. 토큰 유효기간은15분이고 ephemeral 여부를 나중에 바꾸지 않는다. 응답 embed는 최대10개다. [Receiving and Responding](https://docs.discord.com/developers/interactions/receiving-and-responding).
- 기존 content/embed 메시지의 Action Row는 최대5개, 각 row의 button은 최대5개다. 버튼 custom_id는1–100자이며 메시지 안에서 고유해야 한다. 이 작업은 Components V2를 새로 도입하지 않는다. [Component Reference](https://docs.discord.com/developers/components/reference).
- 버튼 요청은 type3이고 source message가 제공된다. Guild 요청은 guild/channel/member, DM 요청은 user를 사용한다. custom_id만으로 수신자 권한을 판단하지 않고 서버에 저장한 발행 대상·목적·버전을 확인한다. [Receiving and Responding](https://docs.discord.com/developers/interactions/receiving-and-responding).
- 일반 봇 메시지는 bot 인증으로 자신이 보낸 메시지를 수정할 수 있다. 이를 만료한 ephemeral interaction 응답의 대체 수정 경로로 사용하지 않는다. [Message Resource](https://docs.discord.com/developers/resources/message).

서버/채널 제한, 관리자 초대, 수신 준비와 현재 업무 버전 검사는 위 프로토콜과 별개인 우리 서비스 계약이다. 세부 구현 계획과 실제 제공자 검증은 각각 실행 계약/D02b·D03b에서 관리한다.

## Component 응답의 메시지 구분 — 2026-11-13 추가 확인

Type5 DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE + flags64는 component 클릭에도 해당 interaction의 새 ephemeral 응답을 만든다. Type6/7이 클릭한 원 메시지를 갱신하는 방식이다. `PATCH .../messages/@original`은 현재 interaction의 응답을 편집하며 성공 시 Message 객체의 ID를 반환한다. 따라서 sourceMessageId와 새 responseMessageId를 구분한다. D02는 type5를 유지해 다음 페이지를 새 본인 전용 응답으로 보여준다. 이전 binding 폐기는 제공자 자동 동작이 아니라 애플리케이션 정책이다.

근거: [Discord interaction responses](https://docs.discord.com/developers/interactions/receiving-and-responding), [Webhook message edit](https://docs.discord.com/developers/resources/webhook).
