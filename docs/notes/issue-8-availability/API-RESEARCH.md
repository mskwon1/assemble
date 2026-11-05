# FullCalendar Standard 구현 근거

2026-11-04 독립 researcher `runtime_stack_evidence`의 공식 문서 확인을 구현 계약으로 보존한다. 실제 모바일 조작이나 앱 통합 성공의 근거는 아니다.

- 당시 확인한 패키지 후보는 `@fullcalendar/react@7.1.3`, `temporal-polyfill@1.0.6`이다. T08 설치 시 registry와 실제 빌드로 재확인하고 lockfile을 고정한다.
- v7 React 패키지와 `/daygrid`, `/timegrid`, `/list`, `/interaction` subpath를 사용한다. v6의 별도 core/plugin 패키지나 Luxon 플러그인 구성과 섞지 않는다.
- Standard MIT의 일/주 TimeGrid, 선택·drag·resize와 배경 이벤트로 본인 입력과 공통 후보를 표현한다. 사람별 Resource/Timeline은 필요하지 않다.
- 이름 있는 `Asia/Seoul` 시간대를 사용하려면 v7의 Temporal polyfill 요구를 맞춘다. React 지원 범위는 17–19다.
- 선택의 end는 exclusive다. `startStr`/`endStr`의 offset이 포함된 시각을 UTC ISO로 정규화한다. offset 없는 벽시계를 UTC로 잘못 해석하지 않는다.
- select/drop/resize는 앱의 초안만 변경한다. eventChange가 함께 발생할 수 있으므로 두 callback에서 중복 저장하지 않는다. 공통 후보 배경은 읽기 전용이다.
- 작은 화면은 일 보기, 큰 화면은 주 보기가 기본이다. 직접 입력 폼을 동일한 초안 모델에 연결한다. 캘린더 drag만으로 제출·일정 확정하지 않는다.

근거: [React](https://fullcalendar.io/docs/react), [v7 전환](https://fullcalendar.io/docs/upgrading-from-v6), [Plugin 목록](https://fullcalendar.io/docs/plugin-index), [시간대](https://fullcalendar.io/docs/timeZone), [선택](https://fullcalendar.io/docs/select-callback), [이동](https://fullcalendar.io/docs/eventDrop), [변경](https://fullcalendar.io/docs/eventChange), [배경 이벤트](https://fullcalendar.io/docs/background-events).

## 2026-11-05 확인

독립 researcher `t08_calendar_reference`가 공식 문서와 registry 선언을 확인했다. 현재 설치 후보는 `@fullcalendar/react@7.1.4`, 필수 peer `temporal-polyfill ^1.0.7`이다. React/React DOM 17–19 범위에 프로젝트의 React 19.3.1이 포함된다. 아직 이 저장소의 설치·빌드 결과는 아니므로 lockfile과 실제 실행으로 확정한다.

v7 React SSR/StrictMode 지원을 전제로 실제 Start SSR·클라이언트 이동을 검사한다. select callback의 startStr/endStr를 사용하며 native Date.getHours로 한국 시간을 추측하지 않는다. 개인 foreground만 편집하고 공통 후보 background는 읽기 전용으로 둔다. touch longpress 기본 1000ms와 별개로 직접 입력 폼·수정/삭제 버튼을 유지한다. 기존 v6 CSS 선택자를 그대로 가정하지 않는다.

추가 근거: [30분 slot](https://fullcalendar.io/docs/slotDuration), [snap](https://fullcalendar.io/docs/snapDuration), [resize](https://fullcalendar.io/docs/eventResize), [touch](https://fullcalendar.io/docs/touch), [Start SSR](https://tanstack.com/start/latest/docs/framework/react/guide/selective-ssr).

같은 날 main이 인증 정보 없이 공식 npm registry의 정확한 버전 manifest를 직접 조회했다. [`@fullcalendar/react/7.1.4`](https://registry.npmjs.org/@fullcalendar/react/7.1.4)와 [`temporal-polyfill/1.0.7`](https://registry.npmjs.org/temporal-polyfill/1.0.7)는 모두 MIT이며 React/React DOM 17–19, temporal-polyfill `^1.0.7`, `/timegrid`와 `/interaction` exports를 확인했다. 설치 전 자료 확인으로 한정한다.

## 설치한 v7의 스타일·상호작용 경계

실제 설치 버전은 React 7.1.4와 temporal-polyfill 1.0.7이다. 초기 화면은 CSS가 빠져 날짜/시간이 평문으로 쌓였다. 별도 researcher `t08_calendar_css_evidence`가 설치 exports/types와 공식 [Stock Themes](https://fullcalendar.io/docs/stock-themes), [v7 전환](https://fullcalendar.io/docs/upgrading-from-v6)을 대조했다.

- `@fullcalendar/react/skeleton.css`, `/themes/classic/theme.css`, `/themes/classic/palette.css`와 `/themes/classic` plugin을 함께 적용한다. v7은 CSS를 자동 포함하지 않으며 v6 `.fc`·`.fc-*` 선택자를 가정하지 않는다. 프로젝트 토큰은 일정 계층의 어댑터에서 연결한다.
- 한국어 locale은 `@fullcalendar/react/locales/ko`다. 별도 `@fullcalendar/core` 의존성을 추가하지 않는다. toolbar 수정 API는 v7 `buttons`이며 제거된 `buttonText`를 사용하지 않는다. 설치된 types로 이 차이를 확인했다.
- `CalendarRef#getApi()`의 `changeView`는 mount 이후 화면 폭에 맞춘 일/주 기본 보기 변경에 사용한다. `initialView`만 바꾸면 현재 보기가 바뀌지 않는다. 공통 후보 선택은 `gotoDate`/`scrollToTime`으로 이동하며 사용자가 선택한 일/주 보기를 유지한다.
- 실제 select/drop/resize는 interaction plugin과 앱의 같은 로컬 draft를 사용한다. 선택 종료는 exclusive이며 offset 입력을 UTC로 정규화한다. invalid 이동/길이 조정은 callback의 revert를 사용한다. read-only 공통 표시가 개인 선택·이동을 가로채지 않아야 한다.
- 설치된 v7 event 속성은 `className`이다. 초기 `classNames`는 무시되어 공통 표시가 빠졌고 실제 브라우저 시험으로 재현했다. 이름 있는 앱 class와 내부 텍스트의 color 상속을 일정 CSS 한 곳에서 적용해 개인 보라색·공통 초록색을 구분한다. 겹친 공통 표시는 pointer-transparent다.
- 실제 callback의 Date instant는 `toISOString()`으로 직렬화한다. native local hour를 해석하지 않는다. pointer 시험은 hydration 이후와 고정 행동 영역 밖의 실제 셀을 사용하며 선택·이동·resize 뒤 저장된 UTC/30분 경계를 확인한다. UI가 보이는 것만으로 조작 준비 완료로 판단하지 않는다.

스타일 연결 뒤 main은 360px 캡처에서 실제 시간표를 확인했다. 이 사실은 초안 보존·시간대·모든 pointer/keyboard 조작의 실행 성공을 대신하지 않는다. 각 행동의 최종 근거는 구현 검증에 별도로 남긴다.

## 독립 시간 입력 route

`t08_route_reference`가 공식 [non-nested route](https://tanstack.com/router/latest/docs/routing/routing-concepts)·[파일 규칙](https://tanstack.com/router/latest/docs/routing/file-naming-conventions)을 확인하고 설치된 `@tanstack/router-generator@1.167.46`의 분리 fixture를 실행했다. `parties_.$eventId.availability.tsx`는 route ID `/parties_/$eventId/availability`, public path `/parties/$eventId/availability`, parent `rootRouteImport`를 생성한다. main도 생성 파일을 확인했다. 처음 제안한 underscore 없는 createFileRoute literal은 실제 출력과 달라 기각했다. 앱의 상세 route에 Outlet을 추가하지 않고 별도 입력 화면을 구성하며 실제 앱 build·SSR·이동 성공은 T08b에서 확인한다.
