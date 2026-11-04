# issue-4-discord-readiness — Discord 연결·DM 수신 준비

- **상태**: 계획
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-4-discord-readiness` (base `main`) · **커밋**: — · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

모집·참가에 앞서 본인의 Discord 계정과 실제 수신 가능 여부를 확인한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T04 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | Discord 연결과 DM 수신 확인을 구분한다 |

## 핵심 결정 (요약)

- **ADR-0001** — Kakao 로그인 회원의 명시적 연결만 허용하고 수신 동의와 일회용 테스트 링크 확인을 모두 통과해야 모집·참가할 수 있게 한다.

## 진행 / 다음 할 일

- [GitHub #4](https://github.com/mskwon1/game-schedule-arrange/issues/4) · T04 · 선행 이슈 #3.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- T04a는 로컬 구현/검증 PR, T04b는 개인 설정 준비 후 실제 제공자 검증이다. a 병합 후에도 b가 남으면 전체 이슈는 미완료다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.
