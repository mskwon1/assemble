# T02 구현 발견 사항

## 구현 결정

- `DESIGN.md`에서 생성한 `design/tokens.css`를 전역 CSS의 유일한 색·간격·글꼴 값으로 연결했다. Tailwind v4는 Vite 플러그인과 `@import "tailwindcss"`만 사용하며 이전 PostCSS 설정은 추가하지 않았다.
- Button, Field, Card, Badge, Avatar, Dialog은 `src/components/ui/`의 로컬 소스다. shadcn CLI는 프로젝트 파일을 자동 변경하지 않도록 실행하지 않았다. Dialog은 브라우저 내장 `<dialog>`와 `showModal()`을 사용해 Escape, trigger 복귀, Tab/Shift+Tab 양방향 포커스 순환을 보장한다. 포커스 가능한 자식이 없으면 Dialog 자신에게 포커스를 유지한다. `useId`로 제목·설명을 Dialog의 접근 가능한 이름·설명에 연결한다.
- Field는 소비자가 준 className과 `aria-describedby`를 기본 입력 클래스·오류/힌트 설명 ID에 병합한다. error가 있으면 소비자 `aria-invalid` 값과 무관하게 오류 상태를 보장한다.
- Avatar는 선택적 `src`를 표시하고, 이미지 오류 시 이름 이니셜 fallback으로 전환한다. hydration 이전 이미지 실패도 감지하며, 새 `src`가 주어지면 다시 불러온다. 내부 검토 화면에서 실제 오류 fallback과 재시도를 확인한다.
- 아직 구현되지 않은 모집 만들기·모집 살펴보기 행동은 홈에서 비활성화하고 준비 중 안내를 표시한다.
- 공통 탐색은 데이터 없는 모집/내 약속/캘린더 셸로 제한했다. 인증·회원·모집 데이터나 제품 조합 컴포넌트는 추가하지 않았다.
- `/ui`는 상태·기본 요소 검토 전용 경로이며, 실제 회원 데이터를 사용하지 않는다. `/focus-demo`는 집중 입력에서 하단 탐색과 고정 행동 영역을 함께 렌더하지 않는 계약을 확인한다.

## 검증 근거

- `pnpm test:e2e` — Chromium 9개: 360/390/430/1280px 가로 넘침, Dialog의 이름·설명/Escape/포커스 복귀·양방향 Tab 순환·무포커스 대화상자, Field label/error/class/설명 병합, Avatar 실제 오류 fallback·새 src 재시도, 비활성 홈 행동, 집중 입력 셸을 통과했다.
- CI의 webServer 대기 실패는 Vite 기본 `localhost`가 이 환경에서 IPv6 `[::1]`만 수신하는데 Playwright가 `127.0.0.1`을 probe한 주소 불일치였다. `test:e2e:server`는 독립 3100 포트에서 `--host 127.0.0.1 --strictPort`로 기동하도록 고정했다. `CI=true DEBUG=pw:webserver pnpm test:e2e`의 새 기동에서 `/status` 200 후 9개 테스트가 통과했다.
- `TEST_DATABASE_URL=…127.0.0.1:55433/game_schedule_test pnpm test` — 기존 PostgreSQL 통합 테스트 5개 통과.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm verify:production`, `python3 scripts/sync_design.py --check`, `git diff --check` 통과.
- `render-preview/mobile-390.png`은 열린 Dialog가 포함된 모바일 전체 검토 화면, `render-preview/desktop-1280.png`은 데스크톱 검토 화면이다. `render-preview/dialog-390.png`은 390px 뷰포트만 촬영해 중앙 배치·backdrop·하단 탐색보다 위의 top layer를 확인한다. 세 이미지는 1차 검증 수정 후 다시 생성했다. 모두 기능 완료 근거가 아닌 시각 확인 자료다.

## 남은 범위

- 실제 카카오 로그인과 회원 데이터, PartyCard·일정 입력·캘린더 편집기는 후속 이슈가 소유한다.
- Noto Sans KR은 토큰의 시스템 fallback 목록으로 선언했으며 이 작업에서 외부 웹 폰트를 추가하지 않았다. 배포 시 실제 글꼴 제공 여부는 별도로 확인한다.
