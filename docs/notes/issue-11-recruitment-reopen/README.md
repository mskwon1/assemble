# issue-11-recruitment-reopen — 재모집과 확정 빈자리 충원

- **상태**: 계획
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-11-recruitment-reopen` (base `main`) · **커밋**: — · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

참가 취소로 생긴 빈자리를 방장 선택에 따라 다시 채운다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T11 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 확정 전 재모집과 확정 후 충원을 다른 명령 의도로 처리한다 |

## 핵심 결정 (요약)

- **ADR-0001** — 재오픈은 방장 선택이며 최종 확정 빈자리는 현재 시간을 신규 참가자가 받아들이는 방식으로만 채운다.

## 진행 / 다음 할 일

- [GitHub #11](https://github.com/mskwon1/game-schedule-arrange/issues/11) · T11 · 선행 이슈 #10.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 실제 연동이 필요한 작업은 개인 설정과 승인된 시험 계정을 확보하고 검증한다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.
