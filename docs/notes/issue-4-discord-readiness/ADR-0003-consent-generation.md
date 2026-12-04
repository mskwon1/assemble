# ADR-0003: 단일 Discord 회원의 수신 동의와 확인 세대를 관리한다

- **상태**: Superseded by ADR-0004
- **날짜**: 2026-11-04
- **작업**: issue-4-discord-readiness · 브랜치 `docs/discord-first-plan`
- **관련**: [계획 변경 #20](https://github.com/mskwon1/game-schedule-arrange/issues/20)

## 맥락 (Context)

별도 Discord 연결과 link intent는 Discord 단일 로그인에서 필요 없어졌다. 동의 철회·재동의·오래된 확인 링크와 알림은 계속 구분해야 한다.

## 결정 (Decision)

현재 회원의 Discord 신원은 T03 OAuth account와 member ID가 소유한다. T04는 계정 연결 대신 delivery preference의 generation, consentAt, confirmedAt과 테스트 challenge를 소유한다. 동의 상태가 실제로 바뀔 때 generation을 증가시키고 확인/미소비 challenge를 무효화한다. 같은 동의 값 반복은 멱등이며 ready를 불필요하게 지우지 않는다. generation은 계정 변경 기능이 아니다. 계정 전환은 새 로그인/별도 회원으로 처리하고 자동 병합하지 않는다.

## 고려한 대안 (Alternatives)

1. **기존 link/relink intent 유지** — 없는 두 번째 신원을 위한 복잡성이 남는다.
2. **generation 제거** — 철회 전 요청·확인 링크와 재동의 후 상태를 구분하기 어렵다.

## 근거 · 증거 (Rationale & Evidence)

- [상위 결정](../issue-20-discord-first-plan/ADR-0001-discord-and-complete-web.md).
- 원래 동의·일회용 수신 확인·과거 작업 무효화 요구는 유지한다.

## 결과 (Consequences)

- **좋은 점**: 재연결을 제거하면서 오래된 확인/알림을 막는다.
- **트레이드오프 / 위험**: T04 WIP 중 계정 연결 부분을 제거하고 T06 snapshot 의미를 바꿔야 한다.
- **되돌리는 법 (rollback)**: 테스트 DM/생성·참가를 잠시 닫고 preference/challenge를 보존한다. 기존 generation을 일괄 ready로 바꾸지 않는다.
