# Discord 전달 계약 확인 — 2026-11-05

독립 researcher `t06_discord_delivery_reference`가 현재 공식 API 문서를 확인했다. 실제 토큰이나 승인되지 않은 수신자에게 요청하지 않았다.

- [Create DM](https://docs.discord.com/developers/resources/user#create-dm): `POST /users/@me/channels`에 `recipient_id`를 전달한다. 기존 DM이 있으면 같은 채널을 반환한다.
- [Create Message](https://docs.discord.com/developers/resources/message#create-message): DM 채널에 메시지를 생성한다. `nonce`는 최대 25자이고 `enforce_nonce: true`는 같은 작성자의 nonce를 최근 몇 분 범위에서 검사해 기존 메시지를 반환한다. 장기간·영구 중복 제거는 보장하지 않는다.
- [Rate Limits](https://docs.discord.com/developers/topics/rate-limits): JSON `retry_after`는 소수점이 가능한 초 단위다. `global: true`, `X-RateLimit-Global: true`, `X-RateLimit-Scope: global`로 전역 제한을 식별한다. 제한 시각을 계산할 때 소수값을 보존하고 기존 제한보다 짧게 갱신하지 않는다.
- [Status Codes](https://docs.discord.com/developers/topics/opcodes-and-status-codes): 401은 인증 누락/무효, 403은 해당 자원의 권한 없음, 50007은 해당 사용자에게 메시지를 보낼 수 없음을 뜻한다. 401을 운영자 해제 전 전체 보류, 403/50007을 대상별 실패로 처리하는 것은 프로젝트의 정책이다.

현재 transport의 API v10을 유지한다. 8초 전달 제한, 최대 6회 cycle, lease와 수신 세대 재검사는 TDD가 정한 정책이며 Discord의 도착 보장이 아니다. 실제 종류별 DM은 해당 업무 이슈에서 검증하고 T06 production registry에는 시험용 종류를 등록하지 않는다.
