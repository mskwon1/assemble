# T09 구현 계약 독립 검토 1라운드

2026-11-05 `t09_contract_verifier_r1`, 문서와 현재 main136b857 코드 직접 대조. **FAIL**.

## 필요한 수정

1. proposal 행·포인터 외에 events.phase의 propose→proposed, reject→availability/new round, finalizer→final 변경과 leave의 최종 phase 반환/receipt를 명시한다. 기존 getAvailability는 availability phase만 읽으므로 새 회차 행만 생성하면 복구가 끝나지 않는다.
2. 완료된 제출의 입력 기한 경과 후 제안, 탈퇴 뒤 현재 후보 재계산, 전이 이후 exact receipt 재시도를 직접 시험으로 연결한다.
3. outbox의 여섯 복구 가능 상태, expired-only 복원, semantic uniqueness, transaction 중 외부 HTTP 부재를 실제 PG 수용시험으로 연결한다. 기존 T08 시험의 전 상태 패턴을 참고한다.

## 확인한 범위

README/TASKS/INDEX 메타와 기존 ADR 불변성은 일치한다. 웹 계약은 stale/오류/KST/UTC·미국 시험/SSR·탐색/접근성을 포함한다. 문서 diff check 통과. 이 판정은 앱 실행 결과가 아니다.

## main의 보완

ADR0002와 TDD §6–§7에 phase·포인터·typed 결과 표를 추가했다. TDD §9와 TASKS에 각 누락의 직접 PG 시나리오를 연결했다. 새 verifier의 2라운드 전까지 ADR0002는 Proposed로 유지한다.
