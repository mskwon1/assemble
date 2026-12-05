# issue-10-calendar-reminders — 확정 캘린더·예약 리마인더

- **상태**: 구현중
- **갱신일**: 2026-12-05
- **대상 레포**: [mskwon1/game-schedule-arrange](https://github.com/mskwon1/assemble) (이 저장소 루트)
- **브랜치**: `feature/issue-10-calendar-reminders` (base main `16af3b4`) · **커밋**: `031d488` · **PR**: [#39](https://github.com/mskwon1/assemble/pull/39)
- **FE 업무**: — (—) · **마일스톤**: —
- **기획 업무**: — (—)

## 한 줄 요약

월·주간 캘린더에서 약속을 누르면 요약을 열고, 겹치는 일정도 각각 확인한다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [PRD.md](PRD.md) | T10 목표와 수용기준 |
| [TDD.md](TDD.md) | 구현 영역·흐름·검증 방법 |
| [TASKS.md](TASKS.md) | 구현 계약과 진행 체크 |
| [ADR-0002](ADR-0002-calendar-query-and-reminder-delivery.md) | 현재 확정 조회·미래 예약·발송 재검증 경계 |
| [WEB-CONTRACT.md](WEB-CONTRACT.md) | 월/주/목록과 실제 브라우저 검증 계약 |
| [ADR-0001-implementation-boundary.md](ADR-0001-implementation-boundary.md) | 확정 캘린더는 현재 일정 상태를 읽고 알림은 미래만 예약한다 |

[ADR-0003 월간 일정 밀도와 기본 보기](ADR-0003-month-calendar.md)

[ADR-0004 개별 모집 요약과 주간 일정 밀도](ADR-0004-event-popover.md)

## 핵심 결정 (요약)

- **ADR-0001** — 캘린더 복사본 없이 final event를 조회하고 확정과 동시에 미래의 하루 전/1시간 전 알림만 저장한다.
- **ADR-0002** — 현재 final proposal을 회원 전용 캘린더 원본으로 사용하고 같은 transaction에서 미래 리마인더만 예약한다. 발송 직전 현재 참여·제안·수신 준비를 다시 검사한다.

## 진행 / 다음 할 일

- [GitHub #10](https://github.com/mskwon1/assemble/issues/10) · T10 · 선행 이슈 #9.
- 문서 독립 검토는 1라운드 PASS다. 전체 AC를 확인하기 전에는 이슈를 닫지 않는다.
- 새 ADR-0002/TDD/웹 계약은 `t10_plan_verifier_r1`의 조건부 PASS를 받았다. 작성 중인 T09 finalizer와 취소 SQL을 대조했고 새 ADR은 Accepted로 전환했다. T09 PR #38 병합 후 main `16af3b4`의 finalizer signature·호출부·포인터·취소 SQL·worker lease/generation을 대조해 착수 조건을 충족했다. 캘린더 query·server function·reminder helper와 finalizer 연결, 월/주/목록 웹을 구현했다. 구현 담당 자동 회귀는 PG 147개/브라우저 65개를 통과했으며, 독립 구현 verifier `t10_implementation_verifier_r1`의 1라운드 PASS를 받았다. 구현 커밋 `031d488`과 최종 head `2c688846443f5b5347ad74d727a1b73fbbfe8ed5`의 CI [41993799307](https://github.com/mskwon1/assemble/actions/runs/41993799307)가 통과했다. PR #39는 2026-11-05T08:31:26Z에 `1dfd7a523b1451001491314f1bf83c3d9b4433f2`로 병합했다. 실제 제공자 예약 DM 수신은 T10b에 남아 있다.
- T10a는 로컬 구현/검증 PR, T10b는 개인 설정 준비 후 실제 제공자 검증이다. a 병합 후에도 b가 남으면 전체 이슈는 미완료다.

## 부속 산출물 (선택)

- [VERIFICATION.md](VERIFICATION.md) — 문서 검토·자동 실행·독립 검증 근거.
- [월 보기 캡처](screenshots/calendar-month.png) · [600px 주 보기 캡처](screenshots/calendar-week-600.png) — 가상 시험 회원의 실제 렌더링. 360px 검증은 브라우저 시험에 별도로 있다.

- [계획 변경 #20](../issue-20-discord-first-plan/README.md)과 [표면별 계약](../../surfaces.md)을 따른다. 이 기능의 웹 UI는 해당 작업에서 완성하고 W01에서 전체 흐름을 종합 검증한다. Discord adapter는 공통 업무 명령을 사용한다.

[PC 월간 날짜 사이드바 결정](ADR-0005-month-agenda-aside.md)
