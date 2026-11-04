# issue-3-invited-kakao-members — 관리자 초대·카카오 로그인

- **상태**: 계획
- **갱신일**: 2026-11-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-3-invited-kakao-members` (base `main`) · **커밋**: — · **PR**: —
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

- [GitHub #3](https://github.com/mskwon1/game-schedule-arrange/issues/3) · T03 · 선행 이슈 #1, #2.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 실제 연동이 필요한 작업은 개인 설정과 승인된 시험 계정을 확보하고 검증한다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.
