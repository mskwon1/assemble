# 검증 기록

계획 변경 #20의 독립 문서 검토 대상이다. 아직 현재 변경본의 판정은 없으며 앱 구현·실제 제공자 검증은 수행하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 2026-11-13 구체 구현 계약 R1 — FAIL

[독립 기록](findings/contract-verification-r1.md). handler source context, webhook message ID와 binding 활성화 transaction, 페이지 변경 후 이전 버튼 처리, 안전한 웹 origin 규칙을 보완한다. component의 type5 응답을 원 메시지 수정으로 간주한 부분은 공식 API로 다시 확인한 뒤 응답 모드를 명시한다. 실제 앱 구현은 아직 시작하지 않았으며 D01a 최종 검증·머지 후 진행한다.

## 구체 구현 계약 R2 — FAIL / 구현 보류

[독립 기록](findings/contract-verification-r2.md). R1의 context·메시지 ID·페이지 전이·origin은 보완했지만 DB purpose를 inbox/handler까지 전달하고 worker에서 다시 대조하는 필드·거절 규칙이 충분히 명시되지 않았다. 정식 검토 두 라운드 한도에 따라 D02a 구현을 시작하지 않는다. 다음에는 authoritative purpose/actionBindingId 전달, unknown/NULL 거절, duplicate/변조 검증을 포함해 계획을 다시 수립해야 한다. D01a와 W01 진행은 별개다.

## 후속 상태 기록

선행 D01a는 PR #46 / main `8d9b61a`로 병합됐다. 이는 D02 계약 R2의 purpose 전달 누락을 해소하지 않으므로 D02a 보류를 유지한다. 이번 문서 저장은 세 번째 계획 검증이나 구현 승인이 아니다.

## 사용자 재개 요청에 따른 v2 수정 주기

이전 R1/R2 FAIL을 유지한다. authoritative dispatch key를 inbox.command_name에 저장한 DB purpose 하나로 고정하고, handler context와 worker 재검사·중복 digest·legacy 거절을 구체화했다. 새 독립 검증은 이 수정 계약의 준비성을 판정하며 이전 FAIL을 PASS로 바꾸지 않는다.

## v2 계약 R1 — PASS

[독립 근거](findings/v2-contract-verification-r1.md). DB purpose snapshot·worker 재검사·handler context·duplicate 변조 검사 경로가 준비됐다. Typecheck는 현재 merged D01 기준에서 통과했다. 이는 구현/제공자 PASS가 아니다. receipt 복구가 이미 소비한 binding 때문에 차단되지 않는 순서와 카드15분 만료를 구현 상세로 명시하고 해당 회귀를 요구한다.

## v2 author partial verification

- Core plus migration: 3 files / 40 tests passed on the approved isolated PostgreSQL database. Migration0014 is additive; journal count15.
- Product adapter: 8 signed-ingress/worker/database tests passed, covering expected-error SAVEPOINT, create/list/join, actor rejection, stale leave, four-item pagination without limiting the web list, cache autocomplete, web/Discord last-seat race, canonical URLs and focused-option validation.
- Registration CLI: 2 injected-fetch tests passed; preview does not mutate commands.
- Typecheck and diff check passed. Additional source-card retirement/queued-button and final-vacancy/stale-proposal/host-transfer/unexpected-SQL tests remain in progress. Whole regression and independent implementation review are pending. These partial results do not complete D02a or the separate D02b actual-provider conditions.

## v2 작성자 통합 회귀 — main b9c38e0 기준

- 기능 소스 f921912와 실제 STRING 게임 option을 반영한 edge fixture 수정으로 검증했다. 첫 전체 실행321/322의 실패는 이전 숫자 option을 사용한 시험 데이터였으며, rollback assertion은 유지했다.
- 최종 전체 서버41files322/322: `/private/tmp/d02-v2-author-backend-final.log`.
- 전체 브라우저118/118, skipped0/flaky0/retry0: `/private/tmp/d02-v2-author-browser.json` 및 `.log`.
- typecheck/lint/build/verify:production/design sync/diff 검사 통과. 통합 build와 production 로그는 `/private/tmp/d02-v2-author-integrated-build.log`, `/private/tmp/d02-v2-author-production.log`.
- 수신 core40개, 등록 CLI3개, 모집 adapter14개, domain edge4개를 기존 전체 회귀와 함께 확인했다. 이 중 migration2개도 전체 suite에 포함된다.
- 새로운 독립 구현 검토를 요청한다. 실제 Discord 등록·HTTPS·DM과 D02b는 별도 미완료다.

## v2 독립 구현 R1 — PASS

[독립 보고서](findings/v2-implementation-verification-r1.md)는 소스574d26c를 기준으로 검토했다. Fresh migration2/2, 서버41files322/322, 브라우저118/118(retry0/flaky0), 타입·lint·build·production·design·diff를 통과했다. 신규 binding의 권한·소비·활성화·retire, SAVEPOINT와 경합·오래된 카드, STRING 자동완성·등록 manifest를 확인했다. 실제 제공자 D02b는 미완료로 두고 Refs #22 PR을 진행한다.

PR #49의 head6094a99는 CI43363944399에서 서버322/322·브라우저118/118, flaky/retry 표기 없이 통과했다. main422dd9f 병합 확인. CI 로그: /private/tmp/d02-pr49-ci.log. 실제 제공자 D02b는 이 결과에 포함하지 않는다.

## 2026-11-14 기간 입력 안내 계획 검토

별도 verifier `period_guidance_plan`이 TDD/TASKS 추가 계획을 기존 PRD와 실제 period/service/Discord adapter에 대조해 PASS했다. 기존 공유 기간 검증을 재사용하는 오류 안내 보완으로 새 ADR은 불필요하다. 게임·인원·시간 입력 오류의 기존 우선순위와 예상하지 않은 오류 전파를 유지한다. 구현 및 회귀 검증은 아직 진행 중이다.

## 2026-11-14 기간 입력 안내 구현 검토 및 검증

- 별도 verifier `period_guidance_plan`이 소스·테스트를 직접 읽고 구현 PASS를 판정했다. 공유 validateEventPeriod 사용, 기존 기본 옵션 검사 순서, EventError만 변환하는 예외 처리와 실패 시 무쓰기 근거를 확인했다.
- 격리 DB로 실행한 전체 서버 시험은 43개 파일/358개 테스트 통과(기존 351 + 추가 7). 기준일 누락·불가능한 날짜·토요일, 연도/월 누락·범위 밖 월에 대한 안내 및 events/event_commands 무쓰기, 유효한 주/월 생성 성공을 검증했다.
- typecheck, lint, design sync, git diff --check 통과. 빌드/운영 smoke와 PR CI는 이어서 확인한다. 실제 입력으로 새 오류 문구를 받은 결과는 아직 미검증이다.
- 범위 밖인 지난 기간의 생성 실패는 기존 일반 업무 오류를 유지한다. 달력/기간 의미와 날짜 자동 보정 규칙은 변경하지 않았다.

- 빌드와 운영 smoke도 통과했으며 수정본의 웹·worker를 재시작했다. 기존 시험 데이터는 보존했다. worker 로그의 Steam 갱신 재시도 실패는 별도 관찰 사항이며 기존 캐시 검색 성공과 구분한다.
