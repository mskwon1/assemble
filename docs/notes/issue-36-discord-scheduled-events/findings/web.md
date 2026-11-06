# D04a 웹 구현 메모

- **작성일**: 2026-11-06
- **담당**: 웹 lane

## 구현 경계

- 상세 화면은 확정 약속과 Discord 게시 상태를 별도 카드로 표시한다. 상태 조회 실패는 약속 상세 자체를 실패로 바꾸지 않고, 상태 카드에서만 새로고침할 수 있다.
- 관리자 화면은 서버 전체 노출 동의, 활성화·중지, 안전한 binding 목록과 복구 작업을 제공한다. 토큰, lease, 원격 원문 응답은 화면 DTO에 포함하지 않는다.
- `DISCORD_EVENTS_PUBLIC_ORIGIN`과 guild ID는 Playwright의 HTTPS 가상 값으로만 설정했다. 이 값은 외부 접근이나 실제 Discord 게시의 근거가 아니다.

## 첫 브라우저 실행에서 찾은 문제

- 처음 실행한 targeted E2E는 1/3 통과였다. 첫 활성화는 빈 settings snapshot으로 활성화 버튼이 비활성화됐고, 360px에서 관리자 action이 수평 overflow를 만들었다.
- 설정 DTO가 현재 환경 설정 preview를 따로 전달하도록 백엔드에 요청했고, 웹은 노출 동의를 활성화의 클라이언트 gate로 두며 서버가 최종 환경 검사를 수행하게 수정했다.
- AppShell의 관리자 action은 줄바꿈을 허용하도록 수정했다. 새 migration으로 테스트 DB를 다시 준비한 후 targeted E2E를 재실행해야 한다.

## 정적 검증

- `pnpm typecheck` — PASS.
- `pnpm lint` — PASS.
- `pnpm exec vite build` — PASS.

위 검증은 실제 Discord API 성공이나 D04b 제공자 검증을 뜻하지 않는다.

## 브라우저 검증 기록

- Playwright가 SSR 직후 checkbox를 조작하면 React state가 아직 연결되지 않아 노출 동의가 사라지는 것을 재현했다. 관리자 화면의 모든 mutation control을 hydration 전에는 비활성화했고, E2E도 `.app-shell[data-app-ready=true]`를 기다린다. 활성화 단독 실행은 PASS(1/1, 5.0초)였다.
- 수정 뒤 첫 전체 targeted 실행은 PASS(6/7)였다. 유일한 실패는 입양 취소 때 조건부로 다시 마운트되는 trigger로 focus가 복귀하지 않는 문제였다. 새 trigger를 안정적인 data attribute로 찾아 다음 frame에 focus하도록 보완했고, 해당 keyboard case는 다시 PASS(1/1, 4.4초)했다.
- 추가한 E2E는 서버 함수 request replay의 anonymous/ordinary-member 거부, read refresh 네트워크 실패 뒤 acknowledgement 보존·재시도, 입양 취소·게시 중지 dialog의 focus 반환을 포함한다. direct RPC와 network-failure 사례는 6/7 실행에서 PASS했고, focus 수정 뒤 전체 7-case 재실행은 다음 browser lease가 필요하다.
- 360/390/430px overflow와 member publication link/admin console 거부는 이전 4-case fresh suite에서 PASS했다. 모바일 viewer bar는 작은 화면에서 action 영역을 별도 줄로 감싸도록 보완했다.

## 현재 검증 대기

- `CI=true TEST_DATABASE_URL='postgresql://game_schedule:game_schedule_test@[::1]:55433/game_schedule_test' pnpm test:e2e tests/e2e/discord-events.spec.ts` — PASS, 7/7 (7.8초). direct SSR와 hydrated client navigation 모두 검증했고, client navigation 동안 page error는 없었다.
- 실제 화면 증거: `screenshots/d04-admin-config-desktop.png`, `screenshots/d04-admin-attention-desktop.png`, `screenshots/d04-admin-published-360.png`, `screenshots/d04-admin-published-390.png`, `screenshots/d04-admin-published-430.png`.
- 같은 격리 DB의 전체 Playwright 회귀는 PASS, 92/92 (1.5분). `pnpm typecheck`, `pnpm lint`, `pnpm exec vite build`도 PASS했다. production client output에서 `pg`, `node:crypto`, database URL 모듈 import 문자열은 발견되지 않았다.
- 전체 회귀 출력에는 기존 FullCalendar의 `ResizeObserver`/날짜 hydration 개발 경고와, 의도적으로 중단한 네트워크 테스트의 `ECONNRESET` 로그가 있었지만 test failure는 없었다.
- 최신 사용자 문구(게시 완료 설명, Discord 예약 이벤트 명칭, 봇 계정 확인)를 반영한 뒤 동일 명령을 다시 실행해 PASS, 7/7 (7.8초)였다. 기존 관리자 screenshot 다섯 장을 이 결과로 갱신하고 회원 상세 360px 증거 `screenshots/d04-member-detail-published-360.png`를 추가했다.

실제 Discord HTTP/API 성공은 이 검증 범위가 아니며 D04b 제공자 검증에서 수행한다.
