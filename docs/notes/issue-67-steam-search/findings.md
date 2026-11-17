# 근거와 검증

## 관찰한 근거
- 기존 검색: src/modules/games/service.ts searchCatalogGamesWith, 웹 picker와 Discord production autocomplete가 공유한다.
- [공식 GetNumberOfCurrentPlayers](https://partner.steamgames.com/doc/webapi/ISteamUserStats#GetNumberOfCurrentPlayers): appid별 현재 접속자, 오프라인 제외.
- [공식 GetAppList](https://partner.steamgames.com/doc/webapi/IStoreService): 전체 앱/게임 필터, localized name 인자는 문서화되지 않음.
- 2026-11-17 공개 API `appid=413150` 직접 조회 HTTP 성공: `{"response":{"player_count":73028,"result":1}}`. 측정 순간의 값이며 고정 순위가 아니다.
- read-only 개발 catalog에서 주요 게임 appId/name 존재를 확인했다. seed는 존재 여부를 join하며 외부 이름을 덮어쓰지 않는다.

## 확인 전 가정
초기 60–80개 및 시간 간격은 공식 한도가 아니라 개인 서비스용 구현 기본안이다. 전체 Steam 인기 순위·모든 한글 이름은 제공하지 않는다. 성능·migration·실제 수집 완료는 구현 뒤 확인한다.

## 구현 검증
- 계획 a15825e, 독립 검토 2차 PASS.
- T1 기본 migration/adapter/seed/loop 8개 통과.
- 작성자 검색·경합·Discord 명령·worker 회귀 4파일50개 통과(23:14 KST). 동시 claim, 만료 lease의 늦은 쓰기 차단, 새 연결·새 seed 후429 유지, 늦은 성공의 cooldown 보존, 카탈로그 재동기화/실패의 인기값 보존을 확인했다.
- 타입/린트 통과. worker 단위 시험에서 실제 popularity loop가 기본값으로 실행되는 경로를 발견해 테스트 주입과 --once 지원을 보강 중이다. 전체 회귀·브라우저·독립 검토·실제 로컬 반영은 아직 미실행.

## 작성자 최종 회귀 진행
- 서버 전체: 55파일444/444 PASS (`/private/tmp/issue67-server-full.log`, 38.22초). 실제 제공자는 fake로 차단하고 승인된55433 시험 DB만 사용했다.
- 검색 브라우저 targeted: 11/11 PASS. 처음 전달한 npm script 인자 방식이 전체 suite를 실행해 결과가 잘린 실행은 증거에서 제외했고, 직접 Playwright 경로를 지정해 검증했다.
- typecheck/lint/build/production SSR smoke/designsync 통과. 이후 숫자와 '명'의 모바일 줄바꿈을 보완한 CSS1줄은 전체 브라우저 및 최종 production에서 다시 확인한다.
- 브라우저 전체·독립 검토·CI·실제 DB 반영은 진행 전/진행 중으로 아직 완료 근거가 아니다.

## 전체 브라우저에서 발견한 보완
첫 전체 실행은140/142 PASS였다. 자동 검색 시작 시 검색 버튼의 native disabled가 Tab 순서에서 버튼을 빼는 문제를 발견했다. 조회 중에는 aria-disabled로 의미를 알리고 submit guard로 중복 실행을 막아 포커스를 유지한다. 기존 키보드 acceptance assertion은 변경하지 않았다. 기존 확정 충원 상세의 client navigation 테스트1개도 실패했으나 소스/시험 수정 없이 targeted 재실행에서 통과했다. 두 실패 테스트 재실행2/2 PASS 후 전체 suite를 다시 실행한다.

- 수정 후 전체 Chromium **142/142 PASS**, retries=0 (`/private/tmp/issue67-browser-final.log`,2.0분). 최종 타입·린트·빌드·디자인 검사를 통과했다. E2E가 생성한 기존 #13/#24/#36 스크린샷 변경은 HEAD 원본으로 복원해 이번 작업 diff에서 제외했다.

- 최종 production WebKit 게임 검색11/11 PASS (`/private/tmp/issue67-webkit.log`,8.7초). 저장소 밖 임시 config의 ESM 해석 오류를 저장소 내부의 git-제외 `.omx` config로 옮겨 해결한 후 실행했다. 실제 SSR·hydration·한글IME·Escape·인증 재요청을 확인했다.

## 독립 검토와 로컬 데이터 반영
- 독립 구현 검토 PASS: 서버31개·브라우저11개 및 타입/린트/디자인/diff 재실행 통과. 상세는 VERIFICATION.md.
- 실제 개발 DB localhost55432/game_schedule migration0018 적용 성공. 적용 전후 전체 JSON hash 비교로 모집2개·참가·회원·Steam 카탈로그200,598개의 모든 기존 필드 보존을 확인했다. 실제 DB reset/drop은 하지 않았다.
- Steam 전용 CLI로 초기 수집 중이다. 실제 Discord 명령 등록·DM/채널/이벤트 전송 작업자는 실행하지 않았다.

- 실제 첫 CLI가0개 idle로 끝나는 시작시각/seed시각 경계를 발견해 신규 행만 즉시 due가 되게 보완했다. 기존 cache/check/schedule/lease는 보존한다. 작성자 최종 서버55파일445/445 PASS (`/private/tmp/issue67-server-final.log`,38.44초), 독립 보완 검토24/24 PASS.
- 실제200,598개 카탈로그 검색 EXPLAIN ANALYZE: 한글 검색 약166–194ms(초기 수집 중 측정). 별칭 스타듀·배그·몬헌과 영어/빈 검색 결과를 읽기 전용으로 확인했다. 전체 Steam 순위가 아니라64개 주요 게임의 측정값임을 유지한다.

## 최종 완료 근거
- 실제 Steam 초기 수집 **64/64 성공**. 측정 시각2026-11-17 23:32:38–23:37:54 KST, `Steam popularity refresh: 64 game(s); idle.` 확인. 모집/회원 데이터나 Discord 작업은 변경하지 않았다.
- 최종 실제 검색 EXPLAIN ANALYZE: 스타듀188.738ms, 배그164.196ms, 몬헌163.488ms, counter166.307ms, 빈 검색8.45ms.200,598개 catalog·64개 metadata에서 측정한 단일 실행이며 SLA나 p95 측정은 아니다. 몬헌은 측정 count 순으로 와일즈→월드→라이즈, 빈 검색은 인기순20개를 반환했다. 원본 로그 `/private/tmp/issue67-live-search-final.log`.
- [CI44104752909](https://github.com/mskwon1/game-schedule-arrange/actions/runs/44104752909) SUCCESS: 서버445개, Chromium142개 모두 통과(브라우저6.1분, flaky 표시 없음). 타입/린트/build/production smoke 포함.
- PR [#68](https://github.com/mskwon1/game-schedule-arrange/pull/68), head `e62a3fbcdf9550bd8448c544db3a539d7358da5f`를 검증 후 squash merge. main `f73390b5cc59a5089c541e5b74bfd425ceb56da5`, merged2026-11-17T14:45:33Z.
- canonical checkout을 clean 상태에서 fast-forward했고 localhost3000/status HTTP200을 확인했다. env·기존 stash·다른 작업 사본은 보존했다.
- 정기 갱신은 worker가 실행되어야 동작한다. 초기 수집을 위해 전체 worker나 중단된 Discord 실제 검증을 시작하지 않았다.
