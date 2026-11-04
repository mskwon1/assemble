# issue-21-discord-interactions — Discord 명령 수신·인증·중복 처리

- **상태**: 계획
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-21-discord-interactions` (base `main`) · **커밋**: — · **PR**: —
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

- [GitHub #21](https://github.com/mskwon1/game-schedule-arrange/issues/21) · 선행 T03, T06. 계획 변경 #20에서 추가했다. 구현 재개 요청 전에는 실행하지 않는다.
- a의 로컬 구현/자동 검증과 b의 실제 제공자 검증을 구분한다. b 전에는 이슈를 닫지 않는다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토와 이후 구현 검증 근거.
