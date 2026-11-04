# T03 실제 취소·로그아웃 복구 구현 기록 — 2026-11-05

## 원인과 변경

- 이미 소비되었거나 만료된 OAuth state callback은 Better Auth가 의도적으로 거부한다. 이전에는 이 경우 기본 Better Auth 오류 페이지로 이동했다.
- 전역 `onAPIError.errorURL`을 앱의 `/login?error=oauth`로 설정했다. state가 파싱되면 기존 흐름의 검증된 error URL과 returnTo가 우선이고, state를 읽을 수 없는 경우에는 앱 로그인 화면에서 새 흐름을 시작한다.
- 세션을 삭제하는 sign-out endpoint는 정상 동작한다. 다만 hydration 전에는 React click handler가 연결되지 않아 로그아웃 버튼을 눌러도 요청이 나가지 않을 수 있었다. 수화 전 버튼을 비활성화해 동작하지 않는 클릭을 막고, 수화 뒤 요청·복귀를 브라우저에서 확인한다.

## 검증

- OAuth handler: 미발급 state와 소비된 cancellation callback이 `/login?error=oauth&error=state_mismatch`로 복귀한다. 정상 취소는 `/login?error=oauth&error=access_denied`를 유지한다.
- 실제 PostgreSQL에서 signed app session의 sign-out 후 기존 cookie로 viewer를 조회하면 null이고 session 행은 0건이다.
- 브라우저에서 수화 뒤 로그아웃 → `/login` → `/` 재접근 시 `/login?returnTo=%2F`로 이동한다.

## 취소·뒤로 가기와 WebKit 확인

- 실제 보고 흐름을 fixture session으로 재현했다: 로그아웃 → 새 Discord OAuth 시작 → provider 취소 → 로그인 복귀 → 브라우저 뒤로 가기 → 새로고침 → 보호 `/` 재접근. Chromium과 Playwright WebKit에서 모두 뒤로 가기 직후 로그인 경로에 남았고, 새로고침과 보호 경로 재접근도 앱 세션을 복구하지 않았다.
- 이 검증은 local fixture cookie·test DB를 사용한다. 실제 Safari 탭의 BFCache나 Discord 앱 자체 SSO 상태를 직접 읽지는 않았으므로, 새 빌드를 실제 Safari에 적용한 뒤 재확인해야 한다.

Discord 자체 SSO는 앱 session과 별개다. 로그아웃 뒤 새 OAuth 시작에서 Discord가 같은 계정을 자동 선택할 수 있지만, 앱의 세션이 유지된다는 뜻은 아니다.
