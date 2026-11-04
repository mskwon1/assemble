# T07b 웹 독립 구현 검증 R1

- **검증일**: 2026-11-05
- **대상**: T07b 웹 AC6과 T07a 회귀. 실제 Discord/Steam 제공자 발송·API 호출은 대상 밖이다.
- **판정**: **FAIL** — 새 모집 웹의 표적 근거와 정적·빌드 검사는 통과했지만 전체 Chromium 회귀에서 기존 홈 화면의 바뀐 진입점을 반영하지 못한 두 테스트가 실패한다. 전체 CI 게이트를 통과한 것으로 볼 수 없다.

## 통과한 근거

- `pnpm typecheck`, `pnpm lint`, `python3 scripts/sync_design.py --check`, `git diff --check`, `git diff --check --cached`: 통과했다.
- `TEST_DATABASE_URL=postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test pnpm test`: 실제 전용 PostgreSQL에서 14 files, **96/96** 통과했다. T07a 동시성·receipt·알림 회귀와 T07b 날짜 helper를 함께 포함한다.
- `pnpm exec vitest run tests/party-date.test.ts`: KST 월요일/연도·월 경계 **3/3** 통과했다.
- `pnpm build`, `pnpm verify:production`: client/SSR/Nitro/worker 출력과 두 번의 loopback production start/stop이 통과했다.
- `.output/public` JavaScript/MJS에 `pg`, `node:crypto`, PostgreSQL URL, Discord bot token, auth secret 표식이 없음을 확인했다. migration journal 0000–0006과 T07 event 관련 DDL도 확인했다.
- 기존 acceptance executor의 실제 DB/Server Function 브라우저 근거는 모집 생성·새로고침·client navigation, 마지막 자리 자동 마감, 일반 참가 취소와 방장 outbox, 최소 미달 마감·전체 취소·내 약속 종료 묶음, 익명/Discord 미준비·입력 보존, malformed ID·stale refresh, 360px 공유 fallback을 다룬다. 새 표적은 6/6과 보완 3/3으로 기록되어 있다. mobile screenshot은 360px에서 수평 overflow 없이 마지막 제출 버튼의 scroll/focus 접근을 보였다. Playwright 기본 caret 주입으로 생긴 hydration 경고는 `caret: 'initial'` 재촬영에서 재현되지 않았다.

## 실패한 게이트

`CI=true pnpm test:e2e`는 **29 passed, 2 failed**다.

1. `tests/e2e/games.spec.ts`는 `/`에서 삭제된 `모집에 사용할 게임 찾기` 링크를 클릭한다. T07b의 홈은 실제 `모집 만들기`와 모집 목록을 제공하므로 해당 옛 진입점은 더 이상 존재하지 않는다.
2. `tests/e2e/ui.spec.ts`는 이전의 비활성 `모집 만들기` 버튼과 “준비 중” 문구를 요구한다. T07b는 이 행동을 실제 생성 링크로 바꿨다.

두 실패 모두 T07b가 의도적으로 바꾼 홈 계약과 기존 테스트의 불일치다. 그러나 현재 CI가 실패하므로 테스트를 현재 제품 행동으로 갱신하고, 새 independent verifier가 전체 E2E를 다시 실행해야 한다. 테스트를 삭제하거나 예전 UI를 되살려 해결하면 안 된다.

## 남은 증거 공백

- 상세 조회의 실제 DB 실패 → 한국어 error card → table 복구 뒤 재시도 성공은 아직 독립 실행하지 못했다. SSR loader는 product server function을 직접 호출하므로 브라우저 레벨의 안정적인 오류 주입 seam이 없고, 이 검증 라운드에서는 source/test 파일을 변경하지 않았다. 코드와 이전 reviewer는 해당 recovery 경로를 확인했지만 실행 근거는 별도 필요하다.

## 다음 검증 조건

- `games.spec.ts`와 `ui.spec.ts`를 현재 홈 계약에 맞게 고친다. 게임 검색은 `/games` 직접 이동 또는 새 생성 흐름의 GamePicker에서 검증하며, 홈은 실제 모집 만들기 링크·빈/목록 상태를 검증한다.
- 상세 조회 오류/복구는 실제 test DB의 `events` 테이블을 명시적 try/finally에서 일시 rename하는 등 product RPC를 모킹하지 않는 임시 probe로 확인하거나, 실행 불가 사유를 좁게 기록한다.
- 수정 뒤 `CI=true pnpm test:e2e` 전체와 위 전체 게이트를 새 verifier가 다시 실행한다.
