# D04a 검증 대응표

이 표는 구현 계약의 증거를 찾기 위한 목록이다. 테스트 이름·출력 없이 완료로 표시하지 않는다. 실제 제공자 검증은 [LIVE-VERIFICATION.md](LIVE-VERIFICATION.md)와 구분한다.

| 검증할 동작 | 필요한 관찰 | 담당 |
| --- | --- | --- |
| 전원 동의의 공통 확정 | 실제 업무 명령으로 확정되고 binding/create job이 같은 transaction에 저장됨 | 상태 |
| 미설정·비활성·잠정·지난 시작·소급 게시 금지 | 새 원격 게시 의도가 없음, 기존 업무 성공 유지 | 상태 |
| 확정과 게시 중지의 양쪽 경합 순서 | 잠금을 실제로 기다리게 한 뒤 새 게시 없음 또는 같은 binding 정리 | 상태 |
| 취소/재조율의 원자성·rollback | 업무 상태와 cleanup 의도가 함께 commit 또는 rollback | 상태 |
| 설정·복구 권한과 최신성 | 일반/비활성 회원·오래된 revision 거절, 입력·업무 상태 보존 | 상태·웹 |
| 설정 origin/guild 변경 | 이전 정리 미완료 시 교체 차단, 오래된 대상 정리는 가능 | 상태·worker |
| POST 수락 후 응답 유실·잘못된 성공 응답 | attempt 보존, 자동 POST 재전송 없음, 조회로만 조정 | 통신·worker |
| lease 회수와 늦은 결과 | 원격 ID receipt 보존, 오래된 lease가 현재 binding을 덮지 않음 | worker |
| 생성 중 취소·새 시간 확정 | 늦게 생성된 ID 정리, 이전 정리 전 새 POST 차단 | worker |
| marker 0/1/복수·손상 | 하나만 정확히 채택, 그 외 자동 재생성 없음 | worker |
| 명시적 재생성·수동 연결 | actor/원격 대상/동의 이력, 현재 일정·봇 소유 검증, 늦은 추가 ID 정리 | 상태·worker |
| inspect/restore/cleanup | 원격 불일치·삭제·SCHEDULED/ACTIVE/terminal 구분, 타인 이벤트 변경 없음 | worker |
| 401/global 429/local 429/403/404/5xx | 모든 HTTP 경로의 제한 처리, 이벤트 전용 제한이 DM을 막지 않음 | 통신·worker |
| 제한·설정 대기와 재시도 한도 | HTTP 없는 poll은 시도 예산 불소비, 안전한 조회/정리는 유한 재시도 | worker |
| 느린 이벤트·종료 신호 | DM 독립 실행, once와 abort 정상 종료 | worker |
| 확정 뒤 충원·개인 취소·방장 양도 | 실제 명령 후 기존 시간·원격 ID 보존 | 상태·worker |
| 웹 오류/복구와 접근 경계 | 노출 동의, 조회/저장 실패 구분, 최신 상태 재시도, 직접 RPC 거절 | 웹 |
| 모바일·키보드·실제 클라이언트 이동 | 360/390/430/PC, focus 복귀, 가로 넘침 없음, SSR와 이동/새로고침 유지 | 웹 |

구현 담당이 관련 시험과 전체 회귀를 마친 뒤 별도 verifier가 최종 소스에서 실행한다. T13의 기존 202개/85개 통과나 신규 파일 수만으로 위 동작의 증거를 대신하지 않는다.


## 최종 실행 근거

[독립 R2](findings/implementation-verification-r2.md)의 AC별 대조와 새 PostgreSQL 253/253, 변경 없는 앱에 대한 [R1](findings/implementation-verification-r1.md)의 브라우저 92/92·build/production 실행 근거를 함께 사용한다. R1의 AC03 공백은 state 시험의 `preserves a published final binding through real refill, leave, and host-transfer commands without scheduling replacement Discord work`가 실제 명령마다 전체 binding/시간과 event 전체 작업 수를 비교해 닫았다. 실제 제공자 항목은 이 표의 로컬 PASS와 구분한다.
