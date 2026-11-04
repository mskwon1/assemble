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
