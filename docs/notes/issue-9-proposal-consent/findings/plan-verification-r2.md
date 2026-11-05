# T09 구현 계약 독립 검토 2라운드

2026-11-05 새 verifier `t09_contract_verifier_r2`, 현재 문서와 실제 main136b857 코드 직접 대조. **PASS**.

## 근거

- ADR0002 결정 1–11과 TDD §6–§7은 제안, 1인 확정, 동의/탈퇴/기한 연장 확정, 거절/재조율, 전체 취소의 events.phase·포인터·proposal 상태와 최종 typed receipt 결과를 명시한다.
- TDD §9와 TASKS는 R1 누락을 직접 PG 시험으로 연결한다. 완료된 제출의 기한 경과, 탈퇴 뒤 후보, 새 회차 current 조회, leave의 final 결과/receipt, 전이 뒤 정확한 재시도, 여섯 outbox 복구 상태·expired-only·semantic uniqueness/rollback·transaction 중 HTTP 0회를 포함한다.
- 실제 getAvailability는 availability의 열린 현재 회차만 반환한다. 계획의 reject 전이는 phase와 currentRoundId를 모두 갱신한다. 기존 leave의 초기 phase 반환은 final 이후 결과를 반환하는 시험으로 보완한다.
- 기존 command receipt, caller transaction과 T08의 전 상태 outbox 시험은 새 검증의 실제 재사용 근거다.
- PRD/requirements/ADR/WEB-CONTRACT는 시작까지 기한 제한, 만료 후 자동 상태 변경 없음, 늦은 agree/final 차단, 명시적 reject/재조율·취소 복구를 일관되게 설명한다.
- `git diff --check` 통과.

## 한계와 다음 단계

문서 준비의 PASS이며 앱 구현/실행 근거는 없다. T09는 계획 상태를 유지한다. T08 웹 병합 후 실제 PG·브라우저·독립 구현 검증과 소스 리뷰를 거쳐야 완료할 수 있다.
