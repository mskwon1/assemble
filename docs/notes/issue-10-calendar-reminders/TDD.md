# TDD — 확정 캘린더·예약 리마인더

- **작업**: issue-10-calendar-reminders
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-10-calendar-reminders` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md) · [ADR-0002](ADR-0002-calendar-query-and-reminder-delivery.md) · [웹 계약](WEB-CONTRACT.md)

## 1. 개요 / 범위 (Overview)

회원 공용 캘린더·일정 상세 연결, 하루 전/1시간 전 작업 생성·유효성 검사.

## 2. 기술 목표 (Goals)

- 캘린더 복사본 없이 final event를 조회하고 확정과 동시에 미래의 하루 전/1시간 전 알림만 저장한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #9. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. T09가 PR #38로 main `16af3b4`에 병합됐다. 새 독립 문서 검토 PASS 뒤 병합된 finalizer·취소 SQL·worker의 최종 소스를 대조해 T10a 착수 조건을 충족했다. 아래 새 경로는 T10 구현 예정이며 현재 원본과 연결하는 계약이다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

T09 `finalizeProposalIfUnanimous(client,eventId)` → 같은 transaction의 미래 reminder insert → final commit → 활성 회원의 calendar query. worker는 현재 final/proposal/participation/start와 수신 동의를 확인하고 transaction 밖에서 Discord HTTP를 실행한다. calendar 조회는 outbox 발송 상태와 무관하다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

설치된 FullCalendar 7.1.4의 React package exports/type와 [공식 React 문서](https://fullcalendar.io/docs/react), [v7 변경 안내](https://fullcalendar.io/docs/upgrading-from-v6)를 별도 researcher가 2026-11-05 대조했다. 월/주/목록은 기존 `@fullcalendar/react/daygrid`, `/timegrid`, `/list` 진입점과 `skeleton.css`를 사용한다. 실제 화면에는 기존 availability-editor와 동일한 `themes/classic` plugin 및 `theme.css`/`palette.css`도 연결한다. skeleton만 사용하면 배치 구조만 표시되므로 버튼·격자 스타일을 화면에서 확인한다. v6의 별도 패키지를 추가하지 않는다. `CalendarRef.getApi()`의 changeView/prev/next/gotoDate, `datesSet.startStr/endStr`(offset 포함·종료 exclusive), `eventInteractive`, `editable=false`를 현재 설치 타입에서 확인했다. 실제 동작은 구현/브라우저 검증 대상이다.

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/events/calendar.ts` | 활성 회원 권한·기간 검증·현재 final 일정 조회 | 새 server-only 모듈 예정 |
| `src/modules/events/internal/reminders.server.ts` | 현재 참여자의 미래 예약 enqueue | 새 함수 예정; 실제 T09 finalizer에 연결 |
| `src/modules/events/notifications.ts` | reminder handler의 현재 상태·수신자·문구 해석 | 기존 registry에 versioned kind 추가 |
| `src/modules/notifications/service.ts` | outbox·lease·동의·재시도 | 기존 실행 경계 재사용 |
| `src/server/calendar.functions.ts` | 인증과 직렬화 입력/출력 경계 | 새 server function 예정 |
| `src/routes/calendar.tsx`, `src/components/scheduling/` | 보기·날짜 상태·로딩/오류/빈 결과·읽기 전용 달력 | 기존 보호된 placeholder와 T08 UI 확장 |
| `tests/calendar-reminders.integration.test.ts`, `tests/e2e/calendar.spec.ts` | 실제 PG/명령/브라우저 수용시험 | 새 시험 예정 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

T09 병합 소스의 `src/modules/events/internal/proposal-transitions.server.ts`에서 `finalizeProposalIfUnanimous(client,eventId): Promise<ProposalResult|undefined>`가 event/proposal final 변경과 확정 안내를 수행한다. 이 transaction의 final 전이에 reminder helper를 연결한다. final 전이 때 캡처한 now를 helper에 전달해 두 offset의 기준을 맞춘다. 공개 명령 결과/receipt는 바꾸지 않는다.

현재 취소는 kind가 포함된 로컬 SQL이다. T10은 전체 취소/개인 탈퇴의 무효화 목록에 reminder를 포함하고 leased 상태도 무효화하는 실제 시험을 추가한다. T12는 같은 helper를 재조율 시 사용한다. handler guard만 추가하고 저장된 옛 작업을 남기는 것으로 이 항목을 대체하지 않는다.

- calendar 원본은 `events.phase=final`, `events.current_proposal_id=proposal.id`, `proposal.status=final`이다. 시작 < queryEnd AND 종료 > queryStart인 항목을 시작/event 순서로 반환한다. 과거 항목도 조회할 수 있다.
- DTO 예정 필드: eventId/proposalId, game appId/name/headerImageUrl, startsAt/endsAt, host 표시명, activeParticipantCount/min/max, viewerJoined. 현재 membership을 서버에서 확인한다. 원본 가능 시간이나 Discord subject는 없다.
- reminder kind `schedule-reminder.v1`, payloadVersion1, payload `{eventId,proposalId,participationId,offsetHours:24|1}`. 의미 키는 `proposalId:participationId:offsetHours`; recipient는 `member:<memberId>`, generation은 현재 동의 세대다. 정확한 kind/키 문자열은 구현 시 기존 naming과 대조해 한 곳에서 생성한다.
- 서버 시각은 event 잠금을 얻은 후 한 번 캡처한다. `scheduledAt = start - offset`이 캡처한 now보다 큰 작업만 예약한다. 만료는 start다. finalizer 전체 rollback이면 reminder도 없다. 반복 enqueue는 같은 의미 작업을 추가하지 않는다.
- handler는 같은 final/current proposal과 현재 participation·미래 start를 확인한다. 부적합은 cancel이다. 정해진 scheduledAt 뒤 재동의·수신확인은 기존 T06 정책으로 과거 알림 재생을 차단한다. 전달 완료·terminal 실패 이력을 갱신하거나 재발송하지 않는다.
- 전체 취소/탈퇴/후속 재조율의 기존 무효화 helper가 reminder kind도 포함하는지 실제 T09 코드에서 대조한다. leased 포함 모든 recoverable 상태를 취소하며 lease token을 무효화한다. 이미 외부 HTTP를 시작한 발송을 취소했다고 주장하지 않는다.

## 7. API / 상호작용 (API & Interaction)

- 예정 query `listConfirmedSchedules(actorMemberId,{startsAt,endsAt},context)`는 활성 초대 회원을 확인한다. offset ISO·실제 시각·정렬·최대 93일 검증이 실패하면 typed 오류를 반환한다. 시작 전날부터 이어진 약속도 포함한다. `context.client`가 있으면 caller의 transaction을 사용한다.
- 예정 helper `enqueueScheduleReminders(client,{eventId,proposalId,participationIds,now})`는 잠긴 현재 final source/참여를 확인한다. 기존 `enqueueNotification`을 호출하며 network는 실행하지 않는다. T09 finalizer가 모든 현재 참여자로 호출하고 T11의 최종 확정 신규 참여는 해당 ID만 호출할 수 있다.
- 웹 wrapper는 actor를 session에서 읽고 DB/Node 모듈을 server-only 경계 안으로 숨긴다. browser가 actor나 수신자를 지정할 수 없다.
- [WEB-CONTRACT](WEB-CONTRACT.md)의 월/주/목록은 동일 event detail로 이동한다. FullCalendar drag/resize는 비활성화한다. 빠른 조회 응답 경합은 최신 요청만 UI에 반영한다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

| PRD | 직접 검증할 행동 | 근거 |
| --- | --- | --- |
| AC1 | active 미참가 회원 조회 허용; 비로그인/비활성 차단; proposed/cancelled/old proposal 제외; 밤샘·월말 overlap 포함 | 실제 session·PG query, 브라우저 월/주/목록 동일 상세 |
| AC2 | 확정까지 25h/24h/24h 직후/1h/1h 직후의 엄격한 미래 경계; 반복 helper/command; 외부 transaction rollback | 고정 시각·실제 finalizer/PG outbox, 의미 unique 개수와 예약시각 |
| AC3 | 취소/탈퇴/current proposal 변경/시작 후 취소; leased stale snapshot 무효; 재시작 후 남은 작업; 동의 철회/늦은 재확인 | 실제 worker/PG + 외부 Discord HTTP만 대역, 전달 완료 이력 보존 |
| AC4 자동 | 예약 도래 시 수신자·KST 날짜/시간/link; retryable/provider/blocked 실패 기록·한도; transaction 안 HTTP 없음 | 시계 제어, 실제 outbox/worker, 대역 HTTP 호출 기록 |
| AC4 실제 | 승인된 시험 계정의 실제 예약 DM 수락·수신·실패 기록 | T10b 실행 기록; 자동 성공으로 대체 금지 |

브라우저는 SSR/새로고침/client navigation, 360px/키보드, UTC/미국 시간대 KST 일치, 빠른 기간 이동의 응답 순서, 실패 재시도, private DTO와 client bundle을 확인한다. 새 FK가 있으면 기존 DB fixture cleanup 회귀를 함께 갱신한다. 실제 DM은 수신자·시험 일정이 준비된 뒤 수행하며 비밀값을 로그/문서에 남기지 않는다.

- PRD 원래 AC 전체는 TASKS T10a(로컬 구현/자동 검증)와 T10b(실제 제공자 확인)를 합쳐 대응한다. 실제 연동 조건은 b에 유지하고 a 통과를 전체 완료로 취급하지 않는다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 외부 공개 캘린더·Google/카카오 캘린더 자동 등록·재모집.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.

## 2026-12-04 월간 확정 일정

FullCalendar의 공개 사용자 정의 월 보기와 날짜 이동을 사용한다. 같은 서버의 현재 확정 일정 조회에 방장 사진 한 필드만 추가한다. KST 자정 기준 반열린 구간으로 각 표시 날짜에 겹치는 일정을 배치하고 종료가 자정이면 그날은 제외한다. 모바일은 날짜별 하단 시트, PC는 달력 위에 요약과 목록을 연다. 날짜 이동·재조회·보기 변경 시 낡은 선택을 제거하고 긴 목록은 패널 안에서 스크롤한다.

## 2026-12-05 개별 모집 요약과 주간 겹침

공통 요약 본문과 React Aria 앵커 팝오버를 재사용한다. 월간 더보기는 오른쪽의 날짜 목록을 유지한다. 주간은 서버의 현재 확정 일정만 KST 날짜로 잘라 반열린 구간 단위로 표시한다. 데스크톱에서 두 건까지 나란히, 세 건 이상 연결된 겹침은 그룹, 작은 화면은 두 건부터 그룹으로 열어 모든 제목과 시간을 확인한다. 원본 모집 ID·날짜를 유지하고 자정 경계 및 정확히 맞닿은 일정은 분리한다.

## 2026-12-05 PC 월간 날짜 사이드바

월간 표와 열린 날짜 aside를 같은 레이아웃에 둔다. 목록이 닫히면 표가 전체 폭을 쓴다. 빈 날짜·다른 날짜·더보기는 같은 aside를 갱신한다. 내부의 상세와 뒤로, 닫기와 Escape, 원래 버튼으로 포커스 복귀를 지원한다. 키로 선택이 바뀌면 이전 일정의 내부 상태를 초기화하고 같은 날짜는 정상 토글/복귀한다. 모바일과 주간은 기존 표면을 사용한다.
