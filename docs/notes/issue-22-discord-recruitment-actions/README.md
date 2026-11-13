# issue-22-discord-recruitment-actions — Discord 모집 조회·생성·참가·마감

- **상태**: 구현중
- **갱신일**: 2026-11-13
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-22-recruitment-v2` (base `main` `0210991`) · **커밋**: — · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

웹 모집 기능을 Discord 명령과 본인에게만 보이는 버튼에서도 사용한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 계약 |
| [IMPLEMENTATION-CONTRACT.md](IMPLEMENTATION-CONTRACT.md) | adapter·트랜잭션·binding·receipt 구현 계약 |
| [TEST-MATRIX.md](TEST-MATRIX.md) | 실제 PG·HTTP 대역 검증 항목 |
| [API-RESEARCH.md](API-RESEARCH.md) | 공식 Discord API 근거 |
| [TASKS.md](TASKS.md) | 작업 단위와 완료 조건 |
| [ADR-0001-surface-boundary.md](ADR-0001-surface-boundary.md) | 이 진입점의 역할과 경계 |

## 핵심 결정 (요약)

- **ADR-0001** — 웹 업무 명령을 재사용하며 Discord 전달/권한 경계를 별도로 검증한다.

## 진행 / 다음 할 일

- [GitHub #22](https://github.com/mskwon1/game-schedule-arrange/issues/22) · 선행 D01, T07, T11. 계획 변경 #20에서 추가했다. 재개 요청에 따라 구현 계약을 보강했으나 독립 계약 R2가 FAIL이었다. 선행 D01a는 PR #46으로 검증·머지됐지만 authoritative purpose/ID 전달 계약의 재계획이 남아 있다. 현재 구현을 시작하지 않는다.
- a의 로컬 구현/자동 검증과 b의 실제 제공자 검증을 구분한다. b 전에는 이슈를 닫지 않는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토와 이후 구현 검증 근거.

- 이 변경은 보류 상태와 두 차례 검토 근거를 저장하는 문서 기록이다. 실패한 계획의 승인이나 D02a 구현 완료를 뜻하지 않는다.

## 사용자 재개 요청 — v2

기존 두 FAIL 기록을 보존하고, DB purpose를 inbox command_name에 저장한 뒤 worker가 잠근 binding과 대조하는 경로를 명시했다. handler에도 immutable actionBindingId/bindingPurpose를 전달한다. NULL/unknown·변조·소비 후 중복·수신 후 purpose 변경 시험을 추가했다. 이 수정 계약의 독립 검토 후 D02a를 구현한다.

- [v2 계약 검토 R1](findings/v2-contract-verification-r1.md) PASS에 따라 D02a 구현을 시작한다. 기존 FAIL 기록은 변경하지 않는다. 수신/receipt 기반과 모집 adapter를 분리해 구현하고 전체 통합 검증은 별도 verifier가 수행한다.
