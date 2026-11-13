# W01 웹 수용기준 연결 — 2026-11-13

이 문서는 계획과 실행 결과를 분리한다. 아래 기존 근거는 해당 시험 파일이 존재한다는 뜻이며, 이번 실행 결과는 각 파일의 실제 명령과 함께 추가한다.

| 수용기준 | 흐름·실패 상태 | 기존 E2E 근거 | W01 추가 근거 |
| --- | --- | --- | --- |
| AC1 | 로그인·초대·관리 | `identity.spec.ts` | `anonymous login, invitation, and notification confirmation states fit…`와 초대 관리 4폭 진입·발급 행동 |
| AC1/AC3 | 게임 검색, 빈 결과, 오류 재시도 | `active member searches the local Steam catalog, selects a game, and sees an image fallback`; `active member sees a clear local-catalog empty result`; `search error keeps the query and allows a successful retry` (`games.spec.ts`) | 게임 검색·모집 생성 4폭 행동 |
| AC1/AC3 | 모집·참가·마감·다시 열기·마지막 자리 | `recruitment.spec.ts`, `recruitment-reopen.spec.ts` | 모집 홈·내 약속 4폭 탐색 |
| AC1/AC3 | 시간 입력·초안·기한·공통 구간 | `a participant edits, saves, submits, and removes the same Korean-time draft`; `an aborted save keeps the visible draft and retries the identical command payload`; `a stale refresh after a local edit keeps a visible recoverable draft`; `expired input remains blocked until the host extends the current round` | `availability and host-transfer actions remain usable…`의 편집 화면 4폭 직접 입력/행동 측정 |
| AC1/AC3 | 제안·동의·거절·연장·이전 제안 | `proposals.spec.ts` | `long-name detail, proposal, calendar, and publication administration remain usable…`의 제안 화면 4폭 동의·거절·기한 행동 측정 |
| AC1/AC3 | 확정 일정·월 이동·복원력 | `calendar.spec.ts`, `reschedule.spec.ts` | 같은 W01 시험의 캘린더 4폭 이전·다음·뷰 행동 측정 |
| AC1/AC3 | 수신 동의·확인·DM 실패 | `discord-delivery.spec.ts`, `notifications.spec.ts` | 설정 4폭 수신 행동 |
| AC1/AC3 | 양도·수락·거절·재시도 | `host-transfer.spec.ts` | 같은 W01 시험의 양도 응답 화면 4폭 행동 측정 |
| AC1/AC3 | 예약 이벤트 게시·권한·복구 | `discord-events.spec.ts` | 같은 W01 시험의 게시 관리 4폭 행동 측정 |
| AC2 | 360/390/430/1280, 긴 이름, 아바타 실패, 44px·겹침·키보드 | `calendar controls remain keyboard usable on mobile and retain a user view within its breakpoint`; `blocked hydration keeps proposal mutations disabled while hydrated UI enables them and remains usable at 360px`; `reschedule controls stay disabled before hydration, and the 360px dialog traps keys without horizontal overflow` | W01 새 시험의 5개 4폭 상태 묶음, 긴 이름·아바타 fallback·44px·trial click·가로 넘침·생성 폼 키보드 검사 |
| AC4 | SSR/클라이언트 이동·생성물·실제 기능 | 기능별 E2E와 `verify:production` | 후속 전체 실행과 `render-preview/` 캡처 |

## 현재 실행 상태

- FullCalendar v7의 availability 도구막대는 빌드마다 해시된 `fc-classic-*` 클래스를 쓰므로 `.fc-button` 선택자가 실제 버튼에 적용되지 않았다. `.availability-calendar button` 범위에서 기존 `--size-touch-min`으로 최소 너비·높이를 보장했다. W01은 이전·다음·오늘을 네 폭 모두에서 44×44px로 측정하고, 실제로 활성화된 경우에만 trial click한다. 이동 가능 범위의 양끝처럼 비활성화된 버튼도 같은 크기로 화면 안에 있는지 검사한다.
- 이 보정 뒤 `CI=true CAPTURE_UI_EVIDENCE=true PLAYWRIGHT_JSON_OUTPUT_NAME=/private/tmp/w01-final-capture.json TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm exec playwright test tests/e2e/web-acceptance.spec.ts --retries=0 --reporter=line,json`은 **21 passed, 0 failed, 0 skipped, 0 flaky**였다. 이 결과는 마지막 44px 도구막대 회귀와 새로 쓴 18개 W01 PNG를 포함한다.
- 마지막 확장 뒤의 최종 W01 명령은 `CI=true CAPTURE_UI_EVIDENCE=true TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm exec playwright test tests/e2e/web-acceptance.spec.ts --retries=0 --reporter=line`이며 21/21 통과(23.1초)했다. 360/390/430/1280px에서 로그인·초대, 생성·검색, 모집 참가/취소, 마감/재오픈/확정 시간 변경, 시간 입력의 기한·기간·취소, 제안, 확정 빈자리 동의, 양도, 관리자 게시 행동을 44×44px·실제 trial click·가로 넘침으로 검증했다.
- 전체 Playwright JSON `CI=true TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm exec playwright test --retries=0 --reporter=json`은 마지막 W01 4폭 확장 **전** 실행으로 118 passed, 0 failed, 0 skipped였다. 확정 캘린더 hydration 수정은 이 실행에 포함됐고, 뒤의 확장은 W01 fixture/test만 추가했다.
- `render-preview/`의 18개 fixture 전용 360px·1280px PNG는 `caret: 'initial'`과 준비 완료 상태를 반영한다. 화면 검토에서 긴 이름, 준비 완료 달력, 하단 고정 행동, 관리자/양도/제안 상태가 보이며 가로 넘침은 관찰되지 않았다. ResizeObserver 개발 경고는 별도 상태로 남는다.
