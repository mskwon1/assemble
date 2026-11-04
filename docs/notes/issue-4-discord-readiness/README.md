# issue-4-discord-readiness — Discord 수신 동의·DM 확인

- **상태**: 보류(계획 변경 완료 후 구현 재개 대기)
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-4-discord-delivery` (base `main`) · **커밋**: — · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

Discord 로그인 회원이 수신 동의와 본인 DM 확인을 마쳐 모집·참가를 준비하도록 한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T04 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 과거 연결 계약 (Superseded) |
| [ADR-0002-link-finalization.md](ADR-0002-link-finalization.md) | 과거 연결 확정 계약 (Superseded) |
| [API-RESEARCH.md](API-RESEARCH.md) | 공식 Discord HTTP와 Better Auth 배포 소스 근거 |
| [ADR-0003-consent-generation.md](ADR-0003-consent-generation.md) | 현재 단일 Discord 계약 |

## 핵심 결정 (요약)

- **ADR-0003** — 별도 연결을 제거하고 현재 Discord 회원의 동의 generation과 일회용 DM 확인을 관리한다.

## 진행 / 다음 할 일

- [계획 변경 #20](https://github.com/mskwon1/game-schedule-arrange/issues/20)에 따라 새 목표를 정의했다. 구현은 재개하지 않는다.
- 현재 T04의 a/b는 모두 새 기준으로 검증해야 한다. 과거 시험 PASS는 현재 기준의 완료 근거가 아니다.
- 기존 미커밋 link/relink 코드는 보존한다. 새 main 기반 구현에서 재사용 가능한 DM/설정 부분만 분리해 검증한다.
- [전환 지침](../issue-20-discord-first-plan/HANDOFF.md)을 먼저 읽는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [RESUME.md](RESUME.md) — 과거 일시정지 지점. 재개 순서는 #20 HANDOFF가 대체한다.

- [변경 전 PRD](history/before-discord-first-PRD.txt), [TDD](history/before-discord-first-TDD.txt), [TASKS](history/before-discord-first-TASKS.txt), [README](history/before-discord-first-README.txt) — 과거 계약의 원문 snapshot. 원문 상대 경로는 상위 작업 폴더 기준이며 현재 구현 지시가 아니다.
