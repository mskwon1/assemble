# issue-21-discord-interactions — Discord 명령 수신·인증·중복 처리

- **상태**: 구현중
- **갱신일**: 2026-11-13
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-21-discord-interactions` (base `main` `039c6c7`) · **커밋**: `a79aa44` · **PR**: [#46](https://github.com/mskwon1/game-schedule-arrange/pull/46)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

서명된 Discord 요청을 같은 서비스 회원과 업무 명령으로 안전하게 연결한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 계약 |
| [TASKS.md](TASKS.md) | 작업 단위와 완료 조건 |
| [ADR-0001-surface-boundary.md](ADR-0001-surface-boundary.md) | 이 진입점의 역할과 경계 |

## 핵심 결정 (요약)

- **ADR-0001** — 웹 업무 명령을 재사용하며 Discord 전달/권한 경계를 별도로 검증한다.

## 진행 / 다음 할 일

- [GitHub #21](https://github.com/mskwon1/game-schedule-arrange/issues/21) · 선행 T03, T06. 계획 변경 #20에서 추가했다. 2026-11-13 사용자 요청으로 외부 설정 없이 가능한 D01a를 재개한다. 실제 제공자 b는 별도다.
- a의 로컬 구현/자동 검증과 b의 실제 제공자 검증을 구분한다. b 전에는 이슈를 닫지 않는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토와 이후 구현 검증 근거.

- [실행 계약](IMPLEMENTATION-CONTRACT.md) · [공식 API 근거](API-RESEARCH.md): 현재 main 소스와 검증 경계를 대조한다.

- D01a는 독립 구현 R2 PASS다. 최종 대상 5파일 40개·전체 서버 38파일 293개와 migration·타입·린트·build·production 검사가 통과했다. R1에서 발견한 전체 ACK 시간 제한은 단일 시간 예산·PG17 transaction timeout·종료 연결 폐기로 보완했다. D01b 실제 제공자 검증은 미완료이며 이슈는 닫지 않는다.

- 2026-11-13 사용자 요청으로 잠시 중단한 뒤 같은 날 재개했다. [중단·복구 이력과 작업 경로](PAUSED.md)를 확인한다.

- PR #46 최신 head `dd1e8d5`의 CI [43348874352](https://github.com/mskwon1/game-schedule-arrange/actions/runs/43348874352)가 서버293/293·브라우저96/96, flaky 없이 통과했고 main `8d9b61a`에 병합됐다. D01b는 미완료다.
