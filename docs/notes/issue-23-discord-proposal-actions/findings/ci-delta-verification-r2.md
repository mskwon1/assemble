# D03 PR #50 CI delta verification R2

검증일: 2026-11-13
범위: `673f6f5` 뒤의 `tests/discord-interactions-http.test.ts` 단독 CI 안정화 변경. D03a 구현과 R1 PASS를 대체하지 않는다.

## Verdict

**PASS — CI에서 서버 시작·첫 Vite 컴파일·두 HTTP 요청을 하나의 5초 test timeout으로 묶어 발생한 비제품 테스트 시간 초과를 분리했고, PING 서명 검증과 잘못된 서명 거절 검사는 유지됐다.**

## Evidence

| 기준 | 증거 | 결과 |
| --- | --- | --- |
| 실패 원인과 변경 범위 | PR #50 CI `43369253999`의 `pnpm test`는 `discord-interactions-http.test.ts`만 5초 timeout으로 실패했고, 43 files 중 42 files/350 tests는 통과했다. 현재 diff는 이 시험 파일 하나뿐이며 제품 코드 변경은 없다. | PASS |
| 서버 준비와 요청 검사의 분리 | `beforeEach`가 fresh Vite server와 `/status` readiness를 10초 안에 준비한다. 실제 test body는 signed PING의 `{ type: 1 }`과 변조 signature의 `401`을 계속 확인한다. | PASS |
| 요청 무한 대기 방지 | 두 fetch에 각 5초 `AbortSignal.timeout`이 있고 test body도 10초 제한이다. readiness의 개별 probe 250ms와 전체 5초 제한은 유지됐다. | PASS |
| 독립 실행 | `pnpm exec vitest run tests/discord-interactions-http.test.ts` — 1/1 PASS (권한 있는 loopback 포트; sandbox는 `listen EPERM`으로 포트 바인딩을 막음). | PASS |
| 정적 검사 | `pnpm typecheck`, `pnpm lint`, `git diff --check` — PASS. | PASS |
| 회귀 근거 | 작성자 최신 `pnpm test`는 43 files/351 tests PASS. 구현 R1의 server 351/351, browser 118/118 retry0은 이번 test-only diff가 아니라 D03a 코드 기준으로 이미 PASS다. | PASS |

## Gaps

- 이 smoke test는 cold-start를 포함한 local Vite route 검증이지 Discord의 3초 interaction response SLA를 직접 측정하지 않는다. 실제 공개 HTTPS/provider 검증은 여전히 D03b 범위다.

## Risks

- CI 런너 부하가 10초를 넘으면 beforeEach가 다시 실패할 수 있다. 이번 분리는 product regression을 숨기지 않고 준비 시간이 원인인지 분명히 한다.
