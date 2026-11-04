# issue-13-host-transfer — 방장 양도·수락·이전 방장 불참

- **상태**: 계획
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-13-host-transfer` (base `main`) · **커밋**: — · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

방장이 불참해도 다른 참가자가 약속을 이어갈 수 있다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T13 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 방장 양도는 현재 참가자의 명시적 수락으로 끝낸다 |

## 핵심 결정 (요약)

- **ADR-0001** — 요청이 있는 동안 기존 방장을 유지하고 대상자가 수락한 트랜잭션에서 유일한 방장을 교체한다.

## 진행 / 다음 할 일

- [GitHub #13](https://github.com/mskwon1/game-schedule-arrange/issues/13) · T13 · 선행 이슈 #10.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 실제 연동이 필요한 작업은 개인 설정과 승인된 시험 계정을 확보하고 검증한다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.
