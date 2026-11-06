# issue-12-reschedule — 확정 시간 변경·이전 응답 무효화

- **상태**: 완료
- **갱신일**: 2026-11-05
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-12-reschedule` (base main `3ea8e66`) · **커밋**: `30385db` · **PR**: [#42](https://github.com/mskwon1/game-schedule-arrange/pull/42)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

이미 정한 시간을 바꿀 때 현재 참가자가 새 시간에 다시 동의하도록 한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T12 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0002](ADR-0002-final-time-reproposal.md) | 새 제안·기존 이력·충원 경합의 구체화 |
| [WEB-CONTRACT.md](WEB-CONTRACT.md) | 정확한 시간 변경과 재동의 웹 흐름 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 확정 시간 변경은 새 전원 동의 절차를 시작한다 |

## 핵심 결정 (요약)

- **ADR-0001** — 시간 변경은 모집을 닫고 새 proposal로 돌아가며 기존 final 조회·votes·future jobs는 무효화한다.

## 진행 / 다음 할 일

- [GitHub #12](https://github.com/mskwon1/game-schedule-arrange/issues/12) · T12 · 선행 이슈 #10.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 2026-11-05 구체화 문서를 독립 verifier `t12_plan_verifier_r1`이 조건부 PASS로 판정했다. ADR-0002를 채택했다. T09 병합 소스는 확인했으며 T10a/T11 병합 후 실제 finalizer/reminder/충원 API 대조를 마쳐야 구현한다. 이 기록 시점에는 앱 구현을 시작하지 않았다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토 근거와 이후 구현 검증 기록.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.

- 2026-11-05 main `167b294`(T11 PR #40 병합)의 실제 소스와 구체화 계약을 대조했다. 아래 VERIFICATION의 착수 조건을 충족했으며 백엔드·웹 구현을 시작했고 전체 수용기준 검증이 진행 중이다.

- Steam 검증 문서만 추가된 main `3ea8e66`을 fast-forward로 반영했다. T12 앱 변경과 시험을 보존했으며 원본 작업 공간은 수정하지 않았다.

- 구현 담당의 최종 실제 PG 182/182, 브라우저 77/77와 전용 흐름 5/5를 확인했다. 원 소스 리뷰의 3건을 수정하고 T09 오류 메시지 보존도 확인했다. 별도 verifier의 독립 구현 R1도 PASS다. PG 17/17·전체 182/182, 브라우저 5/5·전체 77/77, 타입·린트·빌드·프로덕션 smoke·디자인·공개 bundle 경계를 직접 재검증했다. 다음은 PR/CI 병합이다.

- 최종 head `8618c60308e1ffa273c0400ca87ab930de483701`의 CI [42013001649](https://github.com/mskwon1/game-schedule-arrange/actions/runs/42013001649)가 SUCCESS였다. PR #42는 2026-11-05T10:50:23Z main `9bdb22d4d59ddb6ea1d4fde6a5eabd2c80124ff5`로 병합됐으며 #12 CLOSED를 확인했다.
