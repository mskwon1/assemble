# 검증 기록

계획 변경 #20의 독립 문서 검토 대상이다. 아직 현재 변경본의 판정은 없으며 앱 구현·실제 제공자 검증은 수행하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 2026-11-13 캘린더 시험 신뢰성 보완

범위는 `tests/e2e/reschedule.spec.ts`의 목표 월 이동이다. 구현자가 독립된 CI 모드 서버에서 retries=0으로 대상 흐름 10/10, 캘린더·재조율 11/11을 실행했다. 타입 검사와 diff 검사도 통과했다. [상세 명령·관찰](findings/calendar-readiness.md). 독립 검증과 PR CI 결과는 아래에 추가한다. W01 전체 완료나 과거 CI 원인 재현을 의미하지 않는다.

독립 구현 검증 R1 **PASS**: [판정·실행 근거](findings/calendar-verification-r1.md). verifier가 동일한 격리 DB에서 변경 E2E 1/1(retries=0), 타입·린트·diff 검사를 다시 통과했다. 검토 중 발견한 구현 기록의 오래된 “미실행” 문장만 실행 근거에 맞춰 정정했다.
