# 구현 설계

루트 SSR에서 assemble_theme 쿠키를 light 또는 dark로 정규화하고 최초 html의 data-theme, color-scheme, theme-color에 반영한다. 클라이언트의 공통 테마 상태는 메뉴와 비회원용 선택기에 동일한 값을 제공하며 즉시 적용한다. 쿠키는 Path=/, SameSite=Lax, HTTPS일 때 Secure로 저장한다. 저장 실패 시 현재 문서에서는 테마를 유지한다. 다른 탭에서 고른 값은 탭 복귀 시 읽는다. 로그인 OAuth나 현재 폼을 다시 로드하지 않는다. 초대 및 개인 화면의 기존 캐시 제약과 SSR 테마의 캐시 분리를 확인한다.

DESIGN.md 색상 표에 라이트 값을 추가하여 sync_design.py로 공통 CSS 변수를 생성한다. 네이티브 컨트롤, 포털, FullCalendar, 캘린더 선택 그리드, 셀 상태, 모달 배경과 그림자, 선택기와 아이콘의 대비를 검사한다. Discord 브랜드/게임 그래픽은 원본으로 표시한다.

WebKit에서 새로고침 직후 다른 문서로 이동하면 이전 페이지의 비동기 초기화가 새 문서의 TanStack SSR 데이터를 정리하는 상황을 기존 운영 빌드에서도 재현했다. 사용 중인 React Start 클라이언트 버전의 완료 콜백이 시작 시점과 같은 문서·같은 SSR 객체에만 적용되도록 범위를 제한한다. 일반 새로고침·빠른 이동·뒤로가기를 WebKit, Firefox, Chromium에서 검증한다.
