# issue-4-discord-readiness — Discord 수신 동의·DM 확인

- **상태**: 구현중
- **갱신일**: 2026-11-05
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-4-discord-delivery` (base `main`) · **커밋**: [d8f6e82](https://github.com/mskwon1/game-schedule-arrange/commit/d8f6e823b9f5331f57f5088f86fb66215e09cfc5) · **PR**: [#28](https://github.com/mskwon1/game-schedule-arrange/pull/28)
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

- 사용자 재개 요청에 따라 PR #27이 병합된 main `6974298`에서 현재 Discord 단일 신원 기준 T04a를 구현한다.
- T04a는 429 저장 경계를 포함한 새 독립 verifier의 2라운드 PASS와 코드 리뷰 재확인 APPROVE를 받았다. 실제 본인 DM과 철회/재동의 후 새 DM 확인도 2026-11-05 사용자 응답과 개발 DB 집계로 확인했다. T04b의 실제 DM 차단 안내는 추가 확인하며 전체 이슈를 열어 둔다.
- 기존 미커밋 link/relink 코드는 보존한다. 새 main 기반 구현에서 재사용 가능한 DM/설정 부분만 분리해 검증한다.
- [전환 지침](../issue-20-discord-first-plan/HANDOFF.md)을 먼저 읽는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.
- 현재 구현 근거: [서버·경합](findings/discord-delivery-backend.md), [설정·확인 화면](findings/discord-delivery-frontend.md). 실제 DM 검증은 T04b에 별도로 기록한다.

- [RESUME.md](RESUME.md) — 과거 일시정지 지점. 재개 순서는 #20 HANDOFF가 대체한다.

- [변경 전 PRD](history/before-discord-first-PRD.txt), [TDD](history/before-discord-first-TDD.txt), [TASKS](history/before-discord-first-TASKS.txt), [README](history/before-discord-first-README.txt) — 과거 계약의 원문 snapshot. 원문 상대 경로는 상위 작업 폴더 기준이며 현재 구현 지시가 아니다.
