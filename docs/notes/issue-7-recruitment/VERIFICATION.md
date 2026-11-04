# 검증 기록 — T07 / #7

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T07의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

아직 수행하지 않았다. 이 문서의 PASS는 계획 검토이며 앱 기능, 실제 제공자 연동, PR 병합을 의미하지 않는다. 구현 후 실행 명령·결과와 독립 verifier·코드 리뷰를 추가한다.

## T07a 구현 계약 구체화 — 재검토 대기

- T03–T06의 실제 경계에 맞춰 공고·참여·회차·명령 receipt, row lock과 Discord readiness 재검사, T06 최초 제품 handler 세 종류를 TDD에 구체화했다. 이후 제안·동의·양도는 해당 작업에서 추가한다.
- `mine` 예정 경로를 실제 기존 `/me/parties` 경로로 정정했다.
- 원래 AC는 유지한다. 새 구체화의 독립 문서 검토를 통과하기 전 T07 구현은 시작하지 않는다.

## 현재 계획 전환

#20의 Discord 단일 신원·완성형 웹 계약과 현재 문서 변경을 독립 검토 대상으로 추가한다. 이전 문서 PASS를 이번 변경의 검증으로 간주하지 않는다. 앱 구현은 재개하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 생성 중복 처리와 상태 이름 보완 검토 — 2026-11-05

- 독립 architect `t07_contract_preflight`는 기존 제품 정책을 바꾸지 않고 일정 phase 이름과 create receipt 점유 순서만 보완하도록 제안했다. 신규 ADR-0002와 TDD/TASKS 및 T08/D01의 참조 계약을 맞췄다.
- 문서 verifier `t07_notes_verifier_r1`: **FAIL**. 상태·receipt 순서·외부 rollback·메타/불변 ADR은 충족했지만 command ID 문자 범위의 정확한 ASCII 경계가 빠졌다. TDD/새 ADR에 `^[A-Za-z0-9_:-]{1,128}$`를 명시했고 새 verifier의 2라운드 판정을 기다린다. 앱 구현 검증은 아니다.

- 새 verifier `t07_notes_verifier_r2`: **PASS (2라운드)**. 정확한 ASCII 경계, 생성 receipt 선점/기존 event-first 잠금, 종류·정규화 입력 비교, 외부 rollback과 동시 생성 수렴, 메타/색인/불변 ADR을 확인했다. ADR-0002 상태를 Accepted로 바꾸고 TASKS 입력 문서에 링크했다. T06 이후 앱 구현과 실제 PG 검증은 별도로 수행한다.

## T07a 구현 점검 — 2026-11-05

- 공고·참여·시간 입력 회차·취소 사건·명령 receipt의 schema 0006과 create/join/leave/close/cancel, 목록·내 약속·상세 DTO를 구현했다. 실제 제품 handler 세 종류를 T06 worker에 등록했다. 웹 화면은 T07b에 남아 있다.
- 별도 acceptance executor가 실제 PostgreSQL에서 동시 생성의 잠금 교착을 재현했다. readiness 검사에서 member 잠금을 승격하지 않고 delivery preference 행만 잠그도록 고쳤다. 동일 명령뿐 아니라 같은 회원의 서로 다른 생성 명령도 동시에 성공하는지 확인했다.
- 제품 DM을 한국어와 설정 origin 기반 공고/회차 링크로 보완했다. 참가 취소 안내에는 취소한 회원의 표시 이름이 들어간다. 잘못된 URL 설정은 전송하지 않고 configuration 사유로 유예한다. T08에서 링크 대상의 시간 입력 UI와 오래된 회차 검사를 완성한다.
- 별도 executor의 최종 표적 시험은 실제 PG **13/13** PASS, 타입·해당 시험 린트·diff PASS다. 알림은 실제 handler/runner/Discord client와 외부 HTTP 대역을 조합했으며 요청 JSON의 content와 유효 링크·전송 없음 조건을 검사했다. 실제 Discord 발송 검증은 아니다.
- [수용시험 근거](findings/recruitment-acceptance.md)에 최초 실패와 보완 결과를 보존했다. 전체 수용기준의 독립 구현 검증과 T07b 웹 검증은 아직 수행하지 않았다.
- 소스 리뷰가 기간 종료 뒤 성공한 생성 명령의 재조회가 거절되는 경계를 발견했다. 현재 시각을 쓰는 신규 생성 검사를 receipt 재조회 뒤로 이동하고 실제 PG의 Date-only 시간 진행 시험으로 기존 결과 반환·새 명령 거부/receipt rollback을 확인했다. 최종 표적 시험은 **14/14** PASS이며 코드 리뷰의 최종 판정은 **APPROVE**다. 독립 verifier `t07_server_verifier_r1`이 전체 게이트를 실행한다.
- T07b의 상세 웹 계약은 별도 `t07_web_notes_verifier`의 **계획 검토 PASS**를 받았다. [검토 범위와 근거](findings/web-plan-verification.md)를 보존하며 실제 웹 구현 검증으로 대신하지 않는다.

### 독립 구현 검증 1라운드 — FAIL

- `t07_server_verifier_r1`: 모집/입력/migration 표적 **20/20**, 타입·린트·디자인·diff·build/production smoke 및 기존 브라우저 **25/25**는 통과했다.
- 전체 `pnpm test`에서 기존 Steam 서비스 시험의 `TRUNCATE steam_games`가 새 events 외래키로 거절됐다. 이 상태를 CI 통과나 완료로 기록하지 않는다. 전용 test DB의 초기화 범위를 새 의존 관계에 맞춘 뒤 새 verifier의 2라운드로 전체 게이트를 다시 실행한다.
- [1라운드 실행 근거](findings/server-verification-r1.md)를 보존한다. T07b와 실제 제공자 검증은 이 판정 범위 밖이다.

### 독립 구현 검증 2라운드 — PASS

- 새 `t07_server_verifier_r2`가 전용 test DB의 초기화 보완과 전체 게이트를 직접 확인해 T07a AC1–AC5를 **PASS**로 판정했다.
- 실제 PostgreSQL을 사용하는 전체 **13개 파일 93/93**, Chromium **25/25**, 앱/worker 타입·린트·build·production 재시작 검사, 디자인 생성·diff 검사가 모두 통과했다. migration 0000–0006과 client bundle의 pg·Node·비밀값 표식 부재도 확인했다.
- [2라운드 실행 근거](findings/server-verification-r2.md)를 보존한다. 제품 웹 UI/공유 AC6과 실제 provider 검증은 포함하지 않는다. T07b는 검토된 웹 계약으로 이어서 구현한다.

## T07a PR #32 병합

- 공개 전 기존 T06의 squash main 위로 T07a 커밋 하나를 옮겼고 전후 tree `3fb8bd1fe9d141fafb0cb7aa0696cf1fa6acef16`이 같음을 확인했다.
- 정확한 head `b453119d67a76fcd94217a4e849ed612125d2f29`의 [CI 41882915922](https://github.com/mskwon1/game-schedule-arrange/actions/runs/41882915922)가 성공했다. PR #32는 main `9b0079aa061af73f5c9929aeff319df4845a4745`로 병합됐다.
- 웹 AC6은 T07b에서 구현 중이며 전체 #7 이슈는 닫지 않는다. 원본 저장소의 기존 미커밋 작업과 실제 localhost 인증 환경은 유지했다.

## T07b 웹 구현과 초기 점검

- 별도 executor가 공통 PartyCard/상태/참가자/확인 dialog·공유 조합, 인증된 Server Functions와 목록·내 약속·생성·상세를 구현했다. 초기 타입·린트·build/production smoke와 디자인 검사는 통과했다. 이 결과만으로 웹 AC6을 완료 처리하지 않는다.
- 독립 소스 리뷰는 KST 주 기본값과 현재 주 선택, 상세 조회 실패/재시도, 필드별 오류 연결, 개발 진행 문구 제거, 수신 준비·마감 오류의 복구 행동 다섯 항목을 보완하도록 요청했다.
- 초기 브라우저 시험은 React 준비 전 폼을 조작해 실패했으므로 수용기준의 통과 근거로 사용하지 않는다. 테스트의 준비 상태 대기와 폼의 준비 상태를 보완하고 실제 명령 흐름을 다시 시험한다. 날짜 helper 시험만으로 화면 연결을 검증하지 않으며 생성 화면의 실제 값도 확인한다.
- 소스 리뷰 후 오류→성공 전환에서 Hook 호출 순서가 바뀌는 문제와 잘못된 공고 ID의 기본 오류 화면도 보완했다. 성공 본문을 별도 컴포넌트로 분리하고 잘못된 ID는 RPC 전에 없는 공고로 처리한다. `t07_web_code_review`의 최종 판정은 **APPROVE**다. 실제 브라우저 수용시험과 독립 구현 검증은 별도로 진행한다.
- 상세 행동에도 hydration 준비와 공통 pending 잠금을 적용했다. 실제 요청을 보류하고 확인 dialog를 Escape로 닫아도 다른 변경 행동이 잠긴 채 유지되며, 보류를 해제하면 실제 서버 마감이 완료되는 것을 시험했다. 참가가 저장되지 않는 것처럼 보였던 초기 두 브라우저 시험은 준비 전 클릭 문제였고, 실제 PG의 참가·탈퇴 명령 결함으로 판정하지 않는다.
- 별도 acceptance executor: 모집 브라우저 전체 **6/6** 통과 뒤 추가한 pending·필드 오류·모바일 표적 **3/3**, KST 경계 **3/3**과 타입·린트·diff가 통과했다. 필드 오류의 ARIA 연결, 초안 보존, 모바일 마지막 제출의 포커스와 고정 탐색 위 노출을 확인했다. 최종 전체 회귀는 독립 verifier가 새로 실행한다.
- 테스트 fixture의 PC/360px 스크린샷 네 장을 main이 확인했다. 공통 상태·참가자·행동이 읽히고 가로 넘침이 없었다. 캡처 중의 caret 스타일 경고는 screenshot 도구의 DOM 변경으로 구분했으며 준비 후 `caret: initial` 캡처에서는 재현되지 않았다. 제품 코드에 도구 전용 스타일을 추가하지 않았다.
- 상세 조회 실패→재시도는 acceptance 단계에서 미검증으로 남겼다. 새 `t07_web_verifier_r1`에게 전용 DB의 통제된 실패와 복구를 포함한 실제 실행 근거를 요청했다. 실제 Discord/Steam 자격증명과 개발 DB는 시험에 사용하지 않았다.

### T07b 독립 구현 검증 1라운드 — FAIL

- `t07_web_verifier_r1`: 실제 PG **14개 파일 96/96**, 타입·린트·디자인·diff·build/production smoke와 client bundle 경계는 통과했다.
- 전체 Chromium은 **29 통과/2 실패**였다. 기존 games/ui 시험이 홈의 옛 게임 찾기 링크와 비활성 생성 버튼·준비 중 문구를 기대했다. 새 모집 흐름은 통과했지만 전체 CI 기준을 만족하지 않아 병합하지 않는다.
- [1라운드 근거](findings/web-verification-r1.md)를 보존한다. 기존 시험을 실제 생성·검색 동선에 맞추고, 아직 실행하지 않은 상세 DB 조회 실패→복구도 전용 DB에서 검증한 뒤 새 verifier의 2라운드를 진행한다.

### T07b 독립 구현 검증 2라운드 — PASS

- 새 `t07_web_verifier_r2`가 T07b 웹 AC6과 T07a 회귀를 함께 직접 검증해 **PASS**로 판정했다. 실제 test PG 전체 **14개 파일 96/96**, Chromium **32/32**, 타입·린트·디자인·diff·build/production 검사와 client bundle의 서버 코드·비밀값 표식 검사가 모두 통과했다.
- 실제 전용 DB에서 조회 테이블을 임시 이름으로 바꿔 오류를 주입하고, 한국어 오류 카드→테이블 복구→재시도 성공을 확인했다. migration 0000–0006 재실행과 `events` 복원·임시 테이블 부재도 직접 확인했다. 제품 RPC의 성공 결과를 mock하지 않았다.
- [2라운드 실행 근거](findings/web-verification-r2.md)를 보존한다. 실제 Discord 도착과 Steam API 키 호출은 해당 b 단계에 남아 있으며, 시간 입력 편집은 T08에서 이어서 구현한다.

## T07b PR #33 병합

- 공개 전 T07b 커밋 하나를 T07a squash main 위로 옮겼으며 전후 tree `12b83fe710484a9ce90f65926ea7c15cd44e7c41`이 같음을 확인했다.
- head `98d5758beba5e68548f9cb7519e5171750db6b9c`의 [CI 41890934647](https://github.com/mskwon1/game-schedule-arrange/actions/runs/41890934647)가 성공했다. PR #33은 main `3b074b4a0ec0771b1e6828006f55af90fae5d340`로 병합됐고 이슈 #7의 CLOSED도 API로 확인했다.
- T07의 서버·웹 범위를 완료했다. 다음 시간 입력 작업의 검토된 계획을 이 main 위로 옮겼으며 색인 충돌은 최신 T07 상태와 T08 계획 항목을 모두 보존해 해결했다. 실제 제공자 b 조건은 완료로 바꾸지 않는다.

## 병합본 로컬 미리보기

- 최종 검증한 T07b 빌드를 별도 로컬 실행 경로로 복사하고 개발 DB에 추가 migration 0006을 적용했다. 대상은 localhost:55432의 game_schedule로 검증했으며 기존 회원·세션·동의 설정은 유지했다.
- 기존 T06 미리보기 프로세스의 전체 명령을 확인한 뒤 해당 프로세스만 종료하고 T07을 localhost:3000으로 실행했다. `/status` 200, 비로그인 `/settings`와 `/parties/new`의 로그인 307 이동을 확인했다.
- 실제 Steam 목록이나 참가자 데이터를 시험용 값으로 채우지 않았고 제품 알림 작업자는 시작하지 않았다. 실제 제공자 b 검증의 완료 근거로 사용하지 않는다.
