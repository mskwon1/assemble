# issue-4-discord-readiness — Discord 연결·DM 수신 준비

- **상태**: 보류(사용자 요청으로 일시정지)
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-4-discord-readiness` (base `main`) · **커밋**: — · **PR**: —
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

모집·참가에 앞서 본인의 Discord 계정과 실제 수신 가능 여부를 확인한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T04 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | Discord 연결과 DM 수신 확인을 구분한다 |
| [ADR-0002-link-finalization.md](ADR-0002-link-finalization.md) | OAuth 시도별 intent와 인증 계정 저장 이후의 연결 확정 |
| [API-RESEARCH.md](API-RESEARCH.md) | 공식 Discord HTTP와 Better Auth 배포 소스 근거 |

## 핵심 결정 (요약)

- **ADR-0002** — OAuth 시도별 intent와 account create/update 이후의 공통 트랜잭션으로 연결을 확정한다. 같은 계정 재연결과 부분 실패 복구를 포함한다.
- **ADR-0001** — Kakao 로그인 회원의 명시적 연결만 허용하고 수신 동의와 일회용 테스트 링크 확인을 모두 통과해야 모집·참가할 수 있게 한다.

## 진행 / 다음 할 일

- 사용자가 작업 일시정지를 요청했다. T04 구현 변경은 로컬에 보존했으며 에이전트를 중단했다. 재개 요청 전에는 추가 구현·시험·PR 작업을 하지 않는다.
- T04a 구현을 시작했다. 서버 연결·수신 확인, 설정/확인 화면, 실제 OAuth handler 회귀 시험을 파일별로 나누어 진행한다. T04b 실제 계정 연결과 DM 수신은 설정 대기다.
- [GitHub #4](https://github.com/mskwon1/game-schedule-arrange/issues/4) · T04 · 선행 이슈 #3.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- T04a는 로컬 구현/검증 PR, T04b는 개인 설정 준비 후 실제 제공자 검증이다. a 병합 후에도 b가 남으면 전체 이슈는 미완료다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [RESUME.md](RESUME.md) — 사용자 요청에 따른 일시정지 지점과 재개 시 검증 순서.
