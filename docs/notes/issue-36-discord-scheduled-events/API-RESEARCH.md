# 공식 API와 기존 코드 조사 — 2026-11-05

## 확인된 외부 사실

[Guild Scheduled Event API](https://docs.discord.com/developers/resources/guild-scheduled-event)는 guild 단위 생성·단건/목록 조회·수정·삭제와 사용자 조회를 제공한다. External은 channel ID 없이 location과 종료 시각을 지정하며, 현재 privacy는 GUILD_ONLY다. 이름/설명/location 길이 제한은 각각 100/1000/100자다.

공식 상태 전이는 SCHEDULED → ACTIVE → COMPLETED 또는 SCHEDULED → CANCELED다. 종료/취소는 terminal이며 External은 예정 시작/종료 시각에 자동 전환한다. 생성 API에 idempotency key는 문서화돼 있지 않다. 메시지 nonce의 동작을 이 endpoint에 적용하지 않는다.

[Scheduled Events 사용 안내](https://support.discord.com/hc/en-us/articles/4409494125719-Scheduled-Events)에 따르면 Create Events는 자신의 이벤트 생성·수정·취소를 허용하고 Manage Events는 다른 사람이 만든 이벤트 관리에도 쓰인다. External은 서버 수준 Create Events가 필요하다. 이번 계획은 bot 자신의 이벤트만 다뤄 Administrator/타인 이벤트 관리 권한을 요구하지 않는다.

Interested는 이벤트에 관심을 표시하고 시작 안내를 받는 Discord 기능이다. 앱의 참가/동의와 같은 행위가 아니다. 공식 API에는 봇이 다른 사용자의 Interested를 대신 설정하는 endpoint가 없다. 하루 전/1시간 전 개인 DM의 대체 기능으로 취급하지 않는다. 서버/채널 권한과 앱 회원 권한은 서로 다른 경계다.

## 현재 저장소에서 확인한 사실

조사 기준 `3ea50fe` (T09 검토된 계획; 새 기능 소스는 없음):

| 위치 | 확인 내용 |
| --- | --- |
| `src/modules/notifications/service.ts:8` | enqueue 입력에 recipient member와 delivery generation 필요 |
| `src/modules/notifications/service.ts:57` | active member·consent·confirmed readiness 검사 |
| `src/modules/notifications/service.ts:112` | batch가 DM sendMessage로 전달하며 메시지/채널 ID 기록 |
| `src/modules/notifications/discord-client.ts:35` | 개인 DM 채널·메시지 API 전용, scheduled event CRUD 없음 |
| `src/worker/index.ts:51` | 기존 15초 polling과 일회 실행 진입점 |
| `src/db/schema.ts:126` | provider controls와 member 지향 notification outbox, guild event mapping 없음 |

## 설계 선택과 아직 검증하지 않은 부분

별도 sync 저장소·worker 재사용·단방향·External 기본·명시적 게시 설정·marker 조정은 이 프로젝트의 결정이며 Discord가 자동 보장하는 기능이 아니다. 단일 POST의 부작용 여부를 알 수 없는 장애는 관리자 확인까지 남을 수 있다.

실제 guild 권한·게시/취소·가시성·링크·오류 응답은 아직 실행하지 않았다. D04b에서 공식 문서와 비교하고 차이를 기록한다. API/도움말의 자동 취소 지연 안내는 표현이 다르므로 정확한 몇 시간이라는 값을 업무 규칙으로 쓰지 않는다.
