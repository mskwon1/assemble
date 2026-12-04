# issue-9-proposal-consent — 시간 제안·전원 동의·거절 후 재조율

- **상태**: 운영
- **갱신일**: 2026-12-04
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/assemble) (이 저장소 루트)
- **브랜치**: `feature/issue-9-proposal-resume` (base `main` `de1c488`) · **커밋**: [1d59ca7](https://github.com/mskwon1/assemble/commit/1d59ca7) · **PR**: [#38](https://github.com/mskwon1/assemble/pull/38)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

제안한 일정과 참가자별 동의·미응답을 확인하고, 재조율로 종료된 제안에서는 당시 응답을 확인한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T09 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 동의는 불변 제안과 현재 참여자에 결합한다 |
| [ADR-0002-proposal-transitions.md](ADR-0002-proposal-transitions.md) | 현재 schema·명령·전원 동의와 기한 경계 구체화 |
| [WEB-CONTRACT.md](WEB-CONTRACT.md) | 제안·동의·재조율·기한 관리의 실제 웹 계약 |

## 핵심 결정 (요약)

- **ADR-0001** — 방장 제안 시 자신의 동의를 기록하고 같은 제안에 현재 참가자 전원이 동의할 때만 최종 확정한다.
- **ADR-0002** — 시간 사실은 불변으로 두고 제안·동의·탈퇴·기한 연장이 같은 전원 판정을 공유한다. 시작 임박 기한 제한과 명시적 재조율은 작성자가 선택한 기본안이다. 독립 문서 2라운드 PASS 뒤 Accepted로 전환했다.

## 진행 / 다음 할 일

- 2026-11-05 사용자 요청으로 구현을 재개했다. 최신 main의 별도 작업 공간에 보존된 schema/migration·웹 컴포넌트 초안을 복사했다. 아래 중단 기록은 이전 이력이다.
- 제안·동의·재조율·기한 변경과 실제 웹 연결을 구현했다. 직접 시험을 보강한 뒤 새 verifier의 최종 2라운드 PASS를 받았다. 실제 PostgreSQL 20개 파일/138개 시험, 브라우저 59개 및 타입·린트·빌드·production smoke·디자인·bundle 검사를 통과했다. [검증 기록](VERIFICATION.md)에 1라운드 FAIL과 시험 판정 오류 수정도 보존했다. PR #38이 main `16af3b4`에 병합됐고 이슈 #9가 닫혔다. 최신 main에서 T10a를 이어간다.

- 현재 계획·일시정지 인계 갱신: [문서 PR #37](https://github.com/mskwon1/assemble/pull/37). 앱 구현 PR이 아니다.

- 이전 이력: **사용자 요청으로 일시정지**했다. T08은 병합됐고 T09의 schema·웹 공통 컴포넌트 초안을 미커밋으로 보존했다. 실행 중이던 세 담당을 중단했으며 [재개 기록](HANDOFF.md)에 작업 공간·범위·남은 검증을 남겼다. 이후 위의 명시적 재개 요청을 받아 이어간다.
- [GitHub #9](https://github.com/mskwon1/assemble/issues/9) · T09 · 선행 이슈 #8.
- 최초 계획 문서 검토는 1라운드 PASS, 현재 코드에 맞춘 새 구체화 검토는 [2라운드 PASS](findings/plan-verification-r2.md)다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 일시정지 전 이력(2026-11-05): T08 서버 `136b857`과 현재 코드 조사에 맞춘 ADR/TDD/웹 계약이 새 독립 검토를 통과했다. T08 웹 PR #35가 main `0a4c4bb`에 병합돼 선행조건을 충족했다. 검토된 계획을 이 main 위로 옮겼고 실제 제안/동의 구현을 시작했다. 아직 T09 실행 성공 근거는 없다.
- 일시정지 전 서버 전이·별도 실제 PG 수용시험·웹 화면을 분리된 worktree에 배정했다. ScheduleSummary/응답 진행 컴포넌트 초안을 보존했다. 재개 후 제안 DTO가 확정되면 같은 실제 Server Functions로 연결하며 DB/build/3100은 한 담당씩 사용한다.
- 실제 연동이 필요한 작업은 개인 설정과 승인된 시험 계정을 확보하고 검증한다.

## 부속 산출물 (선택)

- [일시정지와 재개 기록](HANDOFF.md) — 보존한 세 작업 공간과 다음 실행 순서.
- [구체화 검토 1라운드](findings/plan-verification-r1.md) — phase·결과 계약과 직접 시험 누락 및 보완 근거.
- [구체화 검토 2라운드](findings/plan-verification-r2.md) — 새 verifier의 보완 계약 PASS와 구현 선행조건.

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.

- 병합 근거: 최신 head `6a7587105764f0856e40f8c0c2e02e9aa5fd8d37`, CI [41982974605](https://github.com/mskwon1/assemble/actions/runs/41982974605) SUCCESS, merge `16af3b4f5f89baa0445a2de6244fdcfac0dcbafc` (2026-11-05T06:53:38Z).

2026-12-04에 주간 시간표로 제안하는 화면을 운영에 배포했다. 운영 QA 모집에서 다섯 명의 공통 시간과 방장의 선택·확인·돌아가기를 검증했다. [화면과 검증 기록](VERIFICATION.md#2026-12-04-공통-주간-시간표) · [PR #159](https://github.com/mskwon1/assemble/pull/159)

## 참가자별 제안 응답 · 후속 변경

동의한 참가자에게 다시 동의를 묻지 않는다. 현재 참가자는 각자의 동의·미응답을 확인하고 거절로 끝난 제안에서는 당시 응답을 읽을 수 있다.

[검증 기록과 실제 화면](VERIFICATION.md#2026-12-04-후속-화면-설계)
