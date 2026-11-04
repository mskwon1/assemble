# issue-10-calendar-reminders — 확정 캘린더·예약 리마인더

- **상태**: 계획
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-10-calendar-reminders` (base `main`) · **커밋**: — · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

확정 약속을 찾아보고 시작 전 개인 DM을 받는다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T10 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 확정 캘린더는 현재 일정 상태를 읽고 알림은 미래만 예약한다 |

## 핵심 결정 (요약)

- **ADR-0001** — 캘린더 복사본 없이 final event를 조회하고 확정과 동시에 미래의 하루 전/1시간 전 알림만 저장한다.

## 진행 / 다음 할 일

- [GitHub #10](https://github.com/mskwon1/game-schedule-arrange/issues/10) · T10 · 선행 이슈 #9.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- T10a는 로컬 구현/검증 PR, T10b는 개인 설정 준비 후 실제 제공자 검증이다. a 병합 후에도 b가 남으면 전체 이슈는 미완료다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.
