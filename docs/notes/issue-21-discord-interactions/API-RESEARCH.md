# D01 API 근거 — 2026-11-13

공식 문서 연구 결과이며 실제 제공자 성공 근거가 아니다.

- [Overview](https://docs.discord.com/developers/interactions/overview): Ed25519는 timestamp+raw body를 검증하고 invalid signature는 401. PING은 JSON type1으로 응답한다.
- [Receiving and responding](https://docs.discord.com/developers/interactions/receiving-and-responding): 3초 이내 초기 응답, token 15분. type5 defer에 flags64(ephemeral), 이후 PATCH /webhooks/{application_id}/{token}/messages/@original. 3초를 넘기면 token이 무효화된다. DM user와 guild member를 구분하며 custom_id만으로 수신자를 증명할 수 없다.
- [Rate limits](https://docs.discord.com/developers/topics/rate-limits): interaction endpoints는 app global rate limit에서 제외되지만 webhook route limit은 적용된다. 429 retry_after를 존중하고 bot token 인증 실패 제어와 webhook token 실패를 섞지 않는다.
- [Commands](https://docs.discord.com/developers/interactions/slash-commands): autocomplete 옵션은 부분 입력이며 focused option을 가진다. type8 choices는 최대25개다.

5분 timestamp 창, 암호화/삭제, durable inbox, autocomplete 비변경 경계는 프로젝트 정책이다. 중복 요청의 전달 보장을 공식 문서가 제공한다고 가정하지 않는다. ACK 유실·응답 retry와 업무 재실행을 구분한다.
