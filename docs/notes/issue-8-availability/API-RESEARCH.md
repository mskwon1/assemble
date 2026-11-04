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

## 독립 시간 입력 route

`t08_route_reference`가 공식 [non-nested route](https://tanstack.com/router/latest/docs/routing/routing-concepts)·[파일 규칙](https://tanstack.com/router/latest/docs/routing/file-naming-conventions)을 확인하고 설치된 `@tanstack/router-generator@1.167.46`의 분리 fixture를 실행했다. `parties_.$eventId.availability.tsx`는 route ID `/parties_/$eventId/availability`, public path `/parties/$eventId/availability`, parent `rootRouteImport`를 생성한다. main도 생성 파일을 확인했다. 처음 제안한 underscore 없는 createFileRoute literal은 실제 출력과 달라 기각했다. 앱의 상세 route에 Outlet을 추가하지 않고 별도 입력 화면을 구성하며 실제 앱 build·SSR·이동 성공은 T08b에서 확인한다.
