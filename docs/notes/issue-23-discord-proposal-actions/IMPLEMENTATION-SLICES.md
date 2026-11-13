# D03a 구현 소유권

계획 verifier PASS 뒤 적용한다. 모든 작성자는 공유 작업 트리에서 다른 담당자의 변경을 되돌리지 않는다.

- 알림 전달 담당(executor): notifications/service.ts, discord-client.ts, 새 discord/action-bindings.server.ts, schema·migration0015·migration 시험, 기존 알림/transport 시험과 새 proposal notification 시험. Notification actions descriptor와 source retirement helper의 타입을 먼저 공개한다. event resolver와 interaction core는 수정하지 않는다.
- 응답 담당(executor): interactions.server.ts와 관련 core 시험, proposal-actions adapter와 production registry, route/worker 주입, events/proposals.ts의 optional generation guard/getProposalWith, events/notifications.ts의 제안 DM descriptor·표시. 위 알림 service/schema/helper 파일은 수정하지 않는다.
- 통합 시험 담당(test-engineer): 별도 새 discord-proposal-actions.integration.test.ts. 실제 notification worker가 만든 DM에서 서명 클릭을 만들어 interaction worker·공통 업무까지 연결한다. 다른 담당자의 시험·제품 코드를 수정하지 않고 발견한 결함을 소유자에게 보고한다.
- main: 정본 문서·interface 조정·단독 DB lease·git/PR/CI. 별도 verifier: 최종 소스와 실제 실행 근거의 독립 검증.

Shared DB/3100은 main이 지정한 한 담당자만 사용한다. 준비가 끝나기 전에는 lease를 잡아 두지 않고 정적 구현·검사를 진행한다. source updater는 실제 bot HTTP를 호출하지 않는 대역으로 검증한다. 실제 D03b는 별도다.
