# 검증 기록 — T06 / #6

## 작업자 경계 구체화

- 독립 architect `t06_worker_boundary_advice`는 공통 handler/lease/provider 제어를 기록하기 전에는 BLOCK으로 판단했다. T06의 테스트 전용 handler, production unknown-kind 거부, T04 직접 확인 DM의 hash-only 경계, 동적 recipient snapshot, cycle 전체 deadline과 대상별 nonce를 보완한 계약은 CLEAR로 확인했다.
- 새 문서 검증 1라운드 `t06_refined_notes_verifier`: **FAIL**. paused_binding을 실제로 재평가할 주체와 상태 전이가 빠졌고 missed_after_reconnect의 상태/사유 구분이 불명확했다.
- runner의 매 polling 재평가가 미래/보류 작업을 잠그고 현재 연결 확인 후 상태·revision을 원자적으로 갱신하도록 명시했다. 늦은 재확인은 cancelled 상태의 missed_after_reconnect code로 종료한다. 확인 전 보류·제때 확인·늦은 확인·worker 자체 지연을 실제 PG 시험에서 구분한다. 새 verifier 확인 전 ADR-0002는 Proposed로 둔다.

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T06의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

아직 수행하지 않았다. 이 문서의 PASS는 계획 검토이며 앱 기능, 실제 제공자 연동, PR 병합을 의미하지 않는다. 구현 후 실행 명령·결과와 독립 verifier·코드 리뷰를 추가한다.

- 새 독립 verifier `t06_refined_notes_verifier_2`의 2라운드는 **PASS**다. runner의 재평가 소유권·원자적 상태 전이·확인 시각과 worker 지연 구분, 실제 PG 시험 계약을 확인했다. ADR-0002를 Accepted로 전이했다. 이 판정은 문서 검토이며 작업자 기능·실발송 완료가 아니다.

## 현재 계획 전환

#20의 Discord 단일 신원·완성형 웹 계약과 현재 문서 변경을 독립 검토 대상으로 추가한다. 이전 문서 PASS를 이번 변경의 검증으로 간주하지 않는다. 앱 구현은 재개하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.
