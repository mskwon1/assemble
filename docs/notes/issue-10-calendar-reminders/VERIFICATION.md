# 검증 기록 — T10 / #10

## 2026-11-05 구체화 문서 검토

- 독립 `t10_plan_verifier_r1`: **조건부 PASS**. PRD AC1–AC4 ↔ TDD §9 ↔ T10a/T10b, 회원 전용 캘린더·엄격히 미래인 24h/1h 예약·transaction/lease/세대·완전한 웹·실제 제공자 분리 조건을 확인했다.
- 작성 중인 T09의 `finalizeProposalIfUnanimous(client,eventId)`와 supplied transaction, 현재 caller 네 곳, notification lease fencing/동의 세대 정책을 읽어 예정 연결 위치를 확인했다. T09 병합 후 최종 소스 대조가 남아 있으며 이 PASS만으로 T10a를 착수하지 않는다.
- README 메타 6줄·INDEX 상태/요약/날짜·상대 링크·기존 Accepted ADR-0001 보존·diff check를 확인했다. 새 ADR-0002의 상태만 Accepted로 바꿨다. 실제 앱/DB/브라우저/제공자 시험은 실행하지 않았다.
- 구현 주의: calendar DB 모듈을 server-only 경계에 둔다. T09의 넓은 `state NOT IN ('delivered','cancelled')` 취소 SQL을 reminder에 그대로 확장하지 않는다. reminder는 recoverable 상태만 취소해 terminal 실패 이력을 보존하고 직접 시험한다.

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T10의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

아직 수행하지 않았다. 이 문서의 PASS는 계획 검토이며 앱 기능, 실제 제공자 연동, PR 병합을 의미하지 않는다. 구현 후 실행 명령·결과와 독립 verifier·코드 리뷰를 추가한다.

## 제공자 설정 전 실행 범위 검토

- 2026-11-04, 독립 verifier `provider_split_notes_verifier`, 1라운드 **PASS**.
- 기존 전체 계획 TDD §3에 따라 a(로컬 구현/자동 검증)와 b(실제 제공자 확인)를 나눴다. PRD 원래 AC는 수정하지 않았다. a PR은 Refs로 연결하고 b까지 완료하기 전에는 이슈를 닫지 않는다.
- 외부 HTTP만 대역 처리하며 제품의 인증·수신 필수 조건은 유지한다. 설정이 없을 때 가짜 성공을 허용하지 않는다.
- T03의 Better Auth 1.7.16 소스에서 Kakao subject, no-email explicit Discord link, 자동 연결 거부와 기존 Discord 로그인 거부 hook, server OAuth context를 실제 확인했다.
- 원래 실제 Kakao/Discord/Steam 검증은 여전히 미실행이다.

## 현재 계획 전환

#20의 Discord 단일 신원·완성형 웹 계약과 현재 문서 변경을 독립 검토 대상으로 추가한다. 이전 문서 PASS를 이번 변경의 검증으로 간주하지 않는다. 앱 구현은 재개하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 구현 착수 조건 충족 — 2026-11-05

T09 PR #38의 merge `16af3b4`에서 finalizer `(client,eventId)`와 propose/agree/leave/deadline 호출, event current proposal 포인터, leave/cancel의 요청 무효화 SQL, worker lease fencing과 수신 동의 세대 정책을 main이 다시 대조했다. 준비 문서의 함수·연결 지점이 동일하며 ADR-0002 본문은 바꾸지 않는다. reminder는 새 helper/kind로 추가하고 broad cancellation SQL이 terminal reminder 이력을 바꾸지 않도록 recoverable 상태만 대상으로 삼는다. T10a 구현 착수 조건을 충족했다.

## 2026-11-05 구현 중간 검사

- backend executor의 실제 PG 4개 신규 시험과 전체 21파일/142개 시험, typecheck/lint/diff check가 통과했다. [원본 기록](findings/backend-completion.md). 이 시점에는 sleep 기반 경합, 6개 취소 상태·경계 epsilon·성공 DM 내용·현재 proposal 불일치 직접 시험이 부족해 T10a 완료 판정에 사용하지 않았다. 새 test-engineer가 해당 경계를 보완 중이다.
- 독립 source review `t10_source_review`는 8개 앱 파일을 검토하고 **REQUEST CHANGES**를 냈다. 기존 finalizer의 cancelRequests가 terminal 실패 이력을 덮는 인접 문제 1건이다. [근거](findings/source-review.md). recoverable 상태 제한과 실제 회귀를 추가한 뒤 재검토한다. 이 검토는 최종 구현 verifier 라운드와 구분한다.
- 웹은 별도 DB lease에서 실제 브라우저 시험 중이다. 자동 시험을 실제 Discord 제공자 수락/수신의 증거로 간주하지 않는다.

### 캘린더 초기 상호작용 원인 정정

- 초기 브라우저 실패를 FullCalendar 보기 초기화 문제로 추정했으나, 별도 debugger `t10_calendar_reset_debug`가 설치된 v7 connector를 대조해 이 추정을 정정했다. CalendarDataManager는 React state로 유지되며 초기 보기 설정은 초기화 때만 쓰인다.
- 데스크톱 시험의 ‘월 선택됨’은 SSR 기본값이라 hydration 완료를 보장하지 않았다. 반대로 모바일 ‘목록 선택됨’은 client effect 후라 해당 시험은 통과했다. 주 보기 클릭이 hydration 전 발생할 수 있는 것이 직접 문제였다.
- 기존 AppShell/화면의 패턴과 같이 selector를 hydration 전 비활성화하고, 시험은 임의의 50ms 대기 대신 버튼 활성화를 기다리도록 수정했다. 이 소스 진단 자체는 실제 브라우저 재검증을 대신하지 않는다. 최종 실행 근거는 아래에 추가한다.

### 메인 세션의 브라우저·화면 검사

- 서버 경계 시험 보강 후 구현 담당의 실제 PG **21파일/147개**, 타입·린트·diff 검사가 통과했다. [보강 근거](findings/backend-boundaries.md). 실제 leave 명령이 떠난 사람의 예약과 lease를 종료하고 다른 사람·terminal 기록을 보존하는 직접 시험도 포함한다.
- 메인 세션은 `pnpm exec playwright test tests/e2e/calendar.spec.ts` **6/6**, `pnpm test:e2e` **65/65**, typecheck/lint/build/verify:production/design sync를 직접 통과했다. public bundle에서 pg/Node server 전용 의존과 credential 이름 검색은 결과가 없었다.
- 브라우저 경합 시험은 서로 겹치지 않는 10월15일/11월15일 실제 PG 일정을 사용한다. 이전 응답을 보류한 채 최신 조회 완료를 기다린 뒤 이전 응답을 풀어도 최신 일정만 남는지 검사했다. 월 경계와 밤샘 때문에 한 일정이 여러 날짜 칸에 표시되는 것을 단일 DOM 요소로 가정하지 않는다.
- 첫 화면 촬영에서 FullCalendar classic theme 연결 누락을 발견했다. 기존 availability-editor의 theme plugin/CSS를 재사용해 수정 중이다. 위 기능 시험 PASS는 이 시각 결함의 해소를 뜻하지 않으며 수정 후 화면과 관련 게이트를 다시 확인한다.
- 개발 서버의 기존 ResizeObserver/notFound/의도적 요청 중단 로그는 T08/T09 기록에도 있던 진단이다. 시험 실패나 새 회귀로 확인된 것은 아니지만 로그가 없었다고 주장하지 않는다. 실제 Discord 수신은 여전히 T10b다.

### 최종 구현 담당 게이트 · 독립 검증 인계

- 시각 결함을 수정했다. FullCalendar classic theme를 연결하고 날짜 이동은 공통 Button(44px)과 실제 기간 제목으로 구성했다. v7 palette 변수를 서비스 토큰에 매핑하고 새 T10 영역의 무효한 v6 선택자는 제거했다. [구현 근거](findings/design-alignment.md).
- 수정된 최종 소스로 메인이 **캘린더 6/6**, **전체 브라우저 65/65**, typecheck/lint/build/verify:production/design sync/diff check를 다시 통과했다. backend 담당의 최종 PG는 **21파일/147개**다. public bundle server 의존 검색 결과는 없다.
- 실제 촬영한 가상 계정 화면: [1280px 월 보기](screenshots/calendar-month.png), [600px 주 보기](screenshots/calendar-week-600.png). 메인이 격자·공통 버튼·시간/인원 문구·토큰 적용을 확인했다. 360px 기본 목록·키보드·수평 넘침은 별도 브라우저 시험으로 확인했으며 600px 캡처를 360px 증거라고 부르지 않는다.
- 소스와 구현 담당 게이트가 준비돼 독립 구현 verifier 1라운드에 인계한다. 실제 제공자 예약 발송/수신 조건은 T10b에 남긴다.

## 최종 독립 구현 검증

- `t10_implementation_verifier_r1`, 1라운드 **PASS**. [독립 원본 보고](findings/implementation-verification-r1.md).
- 별도 검증자가 실제로 focused PG 9/9, 전체 PG 21파일/147개, 캘린더 E2E 6/6, 전체 E2E 65/65와 typecheck/lint/build/verify:production/design sync/diff check를 통과했다. 요구사항·causal oracle·client bundle 경계·metadata/INDEX·Accepted ADR-0001 불변도 대조했다.
- T10a 자동 구현 범위를 통과한 것이며 실제 예약 DM 제공자 수락/수신 확인은 T10b로 유지한다. PR은 `Refs #10`로 연결하고 전체 이슈를 닫지 않는다.

## 커밋 · PR

- 개인 계정 작성자와 staged diff를 확인하고 구현 커밋 `031d488`을 만들었다. [PR #39](https://github.com/mskwon1/assemble/pull/39), `Refs #10`.
- 마지막 기록 커밋까지 포함한 PR head의 GitHub CI를 확인한 뒤 병합한다. 실제 제공자 조건이 남아 전체 #10은 열어 둔다.

## T10a 병합 확인

2026-11-05T08:31:26Z PR #39를 `1dfd7a523b1451001491314f1bf83c3d9b4433f2`로 병합했다. 정확한 최종 head `2c688846443f5b5347ad74d727a1b73fbbfe8ed5`에서 [CI 41993799307](https://github.com/mskwon1/assemble/actions/runs/41993799307) SUCCESS를 확인한 뒤 병합했다. T10a는 완료이며 T10b 실제 예약 DM 수신 검증이 남아 이슈 #10과 전체 작업 상태는 열어 둔다.

## 2026-12-04 월간 캘린더

독립 사전 검토 PASS. 기존 회원·서버 범위와 확정 제안 조회를 전제로 월간 렌더러, KST 자정 경계, 키보드 탐색을 대조했다. [Stitch](https://stitch.google.com/projects/9723984342428622658)에서 생성한 데스크톱·모바일 화면을 검토해 동일 높이의 주, 오른쪽 패널과 하단 시트, 단일 일정 직행을 확정했다.

실제 PostgreSQL 테스트 일정과 로그인 세션으로 날짜별 0·1·2·6·20건, 방장 프로필 이미지와 대체 표시, 처음 두 건과 나머지 개수, 날짜 전체 목록의 순서, 상세 링크, 키보드 복귀를 확인했다. 미국 브라우저에서 한국 시간 새해 첫날과 월요일 0시 시작, 월말 밤샘과 자정 종료를 검증했다. 320px에서 20건 시트가 내부 스크롤되고 360px과 1280px에서 마지막 주까지 달력 안에 들어오는지 확인했다.

[PC 월간](screenshots/compact-month-desktop.png) · [PC 날짜 목록](screenshots/compact-month-agenda.png) · [모바일 월간](screenshots/compact-month-mobile-grid.png) · [모바일 하단 시트](screenshots/compact-month-mobile.png)

## 2026-12-05 모집 요약과 주간 겹침

[겹침 재현 이슈 #168](https://github.com/mskwon1/assemble/issues/168). 기존 화면에서 30분씩 시차를 둔 네 모집의 글자가 카드의 아래 경계를 넘어가는 것을 브라우저에서 확인했다. 독립 사전 설계 검토를 통과한 뒤 같은 데이터로 재검증했다.

1280px에서 월간·주간의 단일 일정은 누른 항목 옆에 같은 요약을 열었고, 오른쪽 끝의 주간 일정에서는 요약이 왼쪽으로 열렸다. 같은 시간에 시작하는 두 모집의 화면 좌표가 겹치지 않았으며, 시차가 있는 네 모집은 한 목록에서 각각 원래 상세 링크로 이어졌다. 묶음에서 마지막으로 본 모집과 원래 블록으로 키보드 포커스가 돌아왔다. 360px에서는 두 모집이 하단 시트로 열리고 상세 링크를 눌러 해당 모집으로 이동했다. 자정에 끝나는 일정, 밤샘 일정, 앞 일정이 끝날 때 시작하는 다음 일정도 검사했다.

시간축에서 09시 위치에 다른 시각이 나오는 현상도 확인해 각 슬롯의 자정 기준 경과 시간으로 표시했다. 08:00·09:00·10:00의 위치와 레이블이 일치한다. 로컬 회귀 브라우저 37건, 단위·통합 테스트 561건 및 최종 시간축 수정 후 캘린더 브라우저 10건이 통과했다.

[수정 전 주간](screenshots/week-overlaps-before.png) · [수정 후 주간](screenshots/week-overlaps.png) · [월간 모집 요약](screenshots/month-event-popover.png) · [주간 모집 요약](screenshots/week-event-popover.png)

## 2026-12-05 PC 날짜 목록

1280px에서 날짜 목록이 월간 표 오른쪽에 붙고 여섯 건보다 한 건의 패널이 짧았다. 열린 상태의 다른 날짜·개별 팝오버·820px 너비·Escape와 키보드 복귀, 360px 하단 시트를 실제 테스트 DB에서 확인했다. [PC 날짜 사이드바](screenshots/month-date-aside.png)
