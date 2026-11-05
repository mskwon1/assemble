# issue-11-recruitment-reopen — 재모집과 확정 빈자리 충원

- **상태**: 완료
- **갱신일**: 2026-11-05
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/game-schedule-arrange) (이 저장소 루트)
- **브랜치**: `feature/issue-11-recruitment-reopen` (base main `1dfd7a5`) · **커밋**: `631b2cc` · **PR**: [#40](https://github.com/mskwon1/game-schedule-arrange/pull/40)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

참가 취소로 생긴 빈자리를 방장 선택에 따라 다시 채운다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T11 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0002](ADR-0002-reopen-and-final-refill.md) | 재오픈·재마감과 신규 참여의 원자적 확정 수락 |
| [WEB-CONTRACT.md](WEB-CONTRACT.md) | 상세에서 재모집·충원하는 실제 웹 계약 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 확정 전 재모집과 확정 후 충원을 다른 명령 의도로 처리한다 |

## 핵심 결정 (요약)

- **ADR-0001** — 재오픈은 방장 선택이며 최종 확정 빈자리는 현재 시간을 신규 참가자가 받아들이는 방식으로만 채운다.
- **ADR-0002** — 재오픈은 모집만 열고 새 입력 회차는 재마감 때 만든다. 확정 충원은 기존 시간·동의·이력을 유지하면서 신규 참여와 동의·알림을 같은 transaction에 저장한다.

## 진행 / 다음 할 일

- [GitHub #11](https://github.com/mskwon1/game-schedule-arrange/issues/11) · T11 · 선행 이슈 #10.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 2026-11-05 새 `t11_plan_verifier_r1`이 구체화 문서를 조건부 PASS로 판정했다. 새 ADR-0002를 Accepted로 전환했다. T09/T10a가 병합된 main `1dfd7a5`의 helper·알림 무효화·DTO와 닫힌 round 포인터의 초안 보존 경계를 대조했다. 착수 조건을 충족했고 재모집 서버·상세 화면 구현을 시작했다. 구현 담당의 실제 PG 23개 파일/165개, 브라우저 72개 시험과 타입·린트·빌드·프로덕션 smoke·디자인 동기화를 통과했고 소스 재검토는 SOURCE APPROVE다. 독립 구현 1라운드 기능 PASS 뒤 브라우저 assertion을 보강했고, 새 verifier의 최종 2라운드도 PASS다(전용 브라우저 21/21, 전체 72/72, backend 165/165). 구현 커밋 `631b2cc`로 PR #40을 만들었으며 최종 head `7d0181d6099b993b37f21b76d16812b25d122064`의 CI [42003228496](https://github.com/mskwon1/game-schedule-arrange/actions/runs/42003228496)가 성공했고, PR #40을 2026-11-05T09:39:07Z main `167b294fe1f892fc0fa8206bad226bdd8e7c5581`로 병합했다. 이슈 #11은 CLOSED다.
- 실제 연동이 필요한 작업은 개인 설정과 승인된 시험 계정을 확보하고 검증한다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서·실행·독립 검증 기록.
- [360px 확정 충원 상세](screenshots/final-refill-detail-360.png) · [시간 동의 확인창](screenshots/final-refill-accept-dialog-360.png) — 가상 시험 회원의 실제 화면.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.
