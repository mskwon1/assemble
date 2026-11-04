# issue-5-steam-search — Steam 게임 검색·선택

- **상태**: 계획
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-5-steam-search` (base `main`) · **커밋**: — · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

공고에 사용할 게임을 실제 Steam 목록에서 찾는다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T05 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | Steam 원격 호출과 사용자 검색을 분리한다 |

## 핵심 결정 (요약)

- **ADR-0001** — Steam 목록을 페이지 단위로 DB에 저장하고 사용자는 로컬 캐시에서 게임을 검색·선택한다.

## 진행 / 다음 할 일

- [GitHub #5](https://github.com/mskwon1/game-schedule-arrange/issues/5) · T05 · 선행 이슈 #3.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- T05a는 로컬 구현/검증 PR, T05b는 개인 설정 준비 후 실제 제공자 검증이다. a 병합 후에도 b가 남으면 전체 이슈는 미완료다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.
