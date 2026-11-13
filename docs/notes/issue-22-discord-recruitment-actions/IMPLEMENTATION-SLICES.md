# D02a 구현 소유권과 연결

- 수신/receipt 담당: `interactions.server.ts`, 필요한 같은 모듈의 binding/receipt helper, schema·새 migration·migration 시험, 기존 D01 interaction 시험. Route/worker production wiring과 제품 commands는 수정하지 않는다.
- 모집 adapter 담당: `commands/`, event/game caller-client 조회와 stale leave 검사, CLI·package script, route/worker production wiring, 새 모집 interaction 시험. 수신 core/schema/migration/기존 interaction 시험은 수정하지 않는다.
- main: 정본 문서·git·공유 DB 사용 순서. 별도 verifier: 최종 통합 수용기준과 실제 실행 증거.

`InteractionRegistry`는 현재 ReadonlyMap 형태를 유지하고, handler의 반환형을 검증되는 version1 `InteractionReceipt`로 좁힌다. Core 담당이 receipt/command/autocomplete 타입과 수신부 인자명을 먼저 정리해 adapter 담당에게 전달한다. 기존 callback/worker deadline·lease/transaction 동작은 보존한다. Public input의 구체 이름은 core가 단일 소유하며 제품 adapter가 우회 호출을 만들지 않는다.

Adapter는 core 타입이 준비되기 전 독립적인 event/game reader·expectedParticipationId·manifest/owned registration CLI부터 작성할 수 있다. 두 담당자는 같은 파일을 수정하지 않으며 통합 타입 오류는 인터페이스 소유자에게 전달한다. core는 commands를 import하지 않고 route/worker가 production composition root를 주입한다.

새 migration은0014부터 추가한다. DB 시험은 main이 부여한 동일 격리DB lease를 받은 순서대로 실행한다. Web 원본 목록·기존 mutation 호출은 유지한다. 전체 검증과 PR은 D02a 하나로 묶고 D02b 실연동은 미완료로 남긴다.
