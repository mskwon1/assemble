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

## 2026-11-13 CI retry addendum

PR #50의 두 번째 CI 실행은 첫 수정 뒤에도 `/status` readiness가 약 5.4초에 도달해, 이전의 **내부** 5초 readiness 제한에서 실패했다. 제품 코드에는 변경이 없었다.

현재 시험 수정은 서버 준비 한도를 30초로 넓히고 probe당 1초 제한을 둔다. 실패하면 경과 시간·마지막 readiness 결과·Vite stdout/stderr 마지막 4KiB를 남긴다. PING과 bad-signature HTTP 요청은 각각 5초 abort, body는 10초 제한으로 유지한다. 종료된 child를 다시 기다리지 않도록 teardown도 보완했다.

| 기준 | 독립 근거 | 결과 |
| --- | --- | --- |
| CI 지연 진단 가능성 | `captureChildOutput`은 stdout/stderr 마지막 4KiB, `waitForServer`는 경과 시간과 마지막 probe 결과를 오류에 포함한다. | PASS |
| 검증 범위 보존 | signed PING의 `200`/`{ type: 1 }` 및 invalid signature의 `401` assertion은 변경되지 않았다. | PASS |
| 반복 로컬 서버 검증 | `pnpm exec vitest run tests/discord-interactions-http.test.ts`를 fresh Vite server로 3회 연속 실행해 3/3 PASS (1.58s, 1.13s, 1.14s)였다. | PASS |
| 정적 검사 | `pnpm typecheck`, `pnpm lint`, `git diff --check` — PASS. | PASS |

**Addendum verdict: PASS.** 이번 변경은 CI의 cold-start/first-compile 대기 경계를 진단 가능하게 확장할 뿐, Discord interaction 응답 3초 SLA를 측정하거나 실제 Discord/공개 HTTPS 동작을 증명하지는 않는다. 새 CI 결과가 통과하기 전에는 해결됐다고 주장하지 않는다.
