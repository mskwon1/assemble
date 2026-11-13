# D03 Discord DM 버튼 API 근거

- 확인일: 2026-11-13
- 실제 제공자 시험 결과가 아닌 공식 문서 근거다.

## 메시지와 클릭

봇은 DM 메시지에 content와 legacy action row/button을 함께 보낼 수 있다. non-link 버튼은 opaque custom_id를 사용하고 클릭 때 해당 값이 돌아온다. Components V2 flag는 이번에 사용하지 않는다. [Components](https://docs.discord.com/developers/components/reference), [Message](https://docs.discord.com/developers/resources/message).

DM component interaction은 type3이며 top-level user, channel_id와 원본 message로 actor/source를 확인한다. type5 deferred 응답과 EPHEMERAL flag64는 일반 callback 계약에 허용된다. DM 제외 조건이 없다는 문서 구조상의 해석이며 실제 DM 표시 경험은 D03b에서 확인한다. 최초 응답은3초 안에, interaction token은15분 동안 사용한다. [Receiving and Responding](https://docs.discord.com/developers/interactions/receiving-and-responding).

## 전달과 복구

메시지 생성의 nonce와 enforce_nonce는 같은 author의 동일 nonce를 최근 몇 분 동안 중복 완화한다. 정확한 기간이나 영속적인 한 번 전달을 보장하지 않는다. DB binding 재사용·lease·업무 idempotency를 유지해야 한다. [Create Message](https://docs.discord.com/developers/resources/message).

봇이 작성한 DM의 components는 channel/message ID로 수정할 수 있다. 버튼 비활성화는 보조 UX이며 권한·현재 제안 판단을 대신하지 않는다. [Edit Message](https://docs.discord.com/developers/resources/message).
