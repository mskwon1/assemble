# 검증 기록

계획 변경 #20의 독립 문서 검토 대상이다. 아직 현재 변경본의 판정은 없으며 앱 구현·실제 제공자 검증은 수행하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.


## 2026-11-13 재개와 소스 계약

- main `612b12f`에서 별도 작업 공간을 생성했다. 원래 로컬 미커밋 변경은 보존한다. 공식 API와 현재 route/transaction/worker 경계를 대조해 IMPLEMENTATION-CONTRACT와 API-RESEARCH를 작성했다.
- [독립 계획 검증 R1](findings/plan-verification-r1.md)은 webhook 제한을 bot global 제한과 분리하도록 수정한 최종 계약을 PASS로 판정했다. 타입 검사도 통과했다. 이는 앱 구현 PASS가 아니다.
- 메인의 변경 전 서버 회귀: 승인된 동일 격리 컨테이너 `[::1]:55433/game_schedule_test`에서 33파일 253/253 통과. 실제 개발 DB와 Discord에는 연결하지 않았다.
- 구현 담당이 D01a 소스/시험을 작성하고 별도 verifier가 최종 근거를 검증한다. D01b는 실제 HTTPS와 시험 계정이 준비되기 전 완료로 세지 않는다.

## 2026-11-13 구현자 최종 검증

추가 0013을 승인된 `[::1]:55433/game_schedule_test`에 적용했다. 최종 D01 관련 5파일 37/37, 전체 37파일 288/288(39.35초), 타입·린트·build·production·diff 검사가 통과했다. 소스를 동결한 뒤 별도 구현 verifier R1을 요청한다. 실제 Discord HTTPS·명령 등록은 시험하지 않았으며 D01b 완료 근거가 아니다. 세부 항목은 findings/implementation.md와 findings/matrix-tests.md를 따른다.

## 독립 구현 검증 R1 — FAIL

[판정 기록](findings/implementation-verification-r1.md). 대상 37/37과 전체 288/288을 독립 재실행했지만, body 이후 연결 예산 재설정·누적 SQL 대기·autocomplete 회원 조회가 전체 ACK 기한을 넘길 수 있다. PG17 transaction timeout은 세션을 종료하므로 연결 오류/폐기 처리를 함께 수정해야 한다. 별도 debugger가 실제 지연·경과시간·rollback 증거를 추가하고 수정 후 새 verifier R2를 거친다.

## ACK 기한 보완 후 검증 대기

[보완 근거](findings/ack-deadline-repair.md). 구현자 대상 3파일 37개와 전체 test 명령·타입·린트·build·production·diff 검사가 exit 0이었다. 전체 실행의 요약 출력이 없어 최종 총 개수는 독립 R2에서 JSON 결과로 다시 확인한다. 이전 288개 결과와 추가된 deadline 시험을 같은 실행의 숫자로 합산해 보고하지 않는다. R2 전에는 D01a 완료로 세지 않는다.

## 독립 구현 검증 R2 — PASS

[최종 판정](findings/implementation-verification-r2.md). 새 verifier가 대상 5파일 40개, 전체 38파일 293개를 직접 통과했다. 최종 대상 출력에는 uncaught/Unhandled/Connection terminated/Fatal/FAIL이 없었다. Migration·타입·린트·build·production·diff 검사도 통과했다. D01a의 로컬 기준만 완료하고 D01b는 미완료로 유지한다.

- 검증된 구현 커밋 `a79aa44`를 [PR #46](https://github.com/mskwon1/game-schedule-arrange/pull/46)으로 제출했다. 최신 head CI 통과 후 병합한다.
