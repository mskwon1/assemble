# issue-1-runtime-foundation — 앱 실행·DB·검증 기반

- **상태**: 완료
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-1-runtime-foundation` (base `main`) · **커밋**: [c5465fd](https://github.com/mskwon1/game-schedule-arrange/commit/c5465fdfe018ae55adc874f3db005aa9b8e7ad05) · **PR**: [#17](https://github.com/mskwon1/game-schedule-arrange/pull/17)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

다음 기능을 같은 환경에서 만들고 확인할 수 있는 최소 실행 기반을 만든다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T01 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 재현 가능한 웹·작업자 실행을 먼저 검증한다 |

## 핵심 결정 (요약)

- **ADR-0001** — TanStack Start Vite 앱과 별도 Node 작업자를 한 패키지에 둔다. PostgreSQL은 Drizzle의 커밋된 SQL 마이그레이션으로 관리하고 테스트 DB를 별도로 둔다.

## 진행 / 다음 할 일

- PR #17을 main에 squash 병합했고 이슈 #1이 닫혔다. 원격 CI run 41780813170도 success다. 다음 작업은 T02 공통 UI다.
- [GitHub #1](https://github.com/mskwon1/game-schedule-arrange/issues/1) · T01 · 선행 이슈 없음.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 실제 연동이 필요한 작업은 개인 설정과 승인된 시험 계정을 확보하고 검증한다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.
- [findings/executor.md](findings/executor.md) — 설치 버전·마이그레이션·작업자·테스트 DB의 구현 근거와 수정한 위험.
