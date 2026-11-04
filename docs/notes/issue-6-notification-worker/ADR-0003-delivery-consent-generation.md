# ADR-0003: 수신자 snapshot을 동의 세대로 해석한다

- **상태**: Accepted
- **날짜**: 2026-11-04
- **작업**: issue-6-notification-worker · 브랜치 `docs/discord-first-plan`
- **관련**: [계획 변경 #20](https://github.com/mskwon1/game-schedule-arrange/issues/20)

## 맥락 (Context)

Discord 단일 신원으로 전환하면서 ADR-0002의 재연결 revision이 더 이상 사용자 기능이 아니다. 수신 동의 철회/재확인에 따른 유효성은 계속 필요하다.

## 결정 (Decision)

ADR-0002의 outbox·lease·cycle·provider control·현재 방장 resolver·hash-only 확인 DM 원칙은 유지한다. binding revision은 T04 delivery generation으로 바꾸고 현재 member의 Discord subject는 T03 신원에서 얻는다. 같은 회원의 새 generation이 예정 시각까지 ready가 됐으면 유효 작업을 재활성화하고 늦은 재확인은 missed_after_reconfirmation으로 취소한다. 다른 회원으로 바뀐 current-host resolver는 새 회원의 준비 상태와 사건 조건을 검사한다.

## 고려한 대안 (Alternatives)

1. **고정 generation 1** — 동의 철회 후 과거 작업이 잘못 살아날 수 있다.
2. **과거 예정 알림을 재동의 후 모두 발송** — 지난 리마인더를 뒤늦게 보내지 않는 요구를 어긴다.

## 근거 · 증거 (Rationale & Evidence)

- [T04 ADR-0003](../issue-4-discord-readiness/ADR-0003-consent-generation.md).
- [기존 ADR-0002](ADR-0002-delivery-boundaries.md)의 전달/중복/재연결 원칙에서 신원 의미만 변경한다.

## 결과 (Consequences)

- **좋은 점**: 단일 신원에서도 동의 변경과 방장 변경을 분리한다.
- **트레이드오프 / 위험**: 예정 시각 이후 재동의한 과거 알림은 보내지 않으며 웹에서 현재 상태를 확인한다.
- **되돌리는 법 (rollback)**: worker를 멈추고 outbox를 보존한다. 호환 runner 재개 시 현재 세대·사건·기한을 다시 확인한다.
