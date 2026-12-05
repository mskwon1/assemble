# 독립 검토

## 계획 1차 — FAIL
별도 verifier search_plan_verify가 PRD/TDD/TASKS·템플릿·링크를 검토했다. 공급자 전체 429 cooldown은 보완됐으나 control 대기와 실제 due 없음의 loop 반환 계약이 모호해 약7분 warm-up 의도와 달리60초마다 조회할 위험을 지적했다.

## 보완
TDD §5/9에 nextEligibleAt 또는 waitMilliseconds 반환, 정상5초·진짜 idle60초·429 대기의 구별과 fake clock 시험을 명시했다. 새 verifier의 2차 검토 전이며 앱 구현은 시작하지 않았다.

## 계획 2차 — PASS
새 verifier search_plan_verify2가 보완된 계획을 직접 읽고 구현 착수 기준 충족으로 판정했다. 사용자 선택·제한 전 정렬·공급자 공통 cooldown·normal/control/idle 대기 구분·AC/TASKS 연결·상대 링크와 diff check를 확인했다. 구현과 실행 검증은 아직 시작 전이다.

## 독립 구현 검토 — PASS
별도 verifier search_impl_verify가 최종 소스·계획·작성자 전체 회귀 근거를 검토했다. 타입·린트·디자인·diff 검사를 재실행하고 격리 DB 서버6파일31개 및 Chromium 검색11개를 독립 실행해 통과했다. 최신360px 화면의 한글·영문 표시와 인기도·가로 넘침을 확인했다. 검색은 로컬 캐시만 읽으며 서비스 모집 빈도를 쓰지 않음을 확인했다. 실제 개발 DB 반영·초기 수집·CI/main은 부모 후속 작업이다.

## 초기 수집 경계 보완 검토 — PASS
실제 첫 warm-up에서 수집 시작 시각이 seed 저장 시각보다 앞서0개 idle로 종료되는 경계를 발견했다. 신규 seed 행만 next_check_at=epoch로 즉시 due 처리하고 conflict 갱신은 기존대로 한글명·별칭만 변경한다. clock-before-seed 회귀를 추가했다. 작성자 전체 서버445/445 PASS 후 별도 verifier가4파일24개를 재실행해 PASS했다. UI와 외부 API 경로는 변경하지 않았다.

## 병합·실제 실행 근거
PR #68이 main f73390b에 병합됐다. CI 서버445/브라우저142, 실제 Steam64/64 수집 및 개발DB 기존 데이터 보존 확인으로 남은 실행 조건을 충족했다. 상세 측정·CI·로컬 반영은 findings.md를 참조한다.

## 2026-12-05 한국 상점명과 연속 검색

- 한국·영어 GetItems 실제 응답에서 팰월드와 검은 신화의 한국 상점명을 확인했다. Viscera Cleanup Detail과 Stardew Valley는 한국 상점도 원제를 반환했다. Viscera의 전체 언어 리뷰 수 18,128은 한국어 리뷰 2,140과 별도 필드로 제공됐다.
- 검색과 모집 만들기 양쪽에서 23개 fixture를 10·10·3건으로 읽고, 마지막 후보까지 선택했다. 다음 페이지 오류에서 재시도하고 키보드로 경계를 넘겼다. 검색어 접두 일치와 상점 리뷰 수가 많은 중간 일치를 대조했다.
- 한국 상점명은 확인된 앱 ID에서만 반영한다. 다른 앱으로 연결된 행과 비어 있는 제목, 명시적인 접근 불가, 응답에서 확인할 수 없는 앱은 구분한다. 동접 수집 테이블은 사용하지 않는다.
