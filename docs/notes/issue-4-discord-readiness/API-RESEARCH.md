# Discord REST 확인 — 2026-11-04

독립 researcher `discord_api_evidence`가 공식 문서를 확인했다. 실제 메시지는 보내지 않았다.

- identify만으로 안정적인 Discord user ID를 얻는다. ID는 string snowflake로 저장하며 닉네임은 식별자로 쓰지 않는다.
- 서버 bot token으로 POST /users/@me/channels {recipient_id}, 이후 POST /channels/{id}/messages를 호출한다. 기존 DM 채널이 있으면 재사용된다. 사용자 OAuth token을 DM 발송에 쓰지 않는다.
- 요청은 allowed_mentions: {parse: []}로 mention을 끈다. nonce는 작업별 안정적인 25자 이하 값과 enforce_nonce:true를 사용할 수 있지만 보장 기간은 몇 분뿐이다. 영구적인 정확히 한 번 발송을 주장하지 않는다.
- 429의 retry_after와 global 제한을 존중한다. timeout/network/5xx만 제한적으로 재시도한다. 50007은 수신 차단, 401은 잘못된 설정으로 자격 증명 발송 중단, 403은 접근 실패로 분류한다. 원인 변경 없이 반복 재시도하지 않는다.
- 성공 응답은 메시지 생성 수락이지 사람의 확인이 아니다. active member + 현재 binding revision + 만료 + 일회용 token hash를 검사하는 웹 확인만 ready로 전환한다.
- HTTP는 앱 트랜잭션 밖에서 실행한다. 로그에는 비밀값·DM 본문·확인 원문 token을 남기지 않는다.

근거: [User](https://docs.discord.com/developers/resources/user), [Message](https://docs.discord.com/developers/resources/message), [Rate limits](https://docs.discord.com/developers/topics/rate-limits), [Status codes](https://docs.discord.com/developers/topics/opcodes-and-status-codes), [OAuth2](https://docs.discord.com/developers/topics/oauth2).

## 과거 설계 근거: Better Auth 1.7.16 연결 후크

아래는 폐기된 secondary linking 설계의 조사 이력이다. 현재 구현 계약은 ADR-0003과 새 TDD이며 이 후크 흐름을 다시 구현하지 않는다.

독립 architect `t04_link_boundary_advice`가 배포 패키지의 소스를 대조했다. 실제 앱의 callback 성공 근거는 아니다.

- `@better-auth/core/dist/oauth2/link-account.mjs` 31–64: link-start의 암호화된 원래 세션 token을 복호화해 user/만료를 검사한 뒤 validation을 호출한다. `link-account` validation의 `user.id`는 기존 target auth user ID다. Discord subject는 raw `source.oauth.profile.id`로 구분한다.
- 같은 파일 74–94: 이미 같은 provider/account가 있으면 update, 없으면 create다. account create hook만으로 재연결을 처리할 수 없다.
- `@better-auth/core/dist/db/with-hooks.mjs` 25–42, 62–78: create/update after hook은 해당 인증 계정 쓰기 이후에 실행된다. 앱 binding은 이 이후의 별도 트랜잭션으로 확정한다.
- `@better-auth/core/dist/db/get-tables.mjs` 198–221: 기본 account 정의는 userId index만 둔다. 앱 마이그레이션이 provider/account 복합 고유 제약을 추가한다.
- `better-auth/dist/api/routes/account.mjs` 240–249: `/link-social`은 인증된 session user ID와 암호화한 session token을 OAuth state에 넣는다. 앱 intent에는 원문 token 대신 session row ID를 저장하고 validation·finalization에서 다시 생존을 검사한다.
- `@better-auth/core/dist/api/state/oauth.mjs` 21–36, `better-auth/dist/oauth2/state.mjs` 21–33: 서버 context와 클라이언트 additionalData는 별개다. 검증한 intent ID는 `addOAuthServerContext`로 전달한다.

검토 중 같은 intent를 재시도에 재사용하는 방안도 살폈으나, 서로 다른 callback의 검증 ID 덮기를 피하려고 **OAuth 시도마다 새 intent**로 확정했다. `created → started` CAS가 성공한 요청만 OAuth state를 만들고, 새 시도는 이전 미완료 intent를 대체한다. 검증된 ID는 NULL 또는 같은 값일 때만 기록한다. 최종안은 독립 architect가 CLEAR로 확인했다. 실제 구현 전 별도 문서 verifier 판정은 VERIFICATION.md에 기록한다.
