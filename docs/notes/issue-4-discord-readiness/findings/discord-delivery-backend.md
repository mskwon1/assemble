# T04a backend implementation findings

- **날짜**: 2026-11-05
- **담당 범위**: 수신 동의 세대, hash-only 확인 challenge, Discord REST DM 전송 경계, PostgreSQL 자동 검증

## 구현한 계약

- `discord_delivery_preferences`는 active member별 동의·확인·실패 상태와 generation을 소유한다. 실제 동의 값이 바뀔 때만 generation을 증가시키며, 같은 값 요청은 현재 ready 상태를 유지한다.
- `discord_delivery_challenges`는 32바이트 난수의 SHA-256 hash, 회원, generation, 30분 만료와 소비 시각만 저장한다. 원문 token은 전송 호출의 메모리와 DM 확인 URL에만 존재한다.
- 새 테스트 DM은 같은 회원의 이전 미소비 challenge를 소비 처리한다. 전송 실패 기록은 challenge ID와 generation이 모두 현재일 때만 저장해 늦은 외부 HTTP 결과가 새 동의 세대를 덮지 못하게 한다.
- Discord REST는 bot token으로 DM 채널을 만든 뒤 메시지를 보내며, 전체 8초 AbortSignal을 공유하고 `allowed_mentions.parse=[]`를 보낸다. 설정 누락, 429의 retry_after/global, 50007, 401, 403, timeout, network, 5xx를 구분한다. transport 결과는 `global`을 보존한다. 현재 회원별 preference는 개인 UI용 code와 안전하게 올림한 정수 재시도 초만 저장하며, T06의 provider-wide gateway가 별도로 global 제한을 소유한다.
- HTTP 성공은 확인 완료가 아니다. 본인 active member가 POST 확인을 한 뒤에만 `ready`가 된다.

## 검증 근거

- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm vitest run tests/discord-delivery.test.ts` — 11 tests passed.
  - hash-only 저장, 타 회원·중복·만료 token 거부, generation 멱등/무효화, 같은 generation의 재전송 supersession, 철회와 확인 경합, 늦은 전송 실패 fencing을 포함한다.
  - Discord HTTP 401/403/50007/429 global/retry_after/5xx·설정 누락·network·abort 분류와 mention 비활성화, 2.5초 429를 DB에 3초로 안전하게 저장하는 회귀를 포함한다.
- `pnpm typecheck` — passed.
- `pnpm lint` — passed.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm vitest run tests/migrate.integration.test.ts` — 2 tests passed; empty DB 적용·재실행과 기존 populated Kakao cutover 차단을 확인했다.

## 남은 실제 검증

- 실제 bot token으로 승인된 본인에게 DM을 보내고, 링크를 열어 본인 POST 확인·철회·DM 차단 안내를 확인하는 T04b는 아직 수행하지 않았다.
- 확인 URL의 canonical origin 검증은 웹 server-function 소유 범위다. backend는 caller가 준 token URL만 DM 본문으로 전송하며, URL·원문 token을 DB DTO나 로그에 저장하지 않는다.
