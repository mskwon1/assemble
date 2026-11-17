# TDD — 미정 모집과 설명

- **작업**: issue-64-undated-recruitment
- **작성일**: 2026-11-17
- **관련**: 브랜치 `feature/issue-64-undated-recruitment` · 구현 커밋 `4fbff20` · PR [#65](https://github.com/mskwon1/game-schedule-arrange/pull/65)
- **입력 문서**: PRD.md · ADR-0001-undecided-period.md

## 1. 개요 / 범위 (Overview)
생성의 미정 기간·설명, 미정 마감 대기와 최초 기간 지정, 모든 소비자의 안전한 분기 및 회귀를 구현한다.

## 2. 기술 목표 (Goals)
미정은 fake timestamp가 아닌 타입/DB 상태로 표현하고, 기간 지정 이후의 조율은 기존 서버 명령·outbox 경계를 재사용한다. 새로운 의존성은 없다.

## 3. 배경 / 제약 (Context)
현재 이벤트 서비스는 event 행 잠금, actor별 command receipt와 outbox transaction을 사용한다. periodFor는 주/월 계산을 담당한다. 실제 배포 시 DB 마이그레이션을 먼저 적용하되 새 코드로 전환하기 전 미정 쓰기를 열지 않는다. 운영/개발 DB는 초기화하지 않는다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)
미정 생성 → 모집 → 마감(phase uncoordinated 유지, round 없음) → 방장 기간 지정 → availability 회차+24시간 기한+현재 참여자 요청. 기간을 모집 중 먼저 지정하면 open 유지, 이후 마감 때 기존 조율 시작. join/close/set-period/reopen/transfer는 같은 이벤트 행 잠금 순서를 따른다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)
- src/db/schema.ts + 신규 drizzle/0017_undecided_recruitment.sql + drizzle/meta/_journal.json: description nullable text, 기간 bounds nullable. 미정은 bounds NULL이고 phase uncoordinated/cancelled 및 round/proposal NULL; 주/월은 두 bounds NOT NULL 및 start<end. 설명 char_length<=500. 기존 행을 보존한다.
- src/modules/events/period.ts: 기존 EventPeriodInput/Period와 periodFor는 실제 주/월 전용 유지. 새 모집용 입력/DTO union은 미정 분기를 포함한다. availability의 기간 변경 API는 미정을 받지 않는다.
- 신규 src/modules/events/description.ts(브라우저 안전): 선택 설명을 CRLF→LF, trim, 빈값→null로 정규화. Unicode code point 기준 500자, NUL/문자열 아닌 값 거부. 서버·UI·Discord가 동일 규칙을 사용한다.
- src/modules/events/service.ts: CreateEventInput에 미정/description 선택 입력. EventSummary.period 판별 union, description, canSetPeriod. lockedEvent의 기간 상태로 close와 begin 분리. 미정 close는 닫기만, concrete는 기존 round/초안 이관. setEventPeriod 신규 명령은 active/current host+uncoordinated+undecided를 확인하고 기간 저장; closed이면 같은 transaction에서 round 시작. canReopen/reopenRecruitment는 미정의 null 종료일을 만료로 취급하지 않는다. 최소/정원/취소/양도 규칙은 유지한다.
- src/modules/events/availability.ts getAvailability: 미정/회차 없는 상태는 날짜 역참조 전에 unavailable 응답. proposals.ts 등 실제 조율 단계는 DB 불변 조건을 따르고 미정 요청이 통과하지 않게 검사한다.
- src/server/events.functions.ts: create validator는 period 생략/undecided를 미정으로 정규화, 잘못된 period object는 거부. description·setEventPeriod validator 및 사용자 오류. Node 경계는 기존 createServerOnlyFn 유지.
- src/components/parties/party-ui.tsx: Party 타입과 periodLabel 미정 분기, 목록 설명 두 줄, phase/recruitment 안내. src/routes/parties/$eventId.tsx: 설명 전체·대기 안내·방장 기간 지정 버튼/다이얼로그, 미정 마감 문구, reschedule에 concrete period만 전달.
- src/routes/parties/new.tsx: 미정 기본값/주/월 선택, 미정에는 날짜 필드 생략, 선택 설명 textarea·글자수·오류. state→payload와 commandId 초기화 유지. 신규 공통 textarea는 src/components/ui/textarea-field.tsx로 분리한다.
- 신규 src/components/parties/set-period-dialog.tsx: 기존 Dialog+PeriodPicker, SSR 안정 KST 기본값, 확인/로딩/실패/동일 명령 재시도/변경 시 새명령, dialog 내부 pending으로 중복 동작을 막고 성공 시 기존 상세 명령과 같은 전체 새로고침으로 최신 상태를 읽는다. 열린/마감 모집의 결과를 명시한다.
- src/modules/discord/commands/production.server.ts + src/cli/discord-commands.ts: 기간은 optional, omitted/undecided 지원, required 옵션을 optional보다 앞에 유지. 설명 optional max_length=500, 서버에서도 재검증. 기간 없는 목록/성공 응답은 미정·웹 상세 기간 지정 안내. 사용자 설명을 출력할 때 mentions 파싱 금지·markdown escape/길이 제한 유지. 설명은 기존 ephemeral 명령 응답에만 포함하며 공용 채널/예약 이벤트의 공개 정보 범위를 확장하지 않는다. 명령 등록은 실행하지 않는다.
- src/modules/discord-channel-status/ 및 notifications 소비자: 실제 availability 전 채널/시간 입력 요청을 생성하지 않는 기존 phase 조건을 확인한다. cancelled/host-transfer 등 미정에서도 가능한 알림은 날짜를 임의로 요구하지 않는다. 확정 캘린더·예약 이벤트는 final 전용으로 유지한다.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)
미정 DTO는 `{kind:'undecided'}`, 실제 기간 DTO는 기존 `{kind:'week'|'month',startsAt,endsAt}`. description은 string|null. create의 기존 receipt 호환을 위해 description=null일 때 stableCreatePayload에 새 속성을 생략한다(기존 concrete payload 구조/순서 유지). 설명이 있으면 정규화 문자열을 포함한다. set-period receipt는 eventId+실제 기간으로 동일 명령 재시도를 보장하며 다른 입력은 거부한다. 같은 모집의 set-period 경합은 한 번만 성공하며 같은 id 재전송은 같은 결과를 반환한다. 서버 상태가 바뀌면 UI는 초안을 보존하고 최신 상태 확인을 안내한다.

## 7. API / 상호작용 (API & Interaction)
createRecruitmentEvent accepts optional period+description. 새 setRecruitmentPeriod({commandId,eventId,period: 실제 주/월}) → 기존 EventCommandResult. 방장 권한은 UI 플래그와 별개로 서버에서 재검사한다. 기간이 지난 경우/기간보다 플레이 길이가 긴 경우 거부한다. 미정 생성에서도 지원 가능한 가장 긴 월(31일, 44,640분)보다 긴 플레이 시간은 거부해 어떤 주/월에도 들어가지 못하는 모집을 만들지 않는다. 정한 기간이 곧 참가자 가능 시간 입력의 유효 범위이며 기존 normalizeAvailabilityRanges가 그 안만 허용한다. description은 HTML이나 Markdown renderer에 넘기지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)
초대/현재 회원/방장/수신 준비·행 잠금·중복 명령을 보존한다. 미정 이벤트는 phase가 실제 조율 단계로 넘어가기 전 bounds가 필요하다는 DB check를 둔다. description max500과 렌더링 escape, Discord allowed_mentions 빈 parse를 유지한다. 과거 이벤트의 데이터/receipt를 보존하고 신규 패키지를 추가하지 않는다.

## 9. 테스트 전략 (Testing)
- AC1/T1–T2: migration 기존 concrete행 보존, 잘못된 kind/null/phase 조합 DB reject, description empty/500/501/emoji/CRLF/NUL/type, legacy create receipt replay, 설명 변경 동일id reject.
- AC2/T2: undecided create capacity1/lastjoin/manualclose ⇒ closed/uncoordinated, round와 availability-request 0; concrete 기존 동작.
- AC3–4/T2: set-period open/closed, currenthost/anonymous/inactive/formerhost, expired/too short, replay/conflictingcommand, simultaneousjoin+period or two periods⇒round1/request각1, 재오픈/취소/양도와 stale 요청.
- AC5/T3–T4: 웹 미정+설명 생성/목록/상세, 방장기간선택 이후 정상가능시간제출 및 범위밖거절, guest대기/권한오류, 실패재시도, 360/390px/SSR/클라이언트이동/텍스트escape. Discord optionaloptions등록형태·미정생성·안내문·설명검증/멘션안전, 채널은 실제조율전발송없음.
- AC6/T5: 허용된 [::1]:55433/game_schedule_test 격리 DB에서만 초기화·전체migration/server/E2E를 직렬 실행. BOT_TOKEN 빈값. 타입·린트·build·verify:production·designsync·diff검사, 작성자 전체회귀 이후 독립 verifier. 실제 개발DB는 앱 반영 시 데이터 보존 migration만 적용하며 reset금지.

## 10. 범위 밖 (Out of Scope)
실제 Discord API 등록·메시지 발송·중단된 검증 재개, 임의 날짜 범위 선택, 이미 지정한 기간의 초기화, 설명 수정/리치텍스트, 새 호스팅.

## 11. 기각한 접근 (Alternatives Considered)
미정을 넓은 임시 날짜로 변환하거나 종료일 null을 기본 현재 날짜로 대체하지 않는다. 상세 UI만 막고 서버에는 미정 조율을 허용하지 않는다. 테스트 성공 조건을 줄이거나 실제 DB를 초기화하지 않는다.
