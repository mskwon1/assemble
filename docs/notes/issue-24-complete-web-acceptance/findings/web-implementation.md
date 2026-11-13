# W01 구현 기록 — 2026-11-13

## 변경

- `tests/e2e/web-acceptance.spec.ts`는 실제 로그인 fixture로 홈, 내 약속, 게임 검색, 모집 생성, 설정, 관리자 초대, 시간 입력, 긴 이름 모집 상세, 제안, 캘린더, 확정 모집, 양도 응답, Discord 예약 이벤트 관리 화면을 360/390/430/1280px에서 확인한다.
- 로그인 오류·만료 초대·로그인한 상태의 잘못된 DM 확인 링크도 같은 폭에서 연다. 직접 시간 입력, 제안·양도·관리 행동과 생성 폼 키보드 초점을 검사한다.
- 필수 행동의 44×44px 최소 크기, 화면 가로 넘침, Playwright trial click의 가림 여부, 긴 표시 이름과 실패한 프로필 이미지 fallback을 함께 검사한다. `CAPTURE_UI_EVIDENCE=true`일 때 대표 상태의 360px·1280px 캡처를 `render-preview/`에 남긴다.
- FullCalendar availability 도구막대의 실제 v7 버튼 클래스는 해시되어 있어, 도구막대의 직접 자식 대신 `.availability-calendar` 범위의 `button`에 기존 `--size-touch-min` 최소 너비·높이를 적용했다. 이전·다음·오늘은 4개 폭에서 항상 44×44px 이상을 측정하고, 상태상 활성인 컨트롤만 trial click한다. 이 모집 기간의 양끝처럼 비활성인 버튼은 클릭을 요구하지 않고 화면 안에서의 크기와 접근성만 확인한다.

## 실행·후속

- 마지막 W01 4폭 확장 뒤 `web-acceptance.spec.ts` retry-0 실행은 21/21 통과(23.1초)였고 fixture 전용 PNG 18개를 갱신했다. 명령은 `CI=true CAPTURE_UI_EVIDENCE=true TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm exec playwright test tests/e2e/web-acceptance.spec.ts --retries=0 --reporter=line`이다.
- 44px availability 도구막대 보정 뒤의 최종 retry-0 재검증은 `CI=true CAPTURE_UI_EVIDENCE=true PLAYWRIGHT_JSON_OUTPUT_NAME=/private/tmp/w01-final-capture.json TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm exec playwright test tests/e2e/web-acceptance.spec.ts --retries=0 --reporter=line,json`으로 **21 passed, 0 failed, 0 skipped, 0 flaky**였다. 이 명령으로 W01 전용 PNG 18개도 다시 썼다.
- 전체 Playwright JSON 118/118은 마지막 W01 fixture/test 확장 전의 `CI=true TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm exec playwright test --retries=0 --reporter=json` 결과다. 이 문서의 최종 21개 W01 결과와 혼동하지 않는다. 이 작업에서 `pnpm typecheck`, `pnpm lint`, `pnpm build`도 통과했다.
- Playwright 기본 스크린샷의 caret 숨김이 hydration 중 input/radio에 inline style을 주입하는 것을 확인했다. `capturePreview`는 `caret: 'initial'`을 사용하고, availability와 confirmed calendar 캡처는 준비 완료 상태 뒤에만 수행한다. confirmed calendar의 FullCalendar SSR hydration mismatch는 동일 높이의 accessible loading 상태 뒤 client mount로 수정하고 실제 console 회귀 시험으로 고정했다.
