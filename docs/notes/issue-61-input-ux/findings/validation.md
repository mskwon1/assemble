# 검증 기록

## 구현 전 / 변경 초반 기준선 — 2026-11-17

- 계획 독립 검토: 1차 FAIL(모집 payload 어댑터·두 기한 화면 범위), 보완 후 새 verifier 2차 PASS. VERIFICATION.md 참고.
- `pnpm exec vitest run tests/availability-duration.test.ts`: 2/2 PASS.
- 격리 DB 55433에서 `pnpm test`: 48파일, 398/398 PASS, 75.38초. 실제 Discord 토큰을 비운 환경이며 실제 제공자 검증이 아니다.
- `python3 scripts/sync_design.py --check`: PASS.
- 위 결과는 최종 입력 UI/브라우저 수용 검증 전의 기준선이다. 최종 게이트는 아래에 별도 기록한다.

## 최종 검증

- Chromium 전체 E2E: **136/136 PASS**, 2.1분. `pnpm test:e2e`, 재시도 없음.
- `pnpm typecheck`, `pnpm lint`, `python3 scripts/sync_design.py --check`, `git diff --check`: PASS. 린트 177파일, 오류/경고 없음.
- `pnpm build`, `pnpm verify:production`: PASS. Node 배포 시작·보호 경로 리다이렉트·로그인 안내·정적 자산·상태 응답 검사.
- 서버 전체 회귀: **49파일 403/403 PASS**, 45.88초. `pnpm test`.
- 모든 DB 시험은 허용된 `[::1]:55433/game_schedule_test`만 사용했다. 봇 토큰은 빈 값이며 실제 Discord 전송·운영 DB 초기화는 하지 않았다.

## 브라우저 관찰과 보완

- 달력 날짜 셀의 실제 class와 44px 터치 영역, 360px 팝오버 폭을 보완했다. 모달 내부 portal과 Escape 우선순위를 검증했다. 시간 목록을 닫는 Escape가 부모 모달까지 닫던 동작을 수정했다.
- FullCalendar 날짜 동기화는 렌더 중 React 상태 변경을 피하도록 다음 프레임에서 반영한다. 드래그 시험은 기존 고정 스크롤량 대신 실제 이벤트를 화면 안으로 이동한 뒤 조작하며 저장값 검증을 유지한다.
- WebKit 개발 서버의 새로고침 시험에서는 Vite 의존성 모듈 요청이 `cancelled`로 끝나며 `virtual:tanstack-start-dev-client-entry:6`에서 `Importing a module script failed`가 기록됐다. 초기 동작과 새로고침 후 앱 준비는 정상이며, `networkidle` 대기로도 취소가 사라지지 않았다.
- 같은 360px 시나리오를 새 배포 빌드에서 실행하면 WebKit **1/1 PASS**, 페이지 오류·실패 요청 모두 0건이다. 이후 독립 검토자가 배포 빌드의 입력 UX 전체 시나리오를 WebKit에서 실행해 **5/5 PASS**했다. 개발 서버 오류를 무시하도록 테스트를 바꾸지 않았다. WebKit의 모달 팝오버·자정/여러 날 입력 시험도 개발 서버에서 **2/2 PASS**했다.
- UTC/Los Angeles에서 같은 KST 저장, 자정·월말·여러 날 초안 보존, 공통 구간의 플레이 길이 제한, 게임 검색 IME·오래된 응답 차단은 전체 E2E에 포함된다.

## 화면 근거

`input-ux.spec.ts`에서 촬영한 실제 브라우저 화면이다. 정적 시안이 아니다.

- [모집 360px](screenshots/creation-360.png), [390px](screenshots/creation-390.png), [1280px](screenshots/creation-1280.png)
- [달력 360px](screenshots/date-popup-360.png), [390px](screenshots/date-popup-390.png), [1280px](screenshots/date-popup-1280.png)
- [모달 안 달력](screenshots/deadline-popup-390.png)
- [자정을 넘는 6시간 입력](screenshots/overnight-range-390.png)

실제 화면에서 다크 색상·포커스·44px 날짜 셀·여백과 가로 넘침을 확인했다. 실기기 Discord 내장 브라우저 검증과 사용자 입력 시간 단축 측정은 이번 자동 검증에 포함하지 않는다.

## 독립 구현 검토

- `VERIFICATION.md` 구현 검토 PASS. AC1–6과 기존 회귀 보존을 재검토했다.
- 검토자 직접 실행: 배포 빌드 WebKit 5/5, 입력 날짜·연속 길이 Vitest 2파일 7/7 PASS.

## PR CI 후속 확인

첫 CI run `44017537352`는 통과했지만 제안 시간 목록 시험 1개가 재시도에서 통과했다(135 passed + 1 flaky). 초기 값 `21:00`을 기다리는 조건을 추가한 로컬 반복에서도 5회 모두 목록이 보이지 않아, 단순 준비 대기 문제라는 가설은 기각했다. 원인 확인과 수정 전에는 병합하지 않는다. 후속 결과는 아래에 기록한다.

후속 계측에서 시간 후보는 3개 정상 계산되었고, 버튼의 `pointerup/click` 시점에는 팝업이 열렸으나 뒤늦은 자동 스크롤로 닫힌 것을 확인했다. Playwright의 클릭 전 자동 스크롤과 React Aria의 정상적인 scroll-close 순서 문제였다. 버튼을 `scrollIntoViewIfNeeded()`로 먼저 배치한 뒤 실제 클릭하도록 시험만 보완했다. 시간 후보·오류·플레이 길이 assertion은 유지했고, 임의 대기·강제 클릭·재클릭은 추가하지 않았다. 보완 후 동일 시험 **5/5 PASS**, 13.5초. 앱 소스는 변경하지 않았다.

## 최종 CI / main 반영

- 보완 커밋 `bd06a37`의 [최종 CI](https://github.com/mskwon1/game-schedule-arrange/actions/runs/44019758112): PASS, 10분 19초. 서버 49파일 403/403, Chromium 136/136(7.1분), flaky/retry 없음.
- [PR #62](https://github.com/mskwon1/game-schedule-arrange/pull/62): 2026-11-17 병합, main `556fe4b9102c0d5c74a80a195f4193a1473715ac`.
- 구현은 main에 반영됐으므로 README/INDEX 상태를 완료, TASKS를 5/5로 갱신했다. 실제 Discord 검증 중단은 유지한다.
