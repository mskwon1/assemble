# T08 구현 계약 독립 검토 R1

- **검토일**: 2026-11-05
- **범위**: 신규 ADR-0002와 TDD/TASKS/API 연구 보완. 앱 구현·패키지 설치·실행 검증은 범위 밖이다.
- **판정**: **FAIL** — 핵심 모델은 현재 T07과 일관되지만, 새 결정의 추적성과 독립 검증 기준이 아직 닫히지 않았다.

## 확인한 점

- ADR-0002의 response/범위 모델은 draft와 submitted, 빈 submitted와 미응답을 구분한다. TDD §6의 현재 참여자 분모, 제출본만의 교집합, 탈퇴 제외·30분/기간 경계와 일관된다.
- `event` 선잠금 뒤 actor/current participation/current round/phase를 검사하고 exact receipt를 재사용한다는 계약은 T07의 `event_commands`, `replayOrClaim`, caller transaction/rollback과 맞는다. 제안·동의·후보 영속화를 T09로 남긴 경계도 적절하다.
- T06 outbox의 deadline/expiry와 T07의 availability request에 맞춰 기한 변경의 미발송 갱신·expiry 취소만의 재활성화·다른 취소 사유/발송 cycle 보존을 명시했다.
- FullCalendar와 Temporal은 설치 후보일 뿐이라는 구분, Start SSR/client navigation과 직접 입력 대안의 후속 실행 검증 조건은 적절하다. 이 문서만으로 패키지 사용 성공이나 UI 동작을 주장하지 않는다.

## 차단 항목

1. **새 ADR의 요구사항 추적이 닫히지 않았다.** `README.md`의 문서 표와 `PRD.md`의 결정 로그가 ADR-0002를 가리키지 않는다. TDD/TASKS만 새 ADR을 입력으로 삼아, PRD → TDD/TASKS → 결정의 양방향 추적과 README의 현재 문서 지도 기준을 충족하지 못한다. 두 곳에 링크를 추가하고 README에는 이번 재검토가 기존 PASS를 대체하지 않는 상태를 명확히 기록해야 한다.
2. **새 결정에 대한 검증 계획이 부족하다.** TDD §9의 일반 경계 목록만으로는 ADR-0002의 핵심 안전 성질을 독립 판정할 수 없다. 다음을 명시적으로 추가해야 한다: (a) 빈 submitted와 응답 행 없는 미응답의 분모/후보 차이, (b) exact command replay와 kind/payload 충돌 및 외부 transaction rollback, (c) deadline 연장에서 expiry로 취소된 미발송 요청만 재활성화하고 delivered·다른 취소 사유·cycle을 보존하는 실제 PG/outbox 검증, (d) 기간 변경 시 draft만 잘라 승계하고 submitted/이전 round 요청을 초기화하는 실제 PG 검증. 이 항목들은 AC1–AC4를 약화하지 않고 새 ADR의 구현 가능성을 검증한다.

## 다음 검토 조건

- 위 두 항목을 T08 문서에 반영한 뒤, 새 verifier가 PRD/TDD/TASKS/ADR/README/INDEX의 일치와 불변 ADR 상태를 다시 검토한다.
- 구현은 T07b가 main에 병합되고 새 문서 검토가 PASS가 된 뒤 시작한다. 현재 FullCalendar 버전·peer, 실제 Discord/Steam provider 동작은 설치·별도 제공자 검증 전 미확인으로 유지한다.
