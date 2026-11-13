# D03a 검증 매트릭스

| 계약 | 실제 PG/서명/HTTP 대역 검증 |
| --- | --- |
| DM 내용 | 정확한 게임·날짜/요일·KST 시작/끝·길이·기한·웹 링크와 두 opaque 버튼, 빈 mentions; token/내부 오류 미노출 |
| 준비 | resolver/reevaluate는 읽기 전용; prepare가 같은 outbox lease transaction에서 두 pending row 생성; activation 전 클릭 거절 |
| 재시도 | 같은 outbox/purpose의 ID·payload 고정, 외부 전송 실패 시 pending 유지, snapshot 불일치 덮어쓰기 거절 |
| 기한 변경 | 같은 snapshot의 pending expiry는 현재 기한으로 갱신해 expired unique row가 재시도를 막지 않음; delivered expiry는 유지 |
| 완료 원자성 | 성공 message/channel ID로 binding activation과 outbox delivered를 함께 commit; 강제 SQL 오류는 둘 다 rollback |
| lease·crash | 교체된 lease는 activation/완료 불가; HTTP 성공 뒤 DB crash 재시도는 같은 custom IDs/nonce; 잘못된2xx ID는 성공 처리하지 않음 |
| 외부 중복 | 다른 source message ID의 복제 DM 클릭은 거절; nonce의 영속 exactly-once는 주장하지 않음 |
| 권한 | wrong actor/message/channel/purpose/source, inactive member, 떠난 participation, consent generation 변화, 비활성 binding 거절/일반 상태 안내; 새 제안에 자동 대입하지 않음 |
| status 모드 | consumed/expired D03만 status; DB 저장 mode는 업그레이드되지 않음; worker 전 소비·만료는 action→status로만 낮춤; D02 strict/default empty 유지 |
| 조회 전용 | 재클릭/status에서 answerProposal 미호출, binding 재소비·retirement·새 components 없음; inbox 처리 외 event_commands/responses/rounds/outbox/domain row 무변경 |
| fresh 업무 | caller-client answerProposal와 generation guard; EventError savepoint rollback은 placeholder/부분 변경 제거, 예상 밖 SQL은 binding claim/업무/receipt 전체 rollback |
| 경합 | 웹과 DM의 마지막 동의가 final/알림을 한 번 생성; agree/reject/leave 경합은 현재 roster/proposal 아래 일관된 결과이며 옛 동의를 새 제안에 재사용하지 않음 |
| 오래된 상태 | 거절/재제안/reschedule/취소/탈퇴/수신 철회·재동의 후 이전 버튼은 mutation하지 않고 안전한 결과 안내 |
| 기존 기한 정책 | expired DM은 status, 웹의 기한 이후 명시적 reject 재조율은 유지; agree/final은 기한·시작 이후 불가 |
| source retire | 성공 fresh receipt는 같은 outbox siblings만 retire, 기대 오류는 clicked만 소비; inbox-owner D02 카드 회귀도 유지 |
| 원문 수정 | 검증된 DB source ID의 bot PATCH components=[]만 수행; 실패·timeout은 업무/응답을 되돌리지 않으며 남은 버튼도 status 경로로 안전 |
| 회귀 | migration 처음부터/재적용, 전체 backend/browser retry0, type/lint/build/production/design; 새 FK에 기존 reset fixture 반영 |

테스트 DB는 승인된 game-schedule-t13-isolated-test의 [::1]:55433/game_schedule_test만 사용하고 root의 단독 lease 뒤 실행한다. 실제 사용 DB55432, 실제 Discord DM·API는 사용하지 않는다.

D03b는 실제 승인 수신자의 DM 버튼, HTTPS ingress, flags64 응답 표시, 원문 갱신 실패와 웹 결과 비교를 별도로 확인한다. 실제 provider를 대역 통과로 완료 처리하지 않는다.
