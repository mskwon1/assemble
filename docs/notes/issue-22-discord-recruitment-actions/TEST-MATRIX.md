# D02a 검증 매트릭스

| 계약 | 검증 |
| --- | --- |
| AC1 명령 재사용 | 네 slash 명령과 참가/취소/마감 버튼을 ingress→inbox→worker→실제 event DB까지 연결하고 웹 조회와 비교 |
| AC2 생성·참가 규칙 | 미등록 게임, 과거/잘못된 기간, 인원/30분 시간 오류, inactive/수신 미준비 거절; 수신 준비 철회 뒤 취소는 허용 |
| AC2 마지막 자리 | 웹 join과 Discord join을 같은 실제 PG에서 동시 실행해 한 자리만 성공 |
| AC3 확정 빈자리 | 두 Discord 참가자의 한 자리 경합에서 참가와 현재 proposal 동의가 원자적이며 이전 proposal 카드 거절 |
| AC4 ephemeral | 최초 ACK flags64와 original webhook payload 검증, 한국어 결과·canonical 웹 링크·allowed_mentions 빈 목록 확인 |
| SAVEPOINT | readiness EventError 뒤 event_commands placeholder/부분 업무는 없고 failure receipt만 commit; 예상하지 않은 SQL 오류는 binding·업무·receipt 전체 rollback |
| binding source | 잘못된 actor/guild/channel/message/purpose, 만료/미활성/소비된 binding 거절; 같은 binding 동시 클릭은 하나만 실행 |
| delivery crash | source binding 소비/receipt commit 뒤 crash, PATCH 성공 직후 crash 및 DB commit 직후 crash에서 업무1회, consumed binding 때문에 자신의 receipt 복구를 막지 않음, 동일 message ID 활성화 |
| stale card | 탈퇴 후 재참가에 이전 leave가 영향 없음; 방장 양도 뒤 close 거절; 현재 proposal 변경 뒤 accept 거절 |
| 페이지 전이 | type5는 새 ephemeral 응답 ID를 사용; source message ID 재사용 금지; 새 응답 활성화와 이전 source binding retire가 동일 lease transaction; 실패 receipt는 다른 원 카드 버튼 유지; 이전 버튼의 이미 접수된 inbox도 worker에서 거절 |
| webhook 결과 | 2xx라도 message ID 부재/잘못된 형식이면 재시도; bindingTransition은 서버 전용이며 다른 inbox binding 활성화 차단; 교체된 lease는 retirement/activation/완료 갱신 불가 |
| 제한된 목록 | 네 개 페이지, 안정적 cursor/tie 처리, actor별 권한·참가 상태, 웹 기존 전체 목록 동작 유지 |
| autocomplete | 실제 캐시 검색 최대20, focused option 검사, deadline 내 실패, inbox/binding/업무 DB 무변경 |
| receipt | 버전·길이·개수·허용 필드 검증, malformed receipt 전송 거절, 본문에 raw JSON/token/내부 오류가 노출되지 않음 |
| context·URL | inbox/source context가 handler까지 보존되고 설정 origin만 사용; Host/options URL 주입·credentials/protocol 오류 차단, 미설정 시 링크 생략/설정 안내 |
| purpose 전달 | 신규 component는 DB purpose를 command_name으로 저장; handler에 검증된 actionBindingId/bindingPurpose 전달; payload의 purpose 무시; NULL/unknown 및 slash 이름을 purpose로 쓴 binding은403·inbox 무변경 |
| purpose 재검사·중복 | exact duplicate는 consume 뒤에도 동일 ACK/업무1회; raw custom ID·actor·scope 변조409; 입구와 worker 사이 DB purpose 변경은 invalid_binding·업무0회; nullable legacy migration row deny |
| registry | production route와 worker 실제 registry wiring, runtime import cycle 없음, unknown 명령 deny |
| 등록 CLI | fake fetch에서 개별 owned POST/PATCH/DELETE만 수행; 기본 실행은 무변경, bulk PUT/미소유 DELETE 없음 |
| 회귀 | 전체 backend, 기존 웹 E2E, typecheck/lint/build/verify:production, migration 처음부터 적용 |

DB 시험은 승인된 `game-schedule-t13-isolated-test`의 `[::1]:55433/game_schedule_test`만 사용한다. 공유 DB/3100은 root의 단독 lease를 받은 뒤 사용한다. 실제 사용 DB 55432와 실제 Discord/Steam HTTP는 대상이 아니다.

실제 Discord의 명령 등록, 카드 표시, 3초 ACK, 버튼/자동완성 UI, ephemeral 원본 PATCH는 D02b/D01b에서 별도 확인한다. 대역 시험을 실제 제공자 성공으로 기록하지 않는다.
