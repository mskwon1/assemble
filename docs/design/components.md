# 공통 컴포넌트 카탈로그

기본 UI의 구현 위치와 후속 제품 컴포넌트의 계약을 함께 관리한다. 아래 구현 경로가 없는 제품·일정 조합은 아직 계획이다. 기능별 검증 근거는 해당 이슈의 작업 기록을 따른다.

## 목적과 범위

- 세 핵심 시안(모집 홈, 시간 입력, 잠정 동의)부터 같은 정보 순서와 상태 표현을 사용한다.
- 시각 토큰, 타이포그래피, 여백, 색 의미, 포커스 정책의 정본은 [DESIGN.md](../../DESIGN.md)다.
- 이 문서는 토큰의 실제 색상값이나 임의의 화면별 스타일 값을 복제하지 않는다.
- Stitch가 생성한 HTML은 시각 검토용 참조물이며, 추출하여 재사용하는 프로덕션 컴포넌트가 아니다.
- 도메인 규칙, 권한 판정, 상태 전이, 저장과 알림 발송은 서버/도메인 계층의 책임이다.
- UI는 서버가 준 표시 모델과 수행 가능한 작업만 받아 표시·입력·제출한다.

## 공통 계약 원칙

- 서버의 `recruitmentStatus`는 `open`/`closed`만 유지하며, UI 라벨은 이 값과 일정 상태로 결정한다.
- 모집 표시 매핑은 하나로 고정한다: `open` + 최종 확정이면 “추가 모집”, `open` + 그 밖의 활성 일정 단계면 “모집 중”, `closed`면 “모집 마감”이다.
- `scheduleStatus`는 도메인 상태를 유지하되 UI에서는 “시간 입력 중”, “일정 동의 중”, “일정 확정”처럼 현재 사용자에게 맞는 라벨로 표시한다.
- 인원 수는 언제나 방장 포함 수이며, `currentCount / capacity`와 최소 희망 인원을 혼동하지 않는다.
- 생성·참가 실행 전 Discord 연결, 수신 동의, 테스트 DM 성공 요건은 서버 판정 결과로 표시하고 차단한다.
- 동의·참가 제출에는 현재 proposal id와 표시한 날짜·시각·플레이 시간을 함께 바인딩한다.
- 오래된 제안, 종료된 요청, 기한 만료 응답은 자동 수락하지 않으며 최신 정보를 보게 한다.
- 최종 확정 뒤 충원은 기존 확정 시간과 기존 참가자의 동의를 무효화하지 않는 표시 모델을 사용한다.
- 방장 양도는 요청과 수락이 분리된 상태다. 수락 전 방장은 기존 방장이고, 수락 후에만 새 방장이 된다.
- 하나의 범용 컴포넌트에 상태별 boolean을 누적하지 말고, 의미 있는 variant 또는 명시적 상태 모델을 둔다.

## 계층 1: 기본 UI

기본 UI는 `src/components/ui/`의 로컬 소스로 관리하고 생성 디자인 토큰을 공유한다. Dialog는 브라우저 내장 기능을 감싼다. [T02의 선택 근거](../notes/issue-2-shared-ui/ADR-0002-native-ui-primitives.md)를 따르며 제품 의미를 이 계층에 넣지 않는다.

현재 구현 경로는 다음과 같다. 동작·화면 검증은 [T02 기록](../notes/issue-2-shared-ui/README.md)에서 추적한다.

| 구현 | 경로 |
| --- | --- |
| Button / Field / Card | `src/components/ui/button.tsx`, `field.tsx`, `card.tsx` |
| Badge / Avatar / Dialog | `src/components/ui/badge.tsx`, `avatar.tsx`, `dialog.tsx` |
| 주요 탐색 셸 | `src/components/layout/app-shell.tsx` |
| 공통 스타일·토큰 연결 | `src/styles.css`, `design/tokens.css` |
| 내부 상태 검토 화면 | `/ui`, `/focus-demo` (실제 회원 데이터 없음) |

| 기본 요소 | 책임 | 대표 상태·접근성 |
| --- | --- | --- |
| Button | 한 가지 명령 실행 | 기본/보조/위험 행동, 로딩 중 중복 제출 방지, 명확한 accessible name |
| Card | 관련 정보를 읽는 단위로 묶기 | 제목 영역과 본문 구조, 카드 자체가 버튼이면 중첩 인터랙션 금지 |
| Badge | 짧은 상태 라벨 | 색만으로 의미를 전달하지 않고 상태 문구를 함께 제공 |
| Avatar | Discord 프로필 식별 | 이미지 실패 시 이름 기반 대체 텍스트 또는 이니셜 |
| Dialog / AlertDialog | 선택·확인·영향 설명 | 포커스 트랩, 닫기 복귀, 취소와 위험 행동의 이름 구분 |
| Input / Select / Combobox | 텍스트·수치·게임 선택 입력 | label, 오류 연결, 키보드 조작, 검색 결과 수 안내 |
| Form / Field | 검증 메시지와 입력 묶기 | 오류를 필드와 요약에 연결하고 제출 실패 후 초안 유지 |
| Tabs | 같은 맥락의 보기 전환 | 선택 상태와 패널을 ARIA로 연결, 탭에 핵심 행동을 숨기지 않음 |
| Progress | 응답 진행의 보조 표현 | 수치와 분모를 텍스트로도 제공, 진행률만으로 완료를 단정하지 않음 |
| Tooltip / Popover | 짧은 보조 설명 | hover 전용 정보 금지, 키보드로도 열고 닫기 가능 |
| Skeleton / Empty / Error pattern | 로딩·빈 결과·오류 자리 유지 | 원인과 다음 행동을 구분하고 레이아웃 급변을 줄임 |

## 계층 2: 제품 조합 컴포넌트

T07에서 다음 공통 조합을 구현했다. 현재 일정 단계는 조율 전·시간 입력 중·취소이며 잠정/최종 확정 표현은 해당 후속 작업에서 확장한다. 실제 실행 근거는 [T07 검증 기록](../notes/issue-7-recruitment/VERIFICATION.md)을 따른다.

| 구현 | 경로와 책임 |
| --- | --- |
| PartyCard / PartyStatusPair / ParticipantStack | `src/components/parties/party-ui.tsx`: 모집 홈·내 약속·상세의 같은 정보·상태·참가자 표시 |
| ConfirmAction / CopyPartyLink | 같은 파일: 영향 설명을 가진 확인 dialog와 clipboard 실패 시 직접 복사 대안 |
| KST 기간 기본값 | `src/components/parties/party-date.ts`: 서버가 계산해 전달한 현재 주 월요일·연·월 기본값으로 hydration과 시간대를 일치시킴 |
| HostTransferControls | `src/components/parties/host-transfer.tsx`: 현재 후보 선택·양도 요청/교체·수락 대기 안내; 기존 Dialog/Button/Avatar와 입력 토큰을 재사용 |
| DiscordEventPublication | `src/components/parties/discord-event-publication.tsx`: 약속 확정과 분리된 Discord 게시 상태·현재 이벤트 링크·재조회 행동; 기존 Card/Badge/Button 재사용 |

### DiscordEventPublication과 게시 관리

- 약속의 확정 여부는 기존 일정 상태로 표시한다. Discord 게시 대기·실패를 약속의 미확정으로 바꾸지 않는다.
- 미설정·게시 꺼짐·미게시·대기·게시됨·이전 이벤트 정리·관리 확인·삭제·불일치·종료를 한국어로 설명한다. 내부 상태 enum이나 원격 오류 원문을 사용자 안내로 노출하지 않는다.
- 현재 제안의 유효한 게시 링크만 제공한다. 이전 일정의 링크를 현재 약속으로 열게 하지 않는다.
- 상태 조회 실패는 게시 실패와 다르게 표시하고 재조회를 제공한다. 게시 오류가 나도 기존 약속·캘린더 화면은 사용할 수 있다.
- 관리자 설정은 서버 전체에 게임명·시각·웹 링크가 보이는 범위를 먼저 확인받는다. 설정 활성화와 실제 연결·게시 성공은 별개로 표시한다.
- 정리·게시 중지의 영향 확인은 기존 ConfirmAction/Dialog를 사용한다. 복구는 서버가 허용한 행동을 표시하고, 처리 중 중복 요청을 막는다. 실패·오래된 revision에도 입력과 확인 값을 보존한다.
- 모바일 관리자 탐색은 줄바꿈해 주요 화면을 가리지 않도록 한다. 실행·접근성 검증은 [D04 검증 기록](../notes/issue-36-discord-scheduled-events/VERIFICATION.md)에 남긴다.

### HostTransferControls

- 현재 참가자 후보와 진행 중 요청, 비활성 상태, 요청 callback을 받는다. 회원·방장 권한은 서버가 판정한다.
- 수락 전 기존 방장을 유지하고 수락 뒤 일반 참가자로 남는다는 영향을 설명한다. 새 요청이 이전 요청을 종료한다는 점도 표시한다.
- 실패 시 후보와 같은 요청 식별자를 유지한다. 대상을 바꾸면 새 요청 식별자를 사용하며 처리 중 중복 행동을 막는다.
- 후보가 없으면 전체 취소로 안내한다. 실제 응답 화면은 정확한 요청 ID를 사용하며 수락·거절·이전 요청·권한 없음 상태를 구분한다.
- 실행 검증은 [T13 검증 기록](../notes/issue-13-host-transfer/VERIFICATION.md)에서 관리한다.

### PartyCard

웹 모집 카드와 상세는 같은 가격 표시를 사용한다. 일반 판매는 현재가만, 할인 판매는 현재가·할인율·정가를 읽을 수 있게 한다. 무료 게임과 가격을 확인할 수 없는 게임에도 한국 Steam 상점 링크를 제공한다.

- 게임 모집 또는 내 약속의 한 항목을 고정된 정보 순서로 보여 준다.
- 표시 모델 예시: `game`, `periodOrConfirmedTime`, `participantCount`, `desiredMinimum`, `playDuration`, `host`, `recruitmentStatus`, `scheduleStatus`, `nextAction`.
- 의미 있는 형태는 목록용 `summary`, 상세 상단용 `hero`, 확정 후 충원용 `replacement`다.
- `replacement`는 확정 시간과 빈자리 수를 보이며, 새 사람에게만 “이 시간에 참가” 행동을 노출한다.
- 긴 게임명·커버 이미지 없음·정원 미달·정원 도달·취소 상태를 견딘다.
- 카드 전체 클릭과 내부 행동 버튼의 경쟁을 피하고, 상태 라벨은 문구로 읽힌다.

### PartyStatusPair

- 서버의 모집 상태와 일정 상태를 독립된 두 라벨로 보여 주며, 별도 모집 표시 상태를 저장하지 않는다.
- props 개념: `recruitmentStatus`(`open`/`closed`), `scheduleStatus`, `context`(목록/상세)이며, 위 공통 매핑으로 라벨을 계산한다.
- 예: “추가 모집 · 일정 확정”, “모집 마감 · 시간 입력 중”을 같은 순서로 표현한다.
- 취소 상태는 다음 행동이 중단됨을 문구로 드러내고 색만으로 경고하지 않는다.

### ScheduleSummary

- 사용자가 동의하거나 참가할 대상인 일정 사실을 한눈에 확인시키는 읽기 전용 요약이다.
- props 개념: `date`, `weekday`, `startAt`, `endAt`, `playDuration`, `proposalVersion`, `isCurrent`.
- 잠정 동의에서는 게임명·날짜·시작/종료·플레이 시간을 빠짐없이 함께 표시한다.
- 최신 제안이 아니면 동의 행동 대신 변경 안내와 최신 일정으로 이동하는 링크를 제공한다.
- 실제 공통 일정 사실은 `src/components/scheduling/proposal-ui.tsx`의 `ScheduleTimeFacts`가 시작·종료 날짜/요일/시각과 한국 시간·플레이 시간을 표시한다. 잠정 응답의 `ProposalScheduleSummary`는 여기에 응답 기한을 더하고, 확정 빈자리 상세는 같은 사실 컴포넌트를 사용한다. 자정을 넘으면 종료 날짜도 생략하지 않는다.

### ParticipantStack

- 방장과 현재 참가자의 프로필을 압축해 보이고 전체 명단으로 갈 수 있게 한다.
- props 개념: `participants`, `hostId`, `maxVisible`, `viewerRole`.
- 방장을 텍스트로 식별하고, 프로필 대체 표시와 명단 접근 이름을 제공한다.
- 인원 수는 방장을 포함한 실제 현재 참가자 수를 `PartyCard`와 일치시킨다.

### ResponseProgress

- 시간 제출과 잠정 동의의 응답 현황을 별도 종류로 표현한다.
- props 개념: `kind`(availability/consent), `respondedCount`, `requiredCount`, `deadline`, `viewerResponse`.
- “제출 3/4명”, “동의 3/4명”처럼 분모와 종류를 글로 제공한다.
- 기한 초과와 미응답은 완료·동의·탈퇴처럼 해석하지 않고, 대기 또는 방장 조치를 표시한다.

### DeadlineNotice

- 응답 기한과 그에 따른 현재 안내를 문장으로 제공한다.
- props 개념: `deadline`, `status`(active/expired/extended), `actionHint`.
- 만료 시 자동 승인되지 않음을 알리고, 방장에게만 연장·취소 가능한 작업을 연결한다.
- 시간대는 서비스의 한국 시간 표기 정책을 따른다.

### TaskCard

- 홈에서 사용자가 지금 처리할 한 요청을 요약한다.
- props 개념: `taskType`, `party`, `deadline`, `priority`, `destination`.
- 여러 요청은 기한 가까운 순으로 모두 노출하며 하나만 대표로 숨기지 않는다.
- 시간 미제출, 잠정 동의, Discord 설정 완료처럼 과업 종류마다 다른 목적지를 사용한다.

### ActionBar

- 화면 맥락의 주 행동과 보조 행동을 배치하되 권한 결정을 자체적으로 하지 않는다.
- props 개념: `primaryAction`, `secondaryActions`, `placement`(inline/sticky), `availability`.
- 모바일 고정형은 안전 영역·키보드·마지막 입력을 가리지 않아야 한다.
- 비활성화 이유는 설명으로 제공한다. 생성·참가 전 테스트 DM 미완료면 설정 완료 흐름으로 보낸다.
- 방장 관리 행동은 일반 참가자 행동과 분리하며, 양도 요청은 수락 대기 상태를 표시한다.

## 계층 3: 캘린더 어댑터

FullCalendar 등 캘린더 구현을 제품 조합에서 격리한다. 이 계층은 시간 선택 UI를 표시하지만 유효성·공통 시간 계산의 권위자가 아니다.

### 확정 일정 캘린더

- 서버와 첫 클라이언트 렌더는 같은 높이의 `role="status"` 준비 안내를 사용하고, 달력이 준비될 때까지 `aria-busy`로 상태를 알린다. 현재 날짜 표시의 서버·브라우저 차이로 페이지 전체를 재생성하지 않는다.
- 준비 후 모바일/데스크톱 기본 보기와 기간을 적용하며 월/주/목록 전환·기간 이동·일정 상세 이동은 유지한다. 보기 전환 버튼은 가로·세로 44px 이상이다.
- 데이터 로딩/조회 실패는 달력 초기 준비와 구분하고 기존 재시도 흐름을 유지한다.

### AvailabilityEditor

- 서버와 첫 클라이언트 렌더에는 같은 높이의 `role="status"` 준비 안내를 둔다. 달력은 mount 후 표시하고, 직접 입력·범례·현재 구간과 초안 상태는 유지한다. 서로 다른 서버/브라우저 날짜 포맷으로 페이지 전체를 재생성하지 않아야 한다.

- 30분 단위의 내 가능 시간을 작성·수정·삭제하고 초안과 제출본을 구분한다.
- props 개념: `period`, `slotMinutes`, `draftRanges`, `submittedRanges`, `editable`, `onDraftChange`, `onSubmit`.
- 모바일 일별 기본/주별 전환, PC 주별 기본을 지원한다. 라이브러리 자체 이전·다음·오늘·일/주 버튼도 가로·세로 44px 이상이며 작은 화면에서 줄바꿈해 가림 없이 조작할 수 있어야 한다. 전용 `headerToolbarClass`로 툴바에만 크기를 적용하고, 기존 36px 버튼 대비 늘어난 8px를 FullCalendar `height`에 반영해 시간표 영역을 유지한다(528px). 달력 전체 button을 덮어쓰거나 사후 CSS 높이 변경에 의존하지 않는다.
- 드래그 외에 “시간 추가” 폼으로 같은 조작을 제공하며 키보드와 터치로 사용할 수 있어야 한다.
- 저장 실패 시 초안을 보존하고, 만료·교체된 요청이면 제출 대신 최신 요청 안내를 보인다.
- 편집 값·저장 초안·마지막 제출본을 구분한다. 공통 시간은 마지막 제출본 기준임을 알리고 내 구간 위에서도 읽기 전용 공통 표시를 볼 수 있게 한다.

### TimeRangeField

- 시작·종료를 입력해 하나의 가능 시간 범위를 추가하거나 수정하는 대체 입력 수단이다.
- props 개념: `value`, `min`, `max`, `stepMinutes`, `onChange`, `validationMessage`.
- 범위 밖, 종료가 시작보다 이른 값, 30분 단위 위반을 명확히 안내한다.
- 캘린더 드래그와 같은 초안 모델을 사용해 두 입력 방식이 충돌하지 않게 한다.
- 시작 날짜와 시작·종료 시각을 입력한다. 당일/다음 날/다른 종료 날짜로 자정을 넘거나 여러 날인 범위를 명시하고 긴 가능 시간을 보존한다. 실제 구현은 `TimeRangePicker`이며 빈 구간 제출은 가능한 시간 없음의 명시적 응답으로 확인한다.

### AvailabilityLegend

- 캘린더 색·모양의 의미를 사람이 읽는 문구로 설명한다.
- props 개념: `items`(내 가능 시간/제출됨/전원 가능 후보 등), `context`.
- 편집 가능한 내 구간과 읽기 전용 공통 후보를 구별하며 색 단독 범례가 되지 않는다.
- 실제 노출 항목만 설명하고, 화면마다 임의로 다른 의미를 재사용하지 않는다.

### CommonWindowList

- 서버가 계산·검증한 연속 공통 가능 구간을 캘린더 밖의 목록으로 제공한다.
- props 개념: `windows`, `requiredDuration`, `selection`, `onSelect`, `canPropose`.
- 후보 없음이면 필요한 연속 시간이 없다는 원인과 방장의 기간 변경 경로를 표시한다.
- 방장에게만 제안 선택 행동을 제공하고, 제안 제출은 선택한 후보와 현재 요청 식별자를 전달한다.
- T08에서는 후보를 선택해 달력의 해당 시간을 확인한다. 제안 실행은 T09에서 추가하며 아직 없는 기능을 활성 행동으로 표시하지 않는다.

## 표시 모델과 작업 경계

- 조합 컴포넌트는 `PartyViewModel`, `ResponseViewModel`, `ProposalViewModel`처럼 화면에 필요한 값만 받는다.
- 서버는 현재 사용자 역할, 참여 가능 여부, Discord 준비 상태, 제안 최신성, 응답 기한을 판정한다.
- 클라이언트는 서버가 허용한 command descriptor를 `ActionBar` 등에 표시할 수 있지만 권한을 재구현하지 않는다.
- 최종 확정 후 충원용 참가 명령은 새 참가자의 확정 시간 동의만 기록하며 기존 roster의 동의를 초기화하지 않는다.
- 방장 양도 수락 명령은 요청 id와 현재 참가 자격을 서버가 다시 확인한다.

## 재사용·변경 흐름

1. 새 화면은 먼저 이 카탈로그의 조합으로 정보·상태·행동을 배열한다.
2. 화면 전용 차이가 생기면 기본 UI → 기존 제품 조합의 variant → 새 제품 조합 순으로 검토한다.
3. 상태 전이 또는 권한 차이는 컴포넌트 flag 추가가 아니라 표시 모델과 command 계약으로 명시한다.
4. 시각 변경은 먼저 `DESIGN.md`의 토큰·정책을 갱신하고 Stitch 시안과 구현을 함께 대조한다.
5. 새 조합을 추가하면 책임, 상태, 접근성, 표시 모델, 세 핵심 화면의 영향 범위를 이 문서에 기록한다.

## 세 핵심 시안 수용 기준

- 모집 홈: `TaskCard`, `PartyCard`, `PartyStatusPair`, `ResponseProgress`로 기한순 요청과 상태 쌍을 보여 준다.
- 모집 홈: 확정 후 충원은 확정 시간·빈자리·새 참가자 전용 행동을 표현하고 기존 참가자 재동의를 암시하지 않는다.
- 시간 입력: `AvailabilityEditor`, `TimeRangeField`, `AvailabilityLegend`, `DeadlineNotice`가 초안·제출·오류·만료를 구별한다.
- 시간 입력: 드래그 없이도 30분 구간을 만들고 수정·삭제할 수 있으며, 제출 실패 후 초안이 남는다.
- 잠정 동의: `ScheduleSummary`, `ResponseProgress`, `ActionBar`가 현재 proposal의 일정과 동의/거절을 명확히 보여 준다.
- 잠정 동의: 이전 proposal 또는 만료된 응답은 동의로 처리되지 않고 최신 화면으로 유도된다.
- 세 시안 모두 상태는 색과 문구를 함께 쓰고, 키보드 포커스·화면 읽기 안내·작은 화면 동작을 검토한다.

## 완성형 웹 수용 기준

[표면별 기능 계약](../surfaces.md)의 웹 필수 흐름 전체를 공통 요소로 구성한다. Discord 버튼을 제공해도 웹의 동일 행동을 제거하지 않는다. 설정 프로필은 Discord 단일 신원이며 계정 연결/재연결 UI는 두지 않는다. 기능별 로딩·빈 상태·오류·만료·권한 거부·초안 복구를 같은 의미의 상태로 제공하고 W01에서 실제 브라우저 근거를 모은다.

가능 시간 입력의 제출 제어는 연속 플레이 시간 검증을 포함한다. 짧은 구간만 있으면 필요한 분 수를 오류 안내로 표시하고 제출을 비활성화하되 초안 저장은 유지한다. 빈 구간의 명시적 ‘가능한 시간 없음’ 확인 대화상자는 유지한다.

## Soft Club 시각 계약 (#55)

AppShell은 같은 실제 탐색/계정 조작을 유지하면서 브랜드·탐색·계정 영역을 정렬한다. 장식 아이콘은 공통 Icon으로 모으고 aria-hidden 처리한다. Card/Button/Field/Badge의 색·모서리·간격은 DESIGN.md 토큰을 사용한다. PartyCard는 제목/상태, 메타 정보, 방장/보기 행동의 세 묶음으로 정렬하고 이름은 잘라 숨기지 않는다. 긴 폼/설정은 읽기 폭을 제한하며 모바일에는 한 열로 재배치한다. 공통 spacing 규칙과 고정 행동 영역의 안전 여백을 모든 경로에 적용한다.

### Night Club 테마 변경
공통 구조·여백은 유지하고 DESIGN.md의 어두운 표면과 밝은 텍스트 토큰을 사용한다. GameCover는 가로 커버 비율을 보존하며 성공/누락/실패가 같은 공간을 사용한다. 계정 표시 이름은 생략 없이 줄바꿈한다. 달력과 native input도 어두운 색 체계를 따른다.

## 공통 입력 조합 (#61)

`src/components/inputs/`가 날짜·시간·기간·기한·인원·플레이 시간 입력을 소유한다. 페이지는 값과 오류, disabled, 콜백을 전달하고 서버/권한 검증을 계속 소유한다. 기존 Field/Button과 시각 토큰을 재사용한다.

| 구성 | 책임과 상태 |
| --- | --- |
| DatePicker | ko-KR Gregorian 날짜 세그먼트·달력, 비어 있음/부분 입력/오류/disabled, 포커스 복귀 |
| TimePicker | 30분 목록과 직접 HH:mm 입력, 키보드 선택, 후보가 없어도 오류를 숨기지 않음 |
| DateTimePicker | KST 날짜+시각 조합, 브라우저 시간대에 의존하지 않는 문자열 |
| PeriodPicker | 이번/다음 주·달, 임의 날짜의 월요일 정규화, 연도 이동+월 격자 |
| TimeRangePicker | 하나의 시작 날짜와 시작/종료, 당일/다음 날/다른 종료 날짜, 넓은 범위 보존 |
| ParticipantCountField | ±1과 직접 숫자 입력, 최소·최대 오류 연결 |
| DurationPicker | 60/90/120/180분 프리셋과30분 단위 직접 입력 |
| DeadlinePicker | 클릭 시점 기준12/24/48시간 후와 정확한 날짜·시간, 화면별 상한 검증 |

AvailabilityEditor의 직접 입력은 TimeRangePicker로 조합하고 같은 초안을 편집한다. 모바일은 모집 기간 안의 날짜로 바로 이동할 수 있다. 제안은 공통 구간 안에서 필요한 플레이 길이를 확보하는 시작만 목록에 넣는다. 게임 검색은 입력 후 자동 검색과 명시 검색 버튼을 함께 제공한다. 한글 조합 중에는 요청하지 않으며 빈 검색어에는 캐시된 인기 게임을 표시한다. 한글명·원래 이름을 함께 식별하고, 조회 중/없음/오류와 오래된 응답 폐기, 키보드 선택을 지원한다. 선택·닫기 후 늦은 응답으로 결과를 다시 열지 않는다. 입력값의 단순 변경은 서버 제출이나 알림 전송을 하지 않는다.

## 미정 모집 입력 (#64)

- `TextareaField` (`src/components/ui/textarea-field.tsx`): label·hint·error·disabled·controlled value·글자수 설명을 기존 Field 토큰으로 제공한다. 사용자 텍스트를 HTML로 렌더링하지 않는다.
- `SetPeriodDialog` (`src/components/parties/set-period-dialog.tsx`): 기존 Dialog/PeriodPicker로 주·월 입력 범위를 지정한다. 열린 모집은 저장, 마감 모집은 조율 시작의 영향을 안내한다. 처리 중 중복 행동을 막고 오류 시 입력·재시도 식별자를 보존한다.
- PartyCard 설명은 두 줄 요약, 상세 설명은 원래 줄바꿈을 보존한다. 미정 기간은 `일정 미정`, 마감 대기는 `기간 지정 대기`로 표현한다.
