# issue-5-steam-search — Steam 게임 검색·선택

- **상태**: 완료
- **갱신일**: 2026-11-05
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-5-steam-acceptance` (base main `167b294`, T05b) · **커밋**: `85cb896` · **PR**: [#41](https://github.com/mskwon1/game-schedule-arrange/pull/41)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

공고에 사용할 게임을 실제 Steam 목록에서 찾는다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T05 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [LIVE-VERIFICATION.md](LIVE-VERIFICATION.md) | 실제 키·호스트·페이지 재개·검색과 제공 범위 검증 |
| [API-RESEARCH.md](API-RESEARCH.md) | 공식 요청 계약·호스트와 실제 응답 검증 전 가정 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | Steam 원격 호출과 사용자 검색을 분리한다 |

## 핵심 결정 (요약)

- **ADR-0001** — Steam 목록을 페이지 단위로 DB에 저장하고 사용자는 로컬 캐시에서 게임을 검색·선택한다.

## 진행 / 다음 할 일

- [GitHub #5](https://github.com/mskwon1/game-schedule-arrange/issues/5) · T05 · 선행 이슈 #3.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 0004·검색·선택·주기 동기화는 독립 코드 리뷰와 새 verifier의 2라운드 PASS, 인증 수정 통합 검증과 CI를 거쳐 PR #30으로 병합했다. T05a 소스는 유지하며 T05b의 실제 제공자 검증을 진행했다.
- T05a는 로컬 구현/검증 PR, T05b는 개인 설정 준비 후 실제 제공자 검증이다. a 병합 후에도 b가 남으면 전체 이슈는 미완료다.
- 2026-11-05 처음에는 키 준비를 미뤘으나 이후 사용자가 키를 넣었다고 알렸다. 실제 public API의 두 페이지 20,000개 저장·통제된 503 후 상태 보존·새 프로세스 재개·영어/제공된 한국어 제목 검색·app ID 선택을 확인했다. 전체 카탈로그 완료를 주장하지 않으며 별도 독립 verifier R1도 PASS했으며 PR 병합이 남아 있다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.

- 현재 구현 근거: [동기화·DB·작업자](findings/steam-implementation.md), [검색·선택 화면](findings/steam-frontend.md).

- [실제 제공자 독립 검증 R1](findings/live-verification-r1.md)은 비저장 실제 API 호출·20,000개 저장 상태·통제된 503·검색/선택·기존 자동 회귀 4/4와 타입/린트를 직접 재확인했다.

- PR #41 최종 head `e1c13e63f6821a6607c12523a1832cfd23dd00cd`의 CI [42006843736](https://github.com/mskwon1/game-schedule-arrange/actions/runs/42006843736)가 성공했다. 2026-11-05T10:05:37Z main `3ea8e6666bbddc68febe28688246e66bf5014131`로 병합하고 #5 CLOSED를 확인했다. T05a/b를 완료했다.
