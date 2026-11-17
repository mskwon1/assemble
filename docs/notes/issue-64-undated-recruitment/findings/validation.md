# 검증 기록 — issue #64

## 계획·기준선

- main `93011e7`에서 시작했다. 이전 #61 최종 서버403/브라우저136 전체 통과 소스가 기준선이다.
- 계획 독립 검토 1차 PASS. 계획 커밋 `fd50149`.
- 사용자 확정: 미정 모집은 마감 후 기간 지정까지 대기하며, 방장이 정하는 주·월은 참가자의 가능 시간 입력 범위다.

## 구현 중 확인 — 최종 완료 근거와 구분

- 새 migration0017: 허용된 격리 `[::1]:55433/game_schedule_test`에 적용 성공(backend 실행).
- Discord 등록 형태+모집 명령: 2파일31/31 PASS. 실제 명령 등록·Discord 전송은 하지 않았다.
- backend 초기 targeted18개 PASS 이후 확장된 description/recruitment/edge 3파일25개 PASS를 작성자가 재실행했다.
- 웹 targeted6개 PASS: 미정 마감·기간 지정·참가자 대기·500/501 Unicode 설명·텍스트 escape·기존 공통 입력. 최종 전체 회귀는 아래에 별도 기록한다.

## 작업 사본 경로 복구

웹 작업자가 apply_patch의 기본 작업 경로를 혼동해 canonical의 tracked4개+새파일2개를 수정했다. 해당6개 파일을 격리 작업 사본에 복사하고 byte동일성을 확인한 뒤, canonical의 tracked4개는 HEAD로 복원하고 작업자가 만든2개만 삭제했다. canonical git status clean 및 localhost3000/status HTTP200을 확인했다. 사용자 환경 파일·DB·stash는 건드리지 않았다. 이후 파일 변경은 격리 작업 사본의 절대경로로 수행한다.

## 최종 검증

- 1차 서버 전체 회귀: 417/419 통과. 새 migration 수(18개)와 기간 start<end 불변 조건을 기존 migration/reopen fixture에 반영했다. 기존 거절/보존 수용기준은 유지했다.
- 재실행: 서버 51파일419/419 PASS (`/private/tmp/issue64-server-final.log`). 이 결과 뒤 migration 데이터 보존 및 Discord 설명 총 길이 경계 시험을 추가해 최종 재실행한다.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm verify:production`, `python3 scripts/sync_design.py --check`, `git diff --check` PASS. 로컬 포트가 필요한 production 검사는 sandbox EPERM 뒤 승인된 로컬 실행으로 통과했다.
- 실제 개발 DB는 localhost:55432/game_schedule임을 확인하고 READ ONLY transaction에서 기존 모집 2개, 새 bounds 조건 위반 0개를 확인했다. 이 단계에서는 변경하지 않았다.
- 최종 보강 서버 회귀: 51파일421/421 PASS (`/private/tmp/issue64-server-final2.log`). migration0017 적용 전 형태의 concrete 이벤트를 transaction 안에 만들고, 적용 후 모든 기존 필드가 동일하며 새 description은 NULL임을 확인했다. 같은 transaction에서 미정 이벤트의 NULL bounds 저장도 확인했다.
- 최종 타입·린트·디자인 동기화·diff·build·production smoke PASS (`/private/tmp/issue64-build-final.log`, `/private/tmp/issue64-production-final2.log`).
- 첫 전체 Chromium: 135/139 PASS. 기존 주 입력 터치 검사는 SSR 표시 직후 라디오를 눌러 hydration 이전에 값이 초기화된 네 viewport에서 실패했다. 생성 버튼의 hydrated/enabled 상태를 기다린 뒤 명시적으로 주를 선택하도록 수정했고, 기존 터치·표시 검증은 유지했다.
- 화면 검토에서 정상 설명 입력 시 남아 있던 undefined 오류 key 때문에 일반 오류 문구가 보임을 발견했다. 실제 오류 값이 있을 때만 표시하도록 고치고 제출 전 alert 없음 assertion을 추가했다.
- 두 번째 Chromium 전체 실행은 138/139 PASS. calendar 본문 실행 전 공통 fixture의 TRUNCATE가 이전 페이지 조회와 40P01 deadlock을 일으켰다. 테스트 전용 초기화에서 이 오류만 최대 3회 시도하며, 다른 오류와 세 번째 실패는 그대로 전파하도록 보완했다. 제품 명령과 기능 assertion, Playwright retries=0은 변경하지 않았다.
- 최종 전체 Chromium: **139/139 PASS**, retries=0 (`/private/tmp/issue64-e2e-final2.log`, 2.5분).
- 프로덕션 WebKit: **3/3 PASS** (`/private/tmp/issue64-webkit-final.log`, 7.7초). 미정→마감→기간 저장 후 응답 유실/같은 명령 재시도, 참가자 대기/권한, Unicode500/501 설명을 검증했다. 임시 구성은 실행 후 삭제했다.
- 모바일 Chromium 360/390px 화면을 직접 확인하고 `screenshots/undecided-{create-360,detail-390,set-period-390}.png`를 보존했다. 설명은 HTML 실행 없이 텍스트로 표시되고 가로 넘침 없이 입력·기간 지정 동작을 사용할 수 있다.
- 독립 구현 검토 1차 PASS: 별도 서버58개·브라우저3개와 타입/린트/디자인/diff를 실행했다. 상세 판정은 VERIFICATION.md. 기존 CopyPartyLink hydration 경고는 해당 소스가 main과 동일한 기존 제약으로 남는다. 후속 CI·main·실제 DB 적용은 아래 근거로 완료했다.

## CI·main·실행본 반영

- PR [#65](https://github.com/mskwon1/game-schedule-arrange/pull/65), head `b4dfb7a358755f66c2131d561a363a14a829f372`: [CI 44031496563](https://github.com/mskwon1/game-schedule-arrange/actions/runs/44031496563) success. 서버421개 통과, Chromium138개 첫 실행 통과 + 기존 채널 관리자 설정 복구 시험1개 재시도 통과. 로컬 전체139개는 retries=0으로 통과했다. CI에서 관찰한 flaky 결과를 숨기거나 첫 실행 통과로 표시하지 않는다.
- main squash merge `81a73a04bfd9e28e4c10c5c5e7defa9f9597d796` 확인(2026-11-17 06:38:47 UTC). #64 이슈는 이 PR로 종료했다.
- 실제 개발 DB는 localhost:55432/game_schedule로 대상 확인 후, 초기화 없이 migration0017을 적용했다. 적용 전후 events의 description을 제외한 전체 JSON을 비교해 기존2개 레코드의 모든 필드가 동일함을 확인했다. 새 description은 기존 행에서 NULL이다.
- canonical main을 위 커밋으로 fast-forward하고 design sync check 통과, working tree clean 확인. localhost3000/status HTTP200, 비로그인 /parties/new HTTP307을 확인했다. 환경 파일·실제 Discord 설정·명령 등록·외부 메시지 발송은 변경하지 않았다.
- 남은 별도 검증: 실제 Discord 새 옵션 등록·메시지 발송. 기존 CopyPartyLink SSR 경고 및 CI 채널 관리 시험의 간헐적 재시도는 이번 기능의 로컬 수용기준 통과와 구분해 기록한다.
