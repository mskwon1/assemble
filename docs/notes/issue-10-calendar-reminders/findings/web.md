# T10a 웹 캘린더 구현 메모

- 2026-11-05: `/calendar`은 FullCalendar의 `datesSet`이 제공하는 실제 보이는 UTC instant 범위만 조회한다. 요청 순번으로 늦은 응답이 현재 범위를 덮지 못하게 했고, 빈 결과·로딩·오류에도 달력과 날짜 이동 제어를 계속 렌더링한다.
- 2026-11-05: 상세 링크는 참가자 전용 proposal URL이 아니라 `/parties/{eventId}`다. 활성 초대 회원의 비참가 조회를 지원한다.
- 2026-11-05: `pnpm typecheck`와 `pnpm lint -- src/routes/calendar.tsx`는 통과했다. DB/E2E/build는 backend executor의 DB/build lease가 끝난 뒤 실행해야 한다.

## 남은 검증

- 실제 PostgreSQL fixture로 월/주/목록, 요청 지연/실패 재시도, SSR/새로고침/client navigation, UTC/LA KST 표기와 모바일 overflow를 실행한다.
