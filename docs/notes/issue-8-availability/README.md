# issue-8-availability — 가능한 시간 입력·공통 구간·기한 관리

- **상태**: 계획
- **갱신일**: 2026-11-05
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-8-availability` (base `main`) · **커밋**: — · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

모집 기간 안의 가능 시간을 받고 방장이 연속 공통 구간을 확인한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T08 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [ADR-0002-response-storage-and-commands.md](ADR-0002-response-storage-and-commands.md) | 초안/제출 저장과 회차 명령의 경계 |
| [API-RESEARCH.md](API-RESEARCH.md) | FullCalendar v7 API·시간대·초안 편집 근거 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 가능 시간 초안과 제출을 회차별로 구분한다 |

## 핵심 결정 (요약)

- **ADR-0002** — 회차별 초안/제출 저장과 기존 명령 helper 재사용, 기한 변경·기간 변경의 원자성 경계를 구체화했다. 독립 문서 검토 2라운드 PASS를 받았으며 T07b 병합 뒤 구현한다.

- **ADR-0001** — 30분 구간을 서버에서 정규화하고 모든 현재 참가자의 제출 후 연속 공통 구간만 계산한다.

## 진행 / 다음 할 일

- [GitHub #8](https://github.com/mskwon1/game-schedule-arrange/issues/8) · T08 · 선행 이슈 #7.
- 최초 계획의 문서 검토는 1라운드 PASS였다. T07 구현에 맞춘 새 ADR-0002는 1라운드 FAIL의 추적 링크·회귀 검증 기준을 보완하고 새 verifier의 2라운드 PASS를 받았다. T07b가 병합되면 구현하며 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 실제 연동이 필요한 작업은 개인 설정과 승인된 시험 계정을 확보하고 검증한다.

## 부속 산출물 (선택)

- [ADR-0002-response-storage-and-commands.md](ADR-0002-response-storage-and-commands.md) — T07 구현에 맞춘 저장·명령 계약.

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.
