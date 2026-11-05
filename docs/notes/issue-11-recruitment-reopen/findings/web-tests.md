# T11 브라우저 검증 설계

## 2026-11-05

- `recruitment-reopen.spec.ts`는 실제 PostgreSQL, 세션 쿠키, Server Function을 통해 재모집 전 ordinary join과 재마감, 확정 충원의 마지막 자리 경쟁, 응답 유실 뒤 동일 명령 재시도, 오래된 proposal ID 거절을 다룬다. HTTP 응답 유실만 Playwright route에서 발생시키고 업무 성공은 실제 서버와 DB에 맡긴다.
- 기존 proposal 모바일 회귀는 새 공통 일정 요약이 표시하는 시작 날짜·요일·KST 문구를 정확히 확인하도록 갱신했다. 이 회귀는 전체 E2E에 포함한다.
- 전용 E2E 실행은 backend lane이 보유한 test DB 55433 lease가 해제된 뒤 진행한다. `pnpm test:e2e tests/e2e/recruitment-reopen.spec.ts`는 2026-11-05에 **7/7 PASS**했다. 이 실행은 360px 키보드 dialog/focus 복귀, UTC·America/Los_Angeles의 같은 KST 밤샘 날짜, 실제 마지막 자리 경쟁, 서버 처리 뒤 응답 유실 재시도를 포함한다. `pnpm typecheck`, `pnpm lint`, `git diff --check`도 통과했다.
- 가상 시험 회원의 360px 캡처는 `/private/tmp/t11-visual/final-refill-detail-360.png`, `/private/tmp/t11-visual/final-refill-accept-dialog-360.png`에 있다. 실제 친구 데이터나 제공자 발송을 사용하지 않았다.
- CSS 모바일 수정 뒤 `pnpm test:e2e` 전체 회귀는 **72/72 PASS**했다. 이 실행에서 기존 proposal 화면이 요일을 축약해 출력하는 실제 KST 문구(`금`)에 맞춰 회귀 기대값을 수정했다. 초기 전체 실행의 재오픈 화면 실패는 탈퇴 명령 반영 전에 host가 조회한 테스트 경합이었으며, 임의 대기 대신 실제 active participant 수를 polling해 원인 순서를 고정했다. 캡처도 enabled 수락 버튼을 확인한 뒤 다시 만들었다.
- 마지막 자리 경쟁은 초기 검증에서 DB의 참여·응답·리마인더 저장이 끝난 직후 두 브라우저 화면이 아직 reload되지 않아 `[0,0]` count를 읽는 경합을 보였다. winner member ID를 실제 DB에서 확인한 뒤 winner의 갱신된 인원 표시와 loser dialog의 서버 오류 표시를 각각 기다리도록 바꿨다. 이 변경은 실패를 숨기지 않으며 성공한 한 명과 실패한 한 명을 모두 확인한다. `pnpm test:e2e tests/e2e/recruitment-reopen.spec.ts --repeat-each=5`는 **35/35 PASS**, 이어서 `pnpm test:e2e`는 **72/72 PASS**했다.
- 아직 별도 브라우저 경로로 만들지 않은 DB 중심 검증(동일 participation 초안 복사, rejoin의 새 participation 분리, proposal/availability outbox state와 terminal history)은 `tests/recruitment-reopen.integration.test.ts`의 실제 PostgreSQL lane이 소유한다. 브라우저에서는 이를 유발하는 공개 행동과 최종 화면/로스터를 검증한다.
