# TDD — 입력 UX 개선

- **작업**: issue-61-input-ux
- **작성일**: 2026-11-17
- **관련**: 브랜치 `feature/issue-61-input-ux` · 커밋 — · PR —
- **입력 문서**: PRD.md · ADR-0001-input-controls.md

## 1. 개요 / 범위 (Overview)
AC1–6을 기존 클라이언트 폼과 공통 입력으로 구현한다. 서버/API/DB/Discord 런타임은 변경하지 않는다.

## 2. 기술 목표 (Goals)
필드의 문자열 값·오류·disabled와 이벤트 전달을 통일하고 기존 검증을 유지한다. 날짜 시간 계산은 브라우저 시간대에 의존하지 않는다.

## 3. 배경 / 제약 (Context)
현재 fromKstDateTime/toKstDateTime은 availability-editor.tsx에 있으며 기존 호출을 보존한다. CalendarDate는 시각을 포함하지 않는 날짜에만 사용한다. 현재 로더의 KST 기본 날짜를 SSR 초기값으로 재사용한다. Date.now 기반 프리셋은 사용자 클릭 때만 계산한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)
프리셋/직접 입력 → 동일 controlled 문자열 → 화면의 기존 검증 → 기존 서버 함수. availability는 readonly AvailabilityRange[]와 onChange를 보존한다. 날짜/시간 UI는 ISO timestamp를 임의로 브라우저 지역시간으로 변환하지 않는다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)
아래 신규 파일·API는 구현 예정이다.
- src/components/inputs/date-picker.tsx: DatePicker({label,value YYYY-MM-DD,onChange,disabled?,error?,min?,max?}). React Aria 세그먼트·달력. 외부 포커스 복원과 Escape 포함. 기존 native dialog 안에서는 팝오버를 해당 dialog 내부에 portal해 top-layer/inert 문제를 피하고 Escape는 먼저 팝오버를 닫는다.
- time-picker.tsx: TimePicker({label,value HH:mm,onChange,disabled?,error?,options?: readonly string[]}). 기본 48개 30분 목록. 직접 입력 허용, options는 제안 후보 제한에 사용한다.
- date-time-picker.tsx: DateTimePicker({label,value YYYY-MM-DDTHH:mm,onChange,disabled?,error?,min?,max?}). 날짜+시각의 조합, 불완전 입력을 조기에 기본값으로 덮지 않는다.
- period-picker.tsx: PeriodPicker({kind:'week'|'month',value YYYY-MM-DD|YYYY-MM,onChange,disabled?,error?,min?}). 종류는 기존 화면 라디오가 관리. 이번/다음 프리셋, 주의 임의 날짜→월요일 정규화, 월은 연도 이동+12개월 선택. 기준 현재 날짜는 SSR에서 안정적인 값/마운트 이후 제공.
- number-controls.tsx: ParticipantCountField({label,name?,value:number|'',onChange,min?,disabled?,error?}), DurationPicker 같은 기본 계약. 인원은 ±1, 시간은 30분 단위와 60/90/120/180 프리셋, form submit용 name 유지.
- deadline-picker.tsx: DeadlinePicker는 DateTimePicker 계약과 12/24/48시간 버튼. 기존 서버 기한 제한 유지.
- time-range-picker.tsx: TimeRangePicker({start,end,onChange(start,end),disabled?,error?,durationMinutes?,min?,max?}). 날짜+시작/종료. 종료일은 당일/다음 날/다른 날짜로 명시해 여러 날 범위도 보존한다. 최초 시작 선택 때만 기본 종료를 제안하며 명시한 종료를 축소하지 않는다.
- src/components/scheduling/availability-editor.tsx: 직접 입력 교체, 기간 안 날짜 이동 컨트롤. 드래그/수정/삭제 유지.
- proposal-ui.tsx: 공통 구간 선택 후 해당 구간/날짜 안의 유효 시작 30분 슬롯 표시(전체 길이 포함). 전체 월의 슬롯을 한 번에 렌더링하지 않는다. 수동 입력도 기존 검사와 30분 검사를 통과해야 한다.
- reschedule-dialog.tsx: DateTimePicker 적용.
- src/routes/parties_.$eventId.availability.tsx: DeadlinePicker와 PeriodPicker 적용. validDeadline의 파싱·미래 검사와 기존 두 단계 확인/updateAvailabilityDeadline 서버 검증을 유지한다. 기존에 없는 제안 시작 상한을 여기에 추가하지 않는다.
- src/routes/parties_.$eventId.proposals.$proposalId.tsx: DeadlinePicker 적용. changeDeadline의 미래 및 deadlineAt <= view.startsAt 검사와 기존 서버 검증을 유지한다. 상한을 넘는 프리셋은 자동 축소하지 않고 적용 전에 오류로 알려준다.
- src/routes/parties/new.tsx와 games/game-picker.tsx: 모집 공통 입력·검색 combobox. 검색 실행과 결과 선택 키 동작 분리, 요청 순번으로 stale 응답 방지, IME 조합 중 Enter를 검색/선택으로 오인하지 않는다.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)
입력 필드 draft와 제출된 도메인 데이터는 별개다. 기존 commandId 재시도·변경 시 초기화 계약을 유지한다. 모집 생성의 periodKind/weekValue/monthValue는 controlled state로 관리한다. submit에서 periodKind === week이면 weekValue만 monday로 직렬화하고, month이면 monthValue(YYYY-MM)를 분해한 year/month만 전송한다. 기존 FormData의 monday/year/month 읽기는 제거해 숨은 값·오래된 값이 섞이지 않게 한다. 인원/플레이 시간은 name이 있는 실제 number input의 FormData를 유지한다. 종류 전환은 종류별 마지막 값을 보존하되 선택된 종류만 payload에 포함한다. period onChange와 kind 변경 시 changed()로 기존 commandId를 초기화한다. 가능 시간의 종료 날짜는 명시적으로 보존하며 required duration을 상한으로 사용하지 않는다. 새로운 영속 저장소/캐시는 없다.

## 7. API / 상호작용 (API & Interaction)
기존 ISO/기간/숫자 API payload를 유지한다. label·help·error를 연결하고 aria-invalid, disabled, 로딩, 포커스 표시를 공통화한다. 게임의 기존 onSearch/onSelect 계약과 이미지 fallback을 보존한다. 새 입력 때문에 기존 네트워크 오류나 서버 거절 메시지를 숨기지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)
브라우저 컴포넌트에 server-only 의존성을 추가하지 않는다. 시간 목록은 날짜당 최대48개, 월 선택은12개다. external API 직접 호출이나 Discord 알림은 실행하지 않는다. 새 패키지는 잠금파일에 고정하고 기존 토큰·터치44px·입력16px 규칙을 따른다.

## 9. 테스트 전략 (Testing)
- T1에서 기존 날짜 변환과 입력 관련 테스트를 확인하고 누락된 KST/월말 경계를 고정한다.
- AC1/T2: 모집 프리셋, 임의 요일→월요일, 월 선택, 스테퍼/직접 입력, 최소>최대 거절.
- AC2/T3: 같은 날짜, 다음 날/월말, 여러 날 기존값 편집, 4–6시간 범위 보존, 입력 초안/저장/제출/빈 응답/연속시간 회귀.
- AC3/T3: 공통구간 끝에서 duration 포함 검사, 30분 거절, 기한 프리셋·기간변경·재시도·확정 일정 변경.
- AC4/T2: 검색/키보드 선택/빈 결과/실패/stale 응답/IME.
- AC5/T4: React Aria 날짜 세그먼트 직접 입력·달력 선택·Escape/포커스, 360/390px/desktop 실제 스크린샷과 overflow, 모바일 날짜 이동. SSR hydration 및 클라이언트 이동 확인.
- AC6/T4: 기존 서버 및 E2E 전체, lint/typecheck/build/verify:production/design sync. DB는 승인된 isolated 55433만 사용하고 직렬 실행한다. BOT_TOKEN 비워 외부 메시지를 차단한다.
- T5: 별도 verifier가 최종 diff/AC/증거 검토 후 CI 통과 PR을 병합한다. 실제 제공자 시험을 완료했다고 주장하지 않는다.

## 10. 범위 밖 (Out of Scope)
Discord 실제 검증 재개, 서버 데이터 계약 변경, 최근 게임 추천, 캘린더 라이브러리 교체.

## 11. 기각한 접근 (Alternatives Considered)
가능 시간을 플레이 길이로 고정하면 넓은 가용 범위를 손실하므로 기각한다. 테스트용 숨은 네이티브 필드는 만들지 않고 기존 E2E를 새로운 사용자 행동으로 갱신한다.
