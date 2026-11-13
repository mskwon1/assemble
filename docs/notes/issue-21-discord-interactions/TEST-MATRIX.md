# D01a 실행 증거 대응표

| 계약 | 필요한 실제 관찰 |
| --- | --- |
| AC1 raw signature | 실제 Ed25519 keypair 서명, 원문 whitespace/Unicode/내용 변경 시 거절, 잘못된 hex·timestamp·body 제한, 실제 HTTP route에서 PING/401 |
| AC1 호출 위치/회원 | app/guild/channel/actor 변조·비회원·inactive·cookie만 있는 요청 거절, 정상 subject가 같은 app member로 대응 |
| AC3 DM binding | 타 수신자·다른 message·만료 binding·payload 변경 거절, 정규화된 서버 binding만 handler에 전달 |
| AC2 durable ACK | inbox commit 전 성공 ACK 없음, DB 실패/lock 지연은 제한 시간 내 rollback, 동시 동일 ID 1행, 다른 actor/payload 재사용 거절 |
| AC2 재시작/lease | 중간 crash 뒤 회수, stale lease의 결과 저장 실패와 업무 rollback, 두 worker가 중복 업무를 commit하지 않음 |
| AC2 실제 명령 원자성 | 주입 handler에서 기존 모집 업무 명령을 caller-owned client로 실행하고 receipt 실패 때 업무·알림도 rollback |
| AC2 전달 재시도 | 업무 commit 후 HTTP 실패와 재시도에서 업무 횟수/결과 불변, fixed edit-original PATCH·ephemeral ACK·mentions 차단 |
| AC2 token 수명 | 암호문만 저장, AAD/key 오류 실패, 중복 접수로 만료 연장 없음, 시작 전 만료에는 업무 없음, commit 후 만료에는 업무 결과 보존·ciphertext 제거 |
| AC2 HTTP 제한 | webhook 429/401/404/5xx를 bot global 제어와 분리, 유한 retry·만료 제한, 만료 청소는 empty registry에서도 수행 |
| AC2 runtime | 느린 interaction HTTP가 DM/Steam/event loop를 막지 않음, once/abort/종료·timeouts 검증 |
| AC1 autocomplete | type8 bounded choices/read-only, 제한된 시간 안에 응답하며 inbox/업무 변경 없음 |
| AC4 검증 경계 | 실제 PG·서명·HTTP route 자동 검증과 실제 Discord HTTPS 시험을 구분; D01b는 미실행 유지 |

각 관찰의 테스트 이름과 실행 결과를 구현 findings와 별도 verifier 보고서에 연결한다. 코드가 존재한다는 이유만으로 실제 동시성·업무 원자성을 완료 처리하지 않는다. 전체 회귀와 server-only/client bundle 경계를 함께 검증한다.
