# issue-7-recruitment — 모집 만들기·참가·마감·취소

- **상태**: 계획
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-7-recruitment` (base `main`) · **커밋**: — · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

게임 공고를 만들고 정원 안에서 참가자를 받아 시간 조율을 시작한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T07 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 공고 명령은 공고 행 잠금 아래 원자적으로 수행한다 |

## 핵심 결정 (요약)

- **ADR-0001** — 모집 open/closed와 일정 phase를 분리하고 참가·마감·취소 명령에서 DB 상태와 사건 알림을 함께 갱신한다.

## 진행 / 다음 할 일

- [GitHub #7](https://github.com/mskwon1/game-schedule-arrange/issues/7) · T07 · 선행 이슈 #5, #6.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 실제 연동이 필요한 작업은 개인 설정과 승인된 시험 계정을 확보하고 검증한다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.
