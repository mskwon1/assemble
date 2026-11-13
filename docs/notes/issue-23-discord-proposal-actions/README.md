# issue-23-discord-proposal-actions — Discord 잠정 일정 동의·거절 버튼

- **상태**: 구현중
- **갱신일**: 2026-11-13
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-23-proposal-actions` (base `main422dd9f`) · **커밋**: `8070ed5` (reviewed plan) · **PR**: —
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

- [GitHub #23](https://github.com/mskwon1/game-schedule-arrange/issues/23) · 선행 D01, T04, T09, T12. 계획 변경 #20에서 추가했다. 사용자의 재개 요청으로 D03a를 진행한다.
- a의 로컬 구현/자동 검증과 b의 실제 제공자 검증을 구분한다. b 전에는 이슈를 닫지 않는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토와 이후 구현 검증 근거.

## 2026-11-13 구체화한 계획

D02a PR #49/main422dd9f의 binding·receipt 기반을 선행으로 사용한다. 현재 브랜치는 feature/issue-23-proposal-actions, 기준 main422dd9f다. [구현 계약](IMPLEMENTATION-CONTRACT.md), [시험 매트릭스](TEST-MATRIX.md), [Accepted ADR-0002](ADR-0002-outbox-owned-proposal-actions.md), [공식 API 근거](API-RESEARCH.md)는 [별도 계획 verifier R1](findings/contract-verification-r1.md)에서 PASS를 받았다. 아직 D03 앱 구현이나 실제 DM 시험을 완료한 것은 아니다.

- [구현 소유권](IMPLEMENTATION-SLICES.md) — 알림·응답·통합 시험 담당 경계와 단독 DB 검증 원칙.
- [계획 검증 R1](findings/contract-verification-r1.md) — 구현 전 계약의 독립 PASS 근거.
