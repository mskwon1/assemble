# 독립 검토

## 계획 1차 — FAIL
별도 verifier search_plan_verify가 PRD/TDD/TASKS·템플릿·링크를 검토했다. 공급자 전체 429 cooldown은 보완됐으나 control 대기와 실제 due 없음의 loop 반환 계약이 모호해 약7분 warm-up 의도와 달리60초마다 조회할 위험을 지적했다.

## 보완
TDD §5/9에 nextEligibleAt 또는 waitMilliseconds 반환, 정상5초·진짜 idle60초·429 대기의 구별과 fake clock 시험을 명시했다. 새 verifier의 2차 검토 전이며 앱 구현은 시작하지 않았다.

## 계획 2차 — PASS
새 verifier search_plan_verify2가 보완된 계획을 직접 읽고 구현 착수 기준 충족으로 판정했다. 사용자 선택·제한 전 정렬·공급자 공통 cooldown·normal/control/idle 대기 구분·AC/TASKS 연결·상대 링크와 diff check를 확인했다. 구현과 실행 검증은 아직 시작 전이다.
