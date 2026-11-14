# issue-22-discord-recruitment-actions — Discord 모집 조회·생성·참가·마감

- **상태**: 구현중
- **갱신일**: 2026-11-14
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-22-recruitment-v2` (base `main` `b9c38e0`) · **커밋**: `6094a99` · **PR**: [#49](https://github.com/mskwon1/game-schedule-arrange/pull/49)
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

- [GitHub #22](https://github.com/mskwon1/game-schedule-arrange/issues/22) · 선행 D01, T07, T11. D01a는 PR #46으로 병합됐고, 사용자 재개 요청 뒤 v2 계약 검토 PASS를 받아 모집 명령·버튼·등록 CLI를 구현했다. 최신 W01 main 위에서 전체 회귀와 독립 구현 검토를 진행한다.
- a의 로컬 구현/자동 검증과 b의 실제 제공자 검증을 구분한다. b 전에는 이슈를 닫지 않는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토와 이후 구현 검증 근거.

- 이전 PR #47은 보류 상태와 두 차례 실패 근거만 보존한 문서 변경이었다. 그 기록은 유지하고, 현재 구현은 아래 v2 검토 근거를 따른다.

## 사용자 재개 요청 — v2

기존 두 FAIL 기록을 보존하고, DB purpose를 inbox command_name에 저장한 뒤 worker가 잠근 binding과 대조하는 경로를 명시했다. handler에도 immutable actionBindingId/bindingPurpose를 전달한다. NULL/unknown·변조·소비 후 중복·수신 후 purpose 변경 시험을 추가했다. 이 수정 계약의 독립 검토 후 D02a를 구현한다.

- [v2 계약 검토 R1](findings/v2-contract-verification-r1.md) PASS에 따라 D02a 구현을 시작한다. 기존 FAIL 기록은 변경하지 않는다. 수신/receipt 기반과 모집 adapter를 분리해 구현하고 전체 통합 검증은 별도 verifier가 수행한다.

작성자 전체 통합 검증은 서버322/322·브라우저118/118(retry0) 및 정적·프로덕션 검사를 통과했다. 독립 구현 검토와 PR/CI가 남아 있으며 실제 제공자 D02b는 별도다.

독립 v2 구현 R1도 서버322/322·브라우저118/118과 전체 정적 검사를 새로 실행해 PASS했다. [검토 보고서](findings/v2-implementation-verification-r1.md). PR/CI 병합 확인 뒤 D02a를 완료로 기록한다.

## D02a 병합 완료

PR #49은 CI43363944399의 서버322/322·브라우저118/118(no flaky)을 통과해 main422dd9f0f9306d97a1803a47910173db9e34b1d2에 병합됐다. D02a 로컬 구현을 완료했고, 실제 명령 등록·HTTPS·Discord UI 비교 D02b가 남아 있어 이슈 #22는 열린 상태다.

## 2026-11-14 실제 시험과 기간 안내 보완

실제 목록·게임 자동완성·모집 생성·마감 버튼과 시간 입력 요청 DM을 확인했다. [D03 실제 시험 기록](../issue-23-discord-proposal-actions/VERIFICATION.md)에 근거가 있다. 기간 입력 실패가 일반 오류로 표시되는 문제는 TDD/TASKS의 2026-11-14 계획과 독립 verifier PASS에 따라 보완 중이다. 주 모집은 기준일, 월 모집은 연도·월만 필요하며 조건부 입력을 구체적으로 안내한다. 다른 참가자의 참가·취소와 다자 제안 버튼 검증은 아직 남아 있다.

현재 실제 검증·보완 브랜치는 `feature/issue-23-live-verification`이며 base는 main `03ac49a`다. 전체 실제 제공자 검증은 진행 중이다.

## 2026-11-14 수신 준비 오류 안내

실제 참가 시험에서 DM 수신 확인 전 실패의 원인이 일반 오류에 가려진 것을 확인해, 수신 동의·테스트 DM·받은 링크 확인과 /settings 링크를 안내하도록 보완했다. 실패한 버튼은 다시 사용할 수 없으며 /약속 목록에서 새 버튼을 받아 재시도하도록 안내한다. 기존 1회 소비·15분 만료·권한 조건은 유지한다. 현재 보완 브랜치는 `feature/issue-22-readiness-guidance` (base main `70a5274`)다. 자세한 독립 검토와 실행 증거는 VERIFICATION.md를 따른다.
