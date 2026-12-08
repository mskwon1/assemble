# Design

## Source of truth

웹과 Discord에서 상태와 동작은 “저장했습니다”, “모집이 마감되었습니다”처럼 존댓말로 안내한다. 결정을 확인할 때는 “취소하시겠습니까?”처럼 묻고, 버튼에는 “취소”, “달력 열기”처럼 짧은 행동 이름을 쓴다. 모집 주 선택기에서는 날짜 구분자의 간격을 좁히고, 44px 이상의 조작 영역 중앙에 선형 화살표를 표시한다.

Status: Active design contract; the Discord-inspired dark and light palettes share semantic roles. Version: 0.6. Date: 2026-12-08.

사용자 선택: Discord를 연상시키는 어두운 일정 도구, 게임 커버와 Discord 프로필 활용, 모바일 우선, Stitch 시안, 반복 UI 공통화. 2026-11-16 추가 요청은 더 부드럽고 귀여운 느낌과 일관된 여백이며, 밝은 초안 확인 후 어두운 계열로 변경하고 미리보기 승인 없이 구현하도록 지시했다. 웹과 Discord에 표시하는 서비스 이름은 **어셈블**다.

이 문서가 디자인 결정의 기준이다. [제품 요구사항](docs/requirements.md)과 [개발 아키텍처](docs/architecture.md)는 동작과 서버 규칙의 기준이다. [공통 컴포넌트 명세](docs/design/components.md)는 이 문서를 구체적인 조합·상태로 연결한다. T02의 기본 React 컴포넌트는 구현됐고, 제품 전체 화면은 이후 작업에서 완성한다.

`design/tokens.css`와 `.stitch/DESIGN.md`는 이 문서에서 생성한다. 두 파일은 직접 수정하지 않는다. `python3 scripts/sync_design.py`로 갱신하고 `python3 scripts/sync_design.py --check`로 불일치를 검사한다. Stitch 원본 HTML은 시각 참고 자료이며 제품 컴포넌트의 원본이 아니다.

## Brand

친구 사이에서 편하게 쓰는 일정 도구다. 명확한 시간·인원·응답 상태가 신뢰의 근거다. 게임 커버와 프로필이 개성을 만들고, 기본 UI는 차콜 바탕과 한 단계 밝은 카드, 블루 바이올렛 주색과 민트·앰버 상태색, 둥근 표면으로 친근하게 구성한다. 작은 게임 심볼과 둥근 상태 배지로 개성을 더하되 장식이 시간/행동보다 앞서지 않게 한다. 과도한 네온, 장식용 차트, 긴 홍보 배너, 화면마다 달라지는 카드·버튼 스타일은 사용하지 않는다. 실제 친구 개인정보 대신 가상 프로필을 시안에 사용한다.

## Product goals

- 링크를 열면 사용자가 다음 행동과 기한을 이해한다.
- 모집, 시간 입력, 전원 동의, 확정, 빈자리 충원을 구분한다.
- 휴대폰에서 30분 구간을 입력하고 수정·제출할 수 있다.
- 화면이 늘어나도 동일한 용어·상태·조작·시각 토큰을 재사용한다.

첫 버전은 관리자 초대 회원만 이용한다. 외부 공개 커뮤니티, 자체 채팅, Steam 보유 게임 조회, 실시간 게임 상태는 범위에 포함하지 않는다.

성공 판단: 사용성 확인에서 사용자가 현재 일정과 자기 응답 상태를 설명하고, 도움 없이 가능 시간 제출·동의·거절을 마친다. 아직 사용성 시험을 수행하지 않았으며 완료율을 주장하지 않는다.

## Complete web experience

웹에서 초대/가입·수신 설정·관리자 초대 관리·모집/참가·시간 입력/제안/동의·캘린더·재모집/충원·일정 변경·방장 양도를 모두 완결한다. Discord 명령을 쓰도록 유도하는 비활성 버튼으로 웹 기능을 대신하지 않는다. 표면별 범위와 상세 품질 기준은 [surfaces.md](docs/surfaces.md), 종합 검증은 W01이 소유한다.

각 기능은 성공 화면과 함께 로딩·빈 결과·실패·만료·이전 제안·권한 거부·재시도를 설계한다. 모바일/PC·키보드·직접 시간 입력, 저장 실패 후 초안 보존과 명확한 다음 행동을 검증한다. T02 기본 요소 구현과 전체 제품 완성은 구분한다.

## Personas and jobs

참가자는 단톡·DM 링크로 들어와 참가하거나 요청에 응답한다. 방장은 모집을 만들고 마감·시간 제안·양도를 진행한다. 관리자는 친구 초대와 접근 권한을 관리한다. PC에서 모집을 탐색하고 휴대폰에서 짧게 응답하는 상황을 모두 고려한다.

## Information architecture

모바일에서 브랜드는 회원 홈으로 연결하고 주요 탐색은 `모집 / 게임 / 캘린더`로 구성한다. 내 약속 전체는 홈과 프로필에서 연다. 프로필·Discord 설정은 상단 프로필, 초대 관리는 관리자 메뉴에 둔다. '모집 만들기'는 모집 상단에 표시한다.

| 경로 초안 | 화면 | 정보 우선순위 |
| --- | --- | --- |
| `/` | 회원 홈 | 내 응답 요청 → 내 약속 미리보기 → 열린 모집 미리보기 |
| `/parties` | 모집 | 선택한 서버의 열린 모집 전체. 홈과 같은 모집 카드를 사용한다. |
| `/me/parties` | 내 약속 | 응답 필요 → 조율 중 → 확정·이전 약속 |
| `/parties/:eventId/edit` | 모집 수정 | 방장이 조율 전 열린 모집의 기존 값을 확인하고 변경 저장 |
| `/parties/new` | 모집 만들기 | 게임 → 미정/일·주·월 기간 → 희망 최소/최대 → 연속 플레이 시간 → 선택 설명 |
| `/parties/$partyId` | 약속 상세 | 게임·일정 → 모집/일정 상태 → 내 행동 → 참가자·관리 |
| `/parties/$partyId/availability` | 시간 입력 | 기간·기한·필요 시간 → 내 구간 → 제출 |
| `/parties/$partyId/proposals/$proposalId` | 잠정 일정 응답 | 정확한 시간 → 동의 진행 → 동의·거절 |
| `/calendar` | 공용 캘린더 | 최종 확정 일정의 월·주·목록 보기 |
| `/settings` | 내 설정 | Discord 표시 프로필·수신 동의/철회·수신 테스트 |
| `/guide` | 이용 가이드 | 역할별 조율 흐름도와 단계별 실제 화면을 표시한다. 홈, 내 설정, Discord 도움말에서 진입하고 예외는 질문별로 펼친다. |
| `/invite/$token` | 초대 가입 | 초대 확인 → Discord 로그인 → 회원 활성화 |

경로는 구현 전 계약 초안이다. 지난 제안 링크는 현재 제안으로 안내하며 이전 제안에 동의를 받지 않는다. 초대 링크 원문은 로그·분석·공유 이미지에 노출하지 않는다.

## Design principles

1. 현재 사용자에게 필요한 주 행동을 분명하게 한다. 거절·취소도 찾을 수 있게 한다.
2. 모집 여부와 일정 단계를 독립적으로 표시한다. `추가 모집 · 일정 확정`이 유효하다.
3. 시간은 날짜·요일·시작·종료·한국 시간 기준으로 표현한다. 날짜만 보고 동의시키지 않는다.
4. 초안, 제출, 동의, 최종 확정을 구분한다. 색칠이나 버튼 클릭만으로 저장 성공을 표시하지 않는다.
5. 같은 의미는 같은 토큰·컴포넌트·문구로 표현한다. 외형만 비슷하고 의미가 다른 것까지 하나의 큰 컴포넌트로 합치지 않는다.
6. 디자인이 필요한 동작을 드러내도록 하고, DB·OAuth·작업 큐 같은 내부 구조는 제품 화면에 노출하지 않는다.

## Visual language

아래 구간은 Stitch용 디자인 설명의 원본이기도 하다. 색·서체·형태 변경은 여기서 시작한다. 아래 구조화 값은 CSS와 Stitch 메타데이터에 함께 반영하며, 이어지는 설명은 적용 이유와 사용 규칙을 정한다.

<!-- tokens:theme -->
```json
{
  "name": "Game Plans Night Club",
  "typography": {
    "page-title": {
      "fontFamily": "Noto Sans KR",
      "fontSize": "32px",
      "fontWeight": "700",
      "lineHeight": "44px"
    },
    "section-title": {
      "fontFamily": "Noto Sans KR",
      "fontSize": "20px",
      "fontWeight": "700",
      "lineHeight": "28px"
    },
    "body": {
      "fontFamily": "Noto Sans KR",
      "fontSize": "16px",
      "fontWeight": "400",
      "lineHeight": "24px"
    },
    "support": {
      "fontFamily": "Noto Sans KR",
      "fontSize": "14px",
      "fontWeight": "400",
      "lineHeight": "20px"
    },
    "label": {
      "fontFamily": "Noto Sans KR",
      "fontSize": "12px",
      "fontWeight": "500",
      "lineHeight": "18px"
    }
  },
  "rounded": {
    "control": "14px",
    "card": "24px",
    "overlay": "28px",
    "full": "9999px"
  },
  "spacing": {
    "unit": "4px",
    "small": "8px",
    "medium": "12px",
    "compact": "16px",
    "gutter-mobile": "20px",
    "card": "24px",
    "section": "32px",
    "large": "48px",
    "xlarge": "64px"
  },
  "sizes": {
    "control": "48px",
    "touch-min": "44px",
    "content-max": "1120px"
  }
}
```
<!-- tokens:theme:end -->

<!-- stitch:begin -->
### 1. Visual Theme & Atmosphere

A cozy, softly playful Korean-first scheduling space for invited gaming friends, inspired by Discord dark surfaces. Charcoal canvas, slightly lighter cards, blue-violet primary actions, mint and amber status accents, generously rounded cards, quiet borders, and small friendly game symbols. Clear readable hierarchy and compact game art. No large marketing hero, glass effects, gradients, invented metrics or decorative controls. Use fictional profiles in mockups. Service name: 어셈블.

### 2. Color Palette & Roles

기본 다크 테마와 선택형 라이트 테마를 제공한다. 라이트는 밝은 회색 페이지에 흰 카드, 짙은 회색 글자와 블루 바이올렛 주 동작을 사용한다. 회원은 프로필 메뉴, 비회원은 초대·로그인 화면에서 변경한다. 브라우저가 저장한 선택을 서버에서 첫 화면에 적용한다. [Discord 화면 설정](https://support.discord.com/hc/en-us/articles/207260127)

<!-- tokens:colors -->
| CSS token | Dark | Light | Role |
| --- | --- | --- | --- |
| background | #1E1F22 | #F2F3F5 | Charcoal page canvas |
| surface | #2B2D31 | #FFFFFF | Cards, fields and calendar |
| surface-muted | #35373C | #E8EBF0 | Secondary surfaces and quiet controls |
| foreground | #F2F3F5 | #24262C | Main Korean text and headings |
| muted-foreground | #B5BAC1 | #4E5562 | Supporting readable text |
| border | #41434A | #CFD3DB | Decorative dividers and card edges |
| control-border | #80848E | #747B89 | Visible input and control boundaries |
| primary | #5966F3 | #4752C4 | Primary actions |
| primary-hover | #4752C4 | #39429E | Primary hover and pressed emphasis |
| primary-foreground | #FFFFFF | #FFFFFF | Text on primary actions |
| selection | #353965 | #E2E5FF | Personal availability block fill |
| selection-foreground | #C9CEFF | #353E96 | Personal availability text, links and focus |
| success | #8BD9AB | #166347 | Confirmed and common-window text |
| success-soft | #223D32 | #DDF3E8 | Confirmed and common-window fill |
| warning | #F4C781 | #784600 | Pending response or deadline text |
| warning-soft | #493823 | #FFF0CD | Pending response surface |
| destructive | #F4A1AE | #A42843 | Cancellation or submission failure text and button fill |
| destructive-soft | #4A2933 | #FCE6EB | Failure surface |
| destructive-foreground | #251419 | #FFFFFF | Text on destructive actions |
<!-- tokens:colors:end -->

Status colors always accompany literal labels. Selection means an editable personal draft; common availability is a computed read-only highlight. Confirmation requires text, not green alone. Do not place muted text on a colored fill without checking contrast.

### 3. Typography Rules

Use Noto Sans KR for Korean and Latin, with system sans-serif fallbacks. Page title 32px/44px weight 700 (28px/36px on small screens); section title 20px/28px weight 700; body and controls 16px/24px weight 400 or 500; support text 14px/20px; labels 12px/18px only for secondary badges. Numeric times use tabular figures. Do not shrink primary content to fit long game names.

### 4. Component Stylings

Buttons have 14px rounded corners, 48px normal height, 44px compact touch target, and one leading icon at most. Primary uses primary/primary-foreground; secondary is outlined; destructive uses destructive/destructive-foreground and is reserved for actual cancellation. Native inputs use color-scheme: dark; focus uses the light selection-foreground token. Pending, disabled and loading must remain distinct.

Cards use surface against a darker canvas, 24px corners, 24px internal space (20px on mobile), a quiet border and a restrained dark shadow. Sheets/dialogs use 28px corners and a soft shadow. Inputs have persistent labels, 48px height, control-border, and visible focus. Badges are compact pills with a readable status label. Avatar groups include names in expanded detail. Use a consistent outline icon family and text on essential actions.

Reusable product pieces: PartyCard, PartyStatusPair, ScheduleSummary, ParticipantStack, ResponseProgress, DeadlineNotice, TaskCard, ActionBar. Keep their structure and status labels consistent on every screen.

### 5. Layout Principles

Use a 4px rhythm: 4/8/12/16/20/24/32/48/64px. Related items use 8px, small groups 12px, fields 16px, card padding/gaps 24px, sections 32px and desktop page edges 48px. Mobile gutters and card padding are 20px; mobile card gaps 16px. Start from 390px mobile width and support 360–430px without horizontal page scrolling. Desktop content max-width 1120px; use a narrower 720–800px reading width for single forms/settings/long detail flows instead of stretching controls across the page. Recruitment uses two balanced columns when space permits. Content pages use one top bar with the brand, three labeled navigation icons and a profile disclosure. Focused input and approval pages pair a back link with the profile disclosure and reserve the bottom action area for the task. Reserve space for sticky actions and device safe areas. Motion is brief and optional; reduced-motion disables movement.
<!-- stitch:end -->


### Soft Club layout contract — 2026-11-16

공통 여백은 `unit` 4, `small` 8, `medium` 12, `compact` 16, `gutter-mobile` 20, `card` 24, `section` 32, `large` 48, `xlarge` 64px다. 본문 p/목록의 기본 margin을 명시해 grid gap과 브라우저 기본 margin이 겹치지 않게 한다. 카드 속 정보/구분선/하단 행동은 동일한 간격을 사용한다. 아이콘 stroke·border·FullCalendar 내부 좌표는 geometry 예외다.

AppShell은 상단 한 줄에 브랜드, 모집·게임·캘린더, 프로필 사진을 둔다. 프로필 드롭다운에서 서버·내 약속·설정·권한별 관리·로그아웃을 제공한다. 집중 화면은 복귀 링크와 프로필을 같은 행에 두고 하단 행동 영역에 안전 여백을 예약한다. 모집 카드의 이미지/제목/상태는 상단, 기간·플레이 시간·참여 인원은 중간, 방장/열기 행동은 하단에 배치한다. 미구현 일정 패널이나 작동하지 않는 필터는 장식으로 추가하지 않는다.

## Components

전체 명세는 [공통 컴포넌트](docs/design/components.md)에 둔다. 기본 UI와 기능별 조합은 실제 React에 구현돼 있다. 시안은 별도 참조이며 시각 개선 완료 여부는 #55 검증 기록을 따른다.

| 계층 | 책임 | 구현 위치 |
| --- | --- | --- |
| 기본 UI | Button, Input, Field, Badge, Avatar, Dialog/Sheet, Tabs, Skeleton, Alert | `src/components/ui/` |
| 제품 공통 UI | 모집 카드, 상태 쌍, 일정 요약, 참가자, 응답 진행, 기한, 행동 영역 | `src/components/parties/` |
| 캘린더 연결 | AvailabilityEditor, TimeRangeField, AvailabilityLegend, CommonWeek | `src/components/scheduling/` |
| 페이지 조합 | 데이터 로딩과 현재 상태에 맞는 컴포넌트 조합 | `src/routes/` |

기본 UI는 T02에서 검증한 로컬 Button/Field/Card/Badge/Avatar/Dialog와 프로젝트 토큰을 재사용한다. 제품 공통 UI가 원시 데이터나 서버 권한을 결정하지 않도록 한다. React props는 표시 데이터와 동작 콜백으로 구성하고, 불가능한 상태를 만드는 여러 boolean 대신 의미 있는 variant를 사용한다. 같은 상태 문구와 표시 매핑은 한 모듈이 소유한다.

FullCalendar의 스타일은 scheduling 계층의 토큰 연결 파일 한 곳에서 관리한다. 페이지마다 라이브러리 CSS를 덮어쓰거나 자체 칸·버튼을 복제하지 않는다. 시안의 캘린더는 FullCalendar로 구현할 수 있는 일·주 시간표 모양을 기준으로 한다. 가능 시간 달력과 확정 일정 달력은 서버와 첫 클라이언트 화면에 동일한 높이의 읽을 수 있는 준비 안내를 표시하고, 클라이언트 준비 후 달력을 연결한다. 확정 일정의 기간 이동·월/주/목록 보기 전환은 초기화 뒤에도 동일한 선택 상태를 유지하며, 보기 버튼은 가로·세로 최소 44px을 확보한다. 확정 월간 보기는 월요일 시작의 균일한 행으로 표시한다. PC는 방장 사진과 게임 제목 두 건을 표시한다. 개별 모집은 월·주에서 누른 항목 옆에 요약을 띄운다. 월간 날짜와 초과 건수는 달력 옆에서 내용 높이만 차지하는 사이드바에서 확인한다. 주간의 겹친 일정은 건수로 묶어 모두 선택할 수 있고 제목은 한 줄로 표시한다. 모바일은 날짜와 건수를 눌러 하단 시트를 연다. 한 건이면 요약으로 바로 이동한다. 가능 시간 달력의 라이브러리 자체 이전·다음·오늘 버튼에도 같은 최소 크기를 적용한다. 기간·기한·직접 입력 폼은 유지해 달력 초기화가 페이지 전체의 의미나 초안을 바꾸지 않게 한다.

### Input interaction contract — 2026-11-17 (#61)

날짜는 한국어 그레고리력 세그먼트 입력과 달력 팝오버를 함께 제공한다. 모집 주는 날짜 하나를 고르면 월요일–일요일 범위를 보여주고, 월은 월 격자와 연도 이동으로 선택한다. 이번/다음 주·달 프리셋은 같은 값을 편집한다. 팝오버·시간 목록은 기존 surface/foreground/selection 토큰과 14px 컨트롤 모서리를 사용한다.

가능 시간은 날짜를 한 번 고르고 30분 시작·종료 목록 또는 직접 입력을 사용한다. 다음 날 종료는 문구와 선택 상태로 표시하며 다른 종료 날짜도 지원한다. 필요한 플레이 시간보다 긴 가능 시간을 줄이지 않는다. 제안은 플레이 종료까지 들어가는 시작 후보를 제공하고 종료를 계산해 보여준다.

인원은 증감 버튼과 직접 입력, 플레이 시간은 1·2·3·4시간 프리셋과 정수 시간 직접 입력을 제공한다. 기한은 12/24/48시간 후 버튼과 정확한 한국 시각을 함께 보여준다. 프리셋 그룹은 작은 화면에서 줄바꿈하고 입력 컨트롤은 48px, 조작 영역은 최소44px, 텍스트 입력은16px을 지킨다. 날짜 팝오버는 모바일에서 화면 안에 맞추고 native dialog 안에서 열린 팝오버도 조작할 수 있어야 한다. Escape와 포커스 복귀를 제공한다. 검색 결과는 방향키/Enter로 선택하며 IME 조합 Enter를 선택으로 처리하지 않는다.

## Accessibility

목표는 일반 텍스트 대비 4.5:1 이상, 중요 조작 경계·포커스 대비 3:1 이상이다. 장식용 border는 입력 식별 수단으로 사용하지 않는다. 색 외 문구·아이콘, 명확한 입력 label, 보이는 키보드 포커스, 오류와 필드 연결, 적절한 상태 안내를 제공한다. 현재 토큰 대비 계산은 디자인 검사이고 실제 접근성 적합성의 증명은 아니다.

드래그 외에 시작·종료 시간 폼과 수정·삭제 버튼을 제공한다. 모바일 조작 면적은 최소 44px를 기본으로 한다. 모달은 포커스 이동·복귀를 갖추고, 모션 줄이기 설정을 존중한다. 게임 커버는 인접 제목과 중복 읽기를 피하고, 의미 있는 프로필·상태에는 텍스트 대안을 둔다.

## Responsive behavior

- 360–430px: 한 열, 20px 여백, 주간 칠하기 기본, 문구 줄바꿈 허용.
- 768px 전후: 콘텐츠가 충분할 때만 카드 두 열 또는 보조 정보 영역을 사용한다.
- 1024px 이상: 최대 1120px 콘텐츠, 폼·설정은 720–800px 읽기 폭, 모집은 두 열, 주간 시간표 기본.
- 확대·큰 글자에서는 콘텐츠를 줄이지 않고 다시 배치한다. hover만으로 제공하는 기능은 두지 않는다.

## Interaction states

| 상태 | 표현과 동작 |
| --- | --- |
| 로딩 | 자리 유지 skeleton, 중복 제출 방지, 읽을 수 있는 진행 안내 |
| 비어 있음 | 상황 설명과 모집 만들기/모집 보기 같은 다음 행동 |
| 편집 초안 | 선택한 구간 수와 '제출 전' 표시, 실패해도 초안 보존 |
| 제출 완료 | 서버 응답 후 '제출 완료', 내 시간 확인·수정 |
| 잠정 동의 | 날짜·시작/종료·게임 재확인, 동의와 거절 모두 제공 |
| 기한 지남 | 미응답 유지, 방장에게 연장·취소; 자동 동의로 표시하지 않음 |
| 이전 제안 | 새 제안을 표시하고 이전 시간의 동의 차단 |
| 정원 소진 | 최신 인원으로 갱신하고 참가 완료를 표시하지 않음 |
| 확정 후 충원 | 시간·기존 동의 유지, 새 사람에게만 '이 시간에 참가' |
| 전체 취소 | 종료 이유와 변경 불가 상태; 취소된 약속을 활성 목록에 섞지 않음 |
| DM 실패 | 수신 설정과 테스트 재시도; 약속 취소와 구분 |
| 느린 네트워크·오류 | 입력 유지, 재시도 가능 여부·저장 여부를 구체적으로 표시 |

방장은 인원·동의에 포함된다. 제안한 방장의 동의는 반영된 상태다. 방장 양도는 요청→대상 수락 후 변경하며, 미수락 상태에서 방장을 바꾸거나 방장 개인 탈퇴를 완료하지 않는다. 새 제안과 신규 참여는 서버에서 다시 검증한다.

## Content voice

친구들이 화면을 처음 봤을 때 무엇을 하면 되는지 알 수 있게 쓴다. 제목·버튼·입력 이름이 이미 알려주는 행동은 설명에서 되풀이하지 않는다. 입력 단위, 마감 시점, 누가 응답해야 하는지, 거절하거나 취소하면 어떻게 되는지는 그 결정을 내리는 곳에서 알려준다.

웹과 Discord에서 같은 행동에는 같은 이름을 쓴다. 오류가 나면 확인한 원인과 지금 할 수 있는 일을 안내한다. 버튼을 누르기 전에는 할 일을, 누른 뒤에는 실제 결과를 쓴다. 한국어 문구를 검토할 때는 [humanize-korean](https://github.com/epoko77-ai/im-not-ai)을 참고하고, 문장 삭제 여부는 주변 화면이나 메시지와 함께 판단한다.

짧고 친근한 한국어를 사용한다. 내부 용어 대신 '가능한 시간', '일정 동의', '시간이 정해졌어요', '방장 넘기기'를 쓴다. 제품의 상태 문구는 `시간 입력 중 / 일정 동의 중 / 일정 확정`을 기본으로 한다. 모집 배지는 서버의 모집 상태와 일정 단계에서 계산한다: `open` + 최종 확정이면 `추가 모집`, `open` + 그 밖의 활성 일정 단계면 `모집 중`, `closed`면 `모집 마감`이다. 표시 문구를 위한 별도 상태나 불리언은 저장하지 않는다. 모든 화면은 `PartyStatusPair`의 이 매핑을 공유한다.

`11월 7일(토) 21:00–23:00 · 2시간`처럼 날짜와 시간을 함께 쓴다. 응답 수는 `3/4명 제출`, 인원은 `3/4명 참여`처럼 목적을 적는다. '내 선택 시간'과 '전원 가능 시간'을 구별한다. 필요 이상으로 미응답자를 재촉하거나 실패를 사용자 탓으로 표현하지 않는다.

## Implementation constraints

TanStack Start(React), TypeScript, Tailwind CSS, 로컬 공통 UI, FullCalendar Standard를 기준으로 한다. 화면·컴포넌트는 서버 세션이나 방장 권한을 추측해 확정하지 않는다. 공통 데이터와 명령은 [아키텍처](docs/architecture.md)를 따른다.

Stitch에 전달하는 디자인 설명은 `.stitch/DESIGN.md`로 생성하고 동일한 프로젝트 디자인 시스템을 세 화면에 적용한다. 생성 프롬프트에는 레이아웃·콘텐츠·동작만 적고 테마 토큰을 중복 지시하지 않는다. Stitch가 만든 HTML을 화면마다 복사해 실제 앱을 만들지 않는다. 구현에서는 공통 컴포넌트로 재조합한다.

시안 1차 범위: 모집 홈, 가능 시간 입력, 잠정 일정 동의. 가상 인물·게임 예시를 쓰며 이미지 누락 대체 표현을 둔다. 시안은 참조 자료이고 실제 연결·알림·드래그·접근성 동작이 구현되었다는 뜻이 아니다.

## Maintenance

1. 기존 토큰과 컴포넌트의 사용처를 확인한다. 같은 의미의 UI가 있으면 재사용한다.
2. 의미·상태가 같은 반복은 공통 컴포넌트로 옮긴다. 페이지 특수 로직이나 일회성 배치를 억지로 일반화하지 않는다.
3. 토큰 변경은 이 문서, 컴포넌트 계약 변경은 components.md에서 먼저 기록한다. 생성 명령으로 CSS·Stitch 설명을 갱신한다.
4. 관련 화면과 상태를 함께 확인한다. 화면별 임의 색·모서리·문구 수정으로 해결하지 않는다.
5. Stitch 테마를 갱신하고 관련 시안에 적용한다. 프로젝트·디자인 시스템·스크린 ID, 소스 해시와 검토 결과를 `.stitch/metadata.json`에 남긴다.
6. 실제 구현이 생기면 대표 상태를 컴포넌트 예제로 남기고 디자인 변경 때 모바일·PC를 검증한다. 문서·토큰·컴포넌트·시안 간 차이는 알려진 차이로 기록한다.

## Open questions

- [x] 서비스 로고는 사용자가 제공한 손하트 여우 그림과 ‘어셈블’ 워드마크를 사용한다. 로그인과 탐색 헤더에서는 투명 배경의 전신 그림을 표시한다. 파비콘은 윙크하는 얼굴로 단순화하고, Discord 아이콘은 원형으로 잘라도 전신이 보이도록 여백을 둔다.
- [ ] 세 화면의 실제 시각 시안 검토: 사용자 및 구현 담당. 현재 테마 선택은 확정했지만 시안은 별도 검토 대상이다.
- [ ] Discord 내장 브라우저의 로그인 복귀·시간 선택 조작: 구현 담당, 실제 기기 검증 후 조정한다.

미확정 항목 때문에 초안 생성이나 공통 컴포넌트 정의를 중단하지 않는다.

시간 입력은 모든 기기에서 같은 날짜별 칠하기로 시작한다. 30분 칸 높이는 마우스에서 24px, 주 입력이 터치인 기기에서 34px다. 스와이프는 스크롤하고 길게 누른 뒤 드래그하면 칠한다. 날짜 헤더를 고정하고 정오부터 하루 전체를 위아래로 스크롤한다. 저녁에 이어지는 새벽은 같은 열에 두고 자정에 ‘다음 날 새벽’ 경계를 표시한다. 선택 요약은 실제 한국 날짜와 요일을 사용한다.

가능 시간 입력에서 비어 있지 않은 초안에 연속 플레이 시간 이상인 미래 구간이 없으면 필요한 분 수와 수정 방법을 안내하고 제출을 막는다. 초안 저장은 계속 가능하며 모든 구간을 지운 뒤 기존 확인 대화상자를 통해 ‘가능한 시간 없음’을 제출할 수 있다. 개별 제출 가능 여부와 전원 공통 후보 존재 여부는 구분해 안내한다.

## Undecided recruitment and description (#64)

모집 기간의 기본 선택은 미정이며 일·주·월을 선택하면 기간 선택기를 표시한다. 일 단위는 달력에서 날짜 하나를 고르며 시간표에도 그날 한 열만 표시한다. 미정 모집 기간 지정과 조율 중 기간 변경 모달은 모집 만들기와 같은 일·주·월 선택 카드를 사용한다. 넓은 화면에서는 세 장을 나란히, 모바일에서는 한 줄에 한 장씩 배치한다. 마감된 미정 모집에는 기간 지정 대기와 방장 전용 기간 정하기 행동을 보여준다. 기간 지정이 참가자의 가능 시간 입력 범위를 정한다는 점, 마감 상태에서는 전원 요청을 시작한다는 점을 확인 화면에서 설명한다. 모집 설명은 선택 textarea와 글자수·오류 안내를 공통 Field 토큰으로 구성한다. 목록은 두 줄 요약, 상세는 줄바꿈을 보존한 일반 텍스트로 표시하며 긴 문자열은 가로 넘침 없이 감싼다.
