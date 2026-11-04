# issue-3-invited-kakao-members — 관리자 초대·Discord 단일 로그인

- **상태**: 보류(계획 변경 완료 후 구현 재개 대기)
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-3-discord-members` (base `main`) · **커밋**: — · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

관리자가 초대한 사람만 Discord로 가입하고 동일한 프로필로 식별되도록 한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T03 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 과거 계약 (Superseded) |
| [ADR-0002-discord-only-identity.md](ADR-0002-discord-only-identity.md) | 현재 단일 Discord 계약 |

## 핵심 결정 (요약)

- **ADR-0002** — Discord 단일 identify 신원과 초대 회원 경계를 사용하며 과거 Kakao 구현은 별도 이력으로 남긴다.

## 진행 / 다음 할 일

- [계획 변경 #20](https://github.com/mskwon1/game-schedule-arrange/issues/20)에 따라 새 목표를 정의했다. 구현은 재개하지 않는다.
- 현재 T03의 a/b는 모두 새 기준으로 검증해야 한다. 과거 시험 PASS는 현재 기준의 완료 근거가 아니다.
- Kakao T03a는 PR #19로 병합됐다. Kakao b 실제 검증은 방향 변경으로 폐기했으며 완료로 세지 않는다.
- [전환 지침](../issue-20-discord-first-plan/HANDOFF.md)을 먼저 읽는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.
- [AUTH-RESEARCH.md](AUTH-RESEARCH.md) — 과거 Kakao·별도 연결 구현의 근거. 현재 전환은 [새 공식 근거](../issue-20-discord-first-plan/API-RESEARCH.md)를 따른다.
- 구현 근거: [초기 구현](findings/executor.md), [서버 보완](findings/backend.md), [화면 보완](findings/frontend.md), [OAuth 회귀 시험](findings/oauth-tests.md). 초기 구현의 누락과 독립 판정은 VERIFICATION에 함께 보존한다.

- [변경 전 PRD](history/before-discord-first-PRD.txt), [TDD](history/before-discord-first-TDD.txt), [TASKS](history/before-discord-first-TASKS.txt), [README](history/before-discord-first-README.txt) — 과거 계약의 원문 snapshot. 원문 상대 경로는 상위 작업 폴더 기준이며 현재 구현 지시가 아니다.
