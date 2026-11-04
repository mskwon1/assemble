# issue-3-invited-kakao-members — 관리자 초대·카카오 로그인

- **상태**: 보류(실제 카카오 설정 대기)
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-3-invited-kakao-members` (base `main`) · **커밋**: [2125710](https://github.com/mskwon1/game-schedule-arrange/commit/2125710124292352a29ae8d95653d648d2bdc3db) · **PR**: [#19](https://github.com/mskwon1/game-schedule-arrange/pull/19)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

관리자가 초대한 사람만 가입하고 카카오 프로필로 식별되도록 한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T03 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 인증 계정과 초대 회원 자격을 분리한다 |

## 핵심 결정 (요약)

- **ADR-0001** — Kakao는 유일한 로그인 제공자다. Better Auth 계정이 생겨도 초대 소비 트랜잭션을 통과한 active member만 서비스에 접근한다.

## 진행 / 다음 할 일

- T03a는 PR #19로 main에 병합했다. 정확한 PR head의 CI도 통과했다. T03b 실제 카카오 앱 검증만 남아 이슈 #3을 열어 둔다.
- [GitHub #3](https://github.com/mskwon1/game-schedule-arrange/issues/3) · T03 · 선행 이슈 #1, #2.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- T03a는 로컬 구현/검증 PR, T03b는 개인 설정 준비 후 실제 제공자 검증이다. a 병합 후에도 b가 남으면 전체 이슈는 미완료다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.
- [AUTH-RESEARCH.md](AUTH-RESEARCH.md) — Better Auth 1.7.16 배포 소스에서 확인한 무이메일 카카오·명시적 Discord 연결과 서버 검증 경계.
- 구현 근거: [초기 구현](findings/executor.md), [서버 보완](findings/backend.md), [화면 보완](findings/frontend.md), [OAuth 회귀 시험](findings/oauth-tests.md). 초기 구현의 누락과 독립 판정은 VERIFICATION에 함께 보존한다.
