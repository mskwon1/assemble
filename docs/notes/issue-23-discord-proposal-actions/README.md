# issue-23-discord-proposal-actions — Discord 잠정 일정 동의·거절 버튼

- **상태**: 운영
- **갱신일**: 2026-12-05
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/assemble) (이 저장소 루트)
- **브랜치**: `feature/issue-23-proposal-actions` (base `main422dd9f`) · **커밋**: `fd66347` (구현), `8070ed5` (계획) · **PR**: [#50](https://github.com/mskwon1/assemble/pull/50)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

본인에게 온 DM에서 현재 제안에 동의하거나 거절하고 웹과 같은 결과를 얻는다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 계약 |
| [TASKS.md](TASKS.md) | 작업 단위와 완료 조건 |
| [ADR-0001-surface-boundary.md](ADR-0001-surface-boundary.md) | 이 진입점의 역할과 경계 |

## 핵심 결정 (요약)

- **ADR-0001** — 웹 업무 명령을 재사용하며 Discord 전달/권한 경계를 별도로 검증한다.

## 진행 / 다음 할 일

- 12월 5일 [PR #181](https://github.com/mskwon1/assemble/pull/181)을 운영 배포했다. 두 시험 계정으로 만료·이전 카드, 현재 제안의 거절과 새 회차를 확인하고 시험 모집을 취소했다. [최종 운영 검증](VERIFICATION.md#변경된-기한과-이전-카드의-운영-재시험)

- [GitHub #23](https://github.com/mskwon1/assemble/issues/23) · 선행 D01, T04, T09, T12. 계획 변경 #20에서 추가했다. 사용자의 재개 요청으로 D03a를 진행한다.
- a의 로컬 구현/자동 검증과 b의 실제 제공자 검증을 구분한다. b 전에는 이슈를 닫지 않는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토와 이후 구현 검증 근거.

## 2026-11-13 구체화한 계획

D02a PR #49/main422dd9f의 binding·receipt 기반을 선행으로 사용한다. 현재 브랜치는 feature/issue-23-proposal-actions, 기준 main422dd9f다. [구현 계약](IMPLEMENTATION-CONTRACT.md), [시험 매트릭스](TEST-MATRIX.md), [Accepted ADR-0002](ADR-0002-outbox-owned-proposal-actions.md), [공식 API 근거](API-RESEARCH.md)는 [별도 계획 verifier R1](findings/contract-verification-r1.md)에서 PASS를 받았다. 계획 검토 당시에는 앱 구현 전이었다. 현재 구현 근거와 남은 실제 DM 시험은 아래 검증 완료 절을 따른다.

- [구현 소유권](IMPLEMENTATION-SLICES.md) — 알림·응답·통합 시험 담당 경계와 단독 DB 검증 원칙.
- [계획 검증 R1](findings/contract-verification-r1.md) — 구현 전 계약의 독립 PASS 근거.

## D03a 검증 완료와 남은 조건

구현 `fd66347`은 [독립 구현 R1](findings/implementation-verification-r1.md) PASS다. 작성자와 별도 verifier 모두 server351/351·browser118/118(retries=0), migration·typecheck·lint·build·production·design 검사를 통과했다. 실제 D03b는 아직 미완료이므로 전체 작업 상태는 구현중으로 둔다. 실제 시험 절차는 [연동 안내](../../integrations.md#d03-제안-dm-버튼-시험)에 정리했다.

- [CI 시험 보완 검토](findings/ci-delta-verification-r2.md) — 첫 CI의 dev-server timeout을 분리한 시험 변경의 독립 PASS.
- [HTTPS 준비 안내](../../development-https.md) — 실제 Discord 시험에 필요한 로컬·Portal 설정. 아직 실행하지 않았다.

현재 실제 검증·보완 브랜치는 `feature/issue-23-live-verification`이며 base는 main `03ac49a`다. 전체 실제 제공자 검증은 진행 중이다.

2026-11-14 실제 두 참가자의 DM 동의로 60분 일정이 최종 확정됐고, 두 확정 안내의 delivered 상태를 확인했다. 하루 전·1시간 전 알림은 예약 상태다. 거절·재조율 및 이전/만료/다른 수신자 버튼의 실제 검증은 남아 있다. 세부 근거는 [VERIFICATION.md](VERIFICATION.md)에 기록했다. 이 시험에서 발견한 시간 길이 검증 보완은 [T08 후속 작업](../issue-8-availability/README.md)으로 분리했다.
