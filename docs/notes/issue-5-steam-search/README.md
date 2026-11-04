# issue-5-steam-search — Steam 게임 검색·선택

- **상태**: 구현중
- **갱신일**: 2026-11-05
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-5-steam-search` (base `main`) · **커밋**: [a53496c](https://github.com/mskwon1/game-schedule-arrange/commit/a53496cb983537bf054624e040c49ea576629797) · **PR**: [#30](https://github.com/mskwon1/game-schedule-arrange/pull/30)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

공고에 사용할 게임을 실제 Steam 목록에서 찾는다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T05 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [API-RESEARCH.md](API-RESEARCH.md) | 공식 요청 계약·호스트와 실제 응답 검증 전 가정 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | Steam 원격 호출과 사용자 검색을 분리한다 |

## 핵심 결정 (요약)

- **ADR-0001** — Steam 목록을 페이지 단위로 DB에 저장하고 사용자는 로컬 캐시에서 게임을 검색·선택한다.

## 진행 / 다음 할 일

- [GitHub #5](https://github.com/mskwon1/game-schedule-arrange/issues/5) · T05 · 선행 이슈 #3.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 0004·검색·선택·주기 동기화는 독립 코드 리뷰와 새 verifier의 2라운드 PASS, 인증 수정 통합 검증과 CI를 거쳐 PR #30으로 병합했다. 실제 Steam 키 확인은 남아 있다.
- T05a는 로컬 구현/검증 PR, T05b는 개인 설정 준비 후 실제 제공자 검증이다. a 병합 후에도 b가 남으면 전체 이슈는 미완료다.
- 2026-11-05 사용자가 Steam 키는 나중에 준비하기로 했다. a 구현·자동 검증과 후속 업무 기능은 계속 진행하며 실제 목록을 임의 fixture로 대체하지 않는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.

- 현재 구현 근거: [동기화·DB·작업자](findings/steam-implementation.md), [검색·선택 화면](findings/steam-frontend.md).
