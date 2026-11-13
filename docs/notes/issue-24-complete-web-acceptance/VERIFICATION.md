# 검증 기록

계획 변경 #20의 독립 문서 검토 대상이다. 아직 현재 변경본의 판정은 없으며 앱 구현·실제 제공자 검증은 수행하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 2026-11-13 캘린더 시험 신뢰성 보완

범위는 `tests/e2e/reschedule.spec.ts`의 목표 월 이동이다. 구현자가 독립된 CI 모드 서버에서 retries=0으로 대상 흐름 10/10, 캘린더·재조율 11/11을 실행했다. 타입 검사와 diff 검사도 통과했다. [상세 명령·관찰](findings/calendar-readiness.md). 독립 검증과 PR CI 결과는 아래에 추가한다. W01 전체 완료나 과거 CI 원인 재현을 의미하지 않는다.

독립 구현 검증 R1 **PASS**: [판정·실행 근거](findings/calendar-verification-r1.md). verifier가 동일한 격리 DB에서 변경 E2E 1/1(retries=0), 타입·린트·diff 검사를 다시 통과했다. 검토 중 발견한 구현 기록의 오래된 “미실행” 문장만 실행 근거에 맞춰 정정했다.

## PR #45 CI 실패 — 보완 중

[run 43338404975](https://github.com/mskwon1/game-schedule-arrange/actions/runs/43338404975)의 `0fbccab` 검증은 타입·린트·backend·build·production 통과, 브라우저 90 passed/1 failed/1 flaky였다. `availability-calendar.spec.ts:12` 공통 시간 표시가 실패했다. deep-link 시험 timeout과 SSR/client 제목 공백 불일치도 관찰됐다. PR은 병합하지 않았으며 재현·최소 수정과 후속 독립 검증이 필요하다. 상세 근거는 `findings/calendar-ci-repair.md`에 후속 기록한다.

## CI 보완의 독립 구현 검증

[구현 R1](findings/calendar-ci-verification-r1.md)은 **FAIL**이다. 초기 렌더 불일치는 해결했지만 늦게 mount한 달력에 모바일 기본 보기와 초기 focused range가 적용되지 않는 회귀가 발견됐다. 최초 360/390/430px 일별 보기·1280px 주별 보기와 초기 focused range 적용 회귀를 추가한 뒤 새 verifier의 R2를 거친다. 구현자 관련 19/19 통과는 이 누락을 대체하지 않는다.

[구현 R2](findings/calendar-ci-verification-r2.md)는 **PASS**다. verifier가 초기 360/390/430px 일별 보기와1280px 주별 보기, 공통 시간과 hydration 검사를 retries=0으로 5/5 실행했다. 타입·린트·build·production·design·diff 검사도 통과했다. 구현자의 관련 29/29 증거는 [CI 보완 기록](findings/calendar-ci-repair.md)에 있다. 확정 캘린더의 별도 hydration 경고와 전체 W01은 남아 있으며 최신 PR CI를 다시 확인한다.
