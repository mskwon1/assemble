# 검증 기록 — T08 / #8

## 구현 계약 구체화 — 2026-11-05

T07의 실제 schema·receipt에 맞춰 ADR-0002와 TDD/TASKS를 구체화했다. 별도 architect의 최소 재사용·초안/제출 모델 권고를 반영했으며, 제품의 기본 24시간 기한을 기간 끝으로 자동 단축하는 제안은 채택하지 않았다. 문서 검토와 T07b 병합 전 T08 앱 구현을 시작하지 않는다. 아래 과거 PASS는 이번 변경의 판정이 아니다.

- 새 문서 검토 `t08_notes_verifier_r1`: **FAIL**. 저장·명령 정책은 일관되지만 README 문서 표/PRD 결정 로그의 새 ADR 연결과 새 규칙별 실행 검증 기준이 빠졌다. 링크를 추가하고 TDD §9와 TASKS에 빈 제출·receipt/rollback·기한 재활성화 범위·draft-only 승계 및 실제 브라우저 검증을 연결했다. [1라운드 근거](findings/plan-verification-r1.md)를 보존하고 새 verifier의 2라운드를 진행한다.
- 새 `t08_notes_verifier_r2`: **PASS (2라운드)**. 새 ADR의 추적과 명령·저장·재활성화·기간 변경의 실제 검증 기준이 현재 T07/T06 계약과 일치함을 확인했다. [2라운드 근거](findings/plan-verification-r2.md)를 보존하고 ADR-0002를 Accepted로 전환했다. T07b 병합 전에는 앱 구현을 시작하지 않는다.

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T08의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

아직 수행하지 않았다. 이 문서의 PASS는 계획 검토이며 앱 기능, 실제 제공자 연동, PR 병합을 의미하지 않는다. 구현 후 실행 명령·결과와 독립 verifier·코드 리뷰를 추가한다.

## T08 구현 계약 구체화 — 재검토 대기

- FullCalendar 공식 문서 근거, 초안/제출본 분리, 빈 응답, UTC/30분 정규화, 현재 참가자 교집합, 기한 연장과 미발송 작업 정책을 구체화했다.
- TASKS 개요에 잘못 복제된 T07의 PR 분할 문장은 제거했다. T08 자체 AC나 PR 범위는 바꾸지 않았다.
- 새 구체화의 독립 문서 검토를 통과하기 전 T08 구현은 시작하지 않는다.

## 현재 계획 전환

#20의 Discord 단일 신원·완성형 웹 계약과 현재 문서 변경을 독립 검토 대상으로 추가한다. 이전 문서 PASS를 이번 변경의 검증으로 간주하지 않는다. 앱 구현은 재개하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 2026-11-05 저장·명령 계약 검토와 구현 시작

- [문서 1라운드](findings/plan-verification-r1.md)의 추적 링크·회귀 기준 누락을 보완하고 [새 verifier의 2라운드](findings/plan-verification-r2.md)에서 PASS를 받았다. ADR-0002를 Accepted로 전환했다.
- 선행 T07b PR #33의 병합 main `3b074b4` 위에 계획 커밋 `4081366`을 옮겼고 저장 모델·서버 명령 구현을 시작했다. 실제 수용시험은 별도 담당이 작성한다. 서버/웹 실행 결과가 아직 없으므로 AC는 완료로 바꾸지 않는다.

## T08b 웹 계약 검토

- 2026-11-05 사용자가 “허용할게 통과하면 계속 진행해줘”라고 답해 이번 T08b 문서에 한해 추가 독립 검토 1회를 허용했다. 새 verifier `t08_web_contract_r3`가 보완본을 검토한다. 기존 두 FAIL 기록을 보존하며, PASS 전에는 웹 구현을 시작하지 않는다.
- [3라운드 최종 판정](findings/web-contract-verification-r3.md)은 **PASS**다. 처음 지적한 초 표기 누락은 기존 계약이 거절되는 형식을 요구하지 않고 ISO 변환·UTC 정규화를 이미 정한다는 실제 parser probe를 통해 구현 주의사항으로 정정됐다. 문서 수정 없이 같은 검토의 판정을 재평가했다. 서버 PR #34 병합 main `136b857`에서 웹 브랜치를 만들고 구현을 재개한다.

## T08b 초기 구현과 수용시험 보완

- 초기 연결의 전체 Vitest 117개와 기존 포함 Chromium 33개는 통과했으나 실제 캡처에서 FullCalendar CSS 미적용을 확인했다. 새 브라우저 시험은 route 연결 중심이었으며 전체 웹 AC 통과로 세지 않았다.
- v7 공식 CSS/theme plugin과 locale/API를 대조해 실제 grid를 복구했다. 자정 통과 직접 입력의 추가/수정/저장/제출/삭제를 실제 PG 브라우저로 확인했다. main도 360px 실제 캡처를 열어 확인했다.
- 초기 빈 응답 제출 비활성화, 성공 후 reload, 같은 과거 payload의 command ID 재사용, 읽기 실패를 not-found로 표시하는 경계, 방장 확인 화면을 보완했다. 다른 구현 담당의 분리된 worktree에서 pointer/keyboard·교차 시간대·실패/회차 변경 뒤 초안 보존 수용시험을 작성한다. DB/build/3100 실행은 한 담당씩 순차 진행한다.
- route 보완 담당의 표적 서버/단위 16개·브라우저 3개·타입/린트/build 통과를 기록한다. 전체 수용시험과 별도 구현 verifier·소스 리뷰 전에는 웹 완료나 이슈 완료로 처리하지 않는다.

- [웹 계약 1라운드](findings/web-contract-verification-r1.md)는 방장 기한·기간 폼과 독립 route 선택의 구체화 부족으로 FAIL이다. 입력 시간대·영향 확인·실패 값 보존을 보완했고 설치된 route generator로 독립 route의 실제 ID·URL·root parent를 확인했다.
- 새 verifier에게 보완한 계약을 다시 요청한다. 이 검토는 T08a 서버 구현의 기존 PASS를 대체하지 않으며 웹 구현을 시작하기 위한 문서 검증이다.

- [웹 계약 2라운드](findings/web-contract-verification-r2.md)는 timezone 없는 datetime-local 입력을 offset ISO로 바꾸는 규칙의 명시가 부족해 FAIL이다. KST 벽시계 → +09:00 ISO 직렬화, 기존 기한의 KST 표시, 브라우저 기본 시간대에 의존하지 않는 교차 시간대 시험을 보완했다.
- CONTRIBUTING의 두 라운드 제한에 따라 T08b 구현은 보류한다. 보완 문서의 추가 독립 검토가 필요한 상태이며 기존 서버 계약을 구현하는 T08a는 계속한다. 두 번째 판정을 자체적으로 PASS로 바꾸지 않는다.

## T08a 구현·수용시험 진행

- 구현 담당은 초기 소스의 typecheck/lint/build와 전체 104개 시험 통과를 보고했다. 기존 자동검사의 성공 근거로만 기록하며 전체 AC를 완료 처리하지 않는다.
- main이 최종 소스를 계약과 대조해 탈퇴자의 제출 집계와 미발송 요청의 기한 갱신 누락을 지적했다. 별도 acceptance 담당이 실제 PG 회귀시험을 추가해 두 결함을 재현했다. 탈퇴 후 제출 수가 현재 인원보다 크게 남고, 기한 연장 후 scheduled/retry_wait 요청의 만료 시각이 이전 값으로 남았다. 구현 담당에게 수정과 재실행을 요청했다.
- main은 예정된 좁은 helper 분리, 화면에 필요한 본인 참여 ID·기간·참가자 상태·허용 행동 DTO, 초안 저장 시각 갱신도 미완성임을 확인했다. 독립 소스 리뷰를 함께 진행하며 외부 caller rollback·동시 처리·기간 변경 승계·알림 무효화의 추가 수용시험을 작성한다.

## T08a 독립 구현 검증 1라운드 — FAIL

- 보완 소스의 [acceptance 실행](findings/backend-acceptance.md)은 표적 14/14, 전체 16개 파일 110/110, 타입·린트를 통과했다. 독립 verifier도 같은 시험과 migration·build/production·기존 Chromium 32/32·client bundle 경계를 새로 확인했다.
- 이후 소스 리뷰의 `paused_provider` 누락을 독립 verifier가 실제 PG로 재현했다. 방장이 기한을 연장해도 해당 미발송 작업의 `expires_at`이 이전 값으로 남아 **FAIL**로 판정했다. [1라운드 원본 근거](findings/backend-verification-r1.md)를 보존한다.
- 복구 가능한 blocked/paused 상태와 leased 작업까지 기한 갱신 범위를 대조한다. 기존 운영자 재시도에서 기한을 검사하는 blocked_unsupported_kind도 포함하고, delivered·failed_terminal·다른 취소는 유지한다. leased 작업은 전송 준비 때 현재 행의 기한을 읽고 기존 잠금 순서를 유지하도록 TDD에 명시했다. 작업자와 기한 변경을 함께 실행하는 회귀시험을 추가한 뒤 새 verifier의 2라운드를 진행한다.
- 기한 보완 뒤 acceptance는 표적 16/16, 전체 112/112와 타입·린트를 통과했다. 이어진 [새 소스 리뷰](findings/backend-final-review.md)는 같은 상태 목록 누락이 회차 교체·탈퇴·전체 취소의 요청 무효화에도 남아 있다고 지적했다. 독립 구현 2라운드에 들어가기 전 이 세 경로와 lease token 해제를 함께 수정·검증한다. 이미 시작한 외부 HTTP를 되돌리는 보장은 추가하지 않는다.
- 무효화 보완 후 acceptance는 표적 **18/18**, 전체 **16개 파일 114/114**, 타입·린트를 통과했다. 기간 변경의 provider 중지, 탈퇴의 unsupported, 전체 취소의 leased 상태와 token 해제, 이미 시작한 대역 전송의 늦은 결과가 취소 상태를 덮지 않는 사례를 포함한다. 수정된 소스의 독립 재리뷰는 **APPROVE**다. 새 구현 verifier의 2라운드 전체 실행을 진행한다.

## T08a 독립 구현 검증 2라운드 — PASS

- 새 `t08_backend_verifier_r2`가 현재 소스를 직접 실행해 서버 범위를 **PASS**로 판정했다. 실제 PG 표적 **18/18**, 전체 **16개 파일 114/114**, 기존 Chromium **32/32**, 타입·린트·디자인·diff·build/production smoke를 통과했다.
- R1의 provider-paused 만료 갱신과 leased snapshot 경합, 회차 교체/탈퇴/전체 취소의 상태 무효화, 늦은 완료 덮어쓰기 방지를 실제 PG + 대역 Discord로 확인했다. migration 재적용과 public bundle의 DB/Node/비밀값 표식 부재도 직접 검사했다.
- [2라운드 실행 근거](findings/backend-verification-r2.md)를 보존한다. main은 변경 문서의 로컬 링크 84개가 존재하고 개인 작성자·github.com remote임을 확인했다. 전체 T08 완료는 FullCalendar 웹·Server Functions·입력 route 검증 이후이며, 실제 DM/Steam 호출의 미완료 조건을 바꾸지 않는다.
- 커밋 전 두 worker 경합 시험의 짧은 시간 의존을 deferred 신호와 실제 DB lease·시각 확인으로 보완했다. 같은 독립 verifier가 변경 시험 **18/18**, 타입·린트·diff를 재확인해 PASS를 유지했다. main이 105개 검증 입력의 해시를 대조해 앱·스키마는 이전 전체 검증 뒤 그대로이고 해당 시험 파일만 바뀌었음을 확인했다. stage에서 실제 비밀값·환경 파일·회사 호스트가 없음을 검사했다.

## T08b 실제 브라우저 수용시험 — 진행 중

- 추가 수용시험에서 기간 변경이 DB의 새 회차를 만들지만 주소의 roundId는 이전 값으로 남는 결함을 재현했다. 새 회차 이동·초안 초기값과 요청 실패 복구를 보완 중이다. A→B→A 저장의 최초 실패는 저장 완료 전 DB를 읽은 시험 동기화 오류였고, 성공 안내를 기다린 표적 실행은 통과했다.
- 달력 시험에서 v7 event의 `classNames`가 무시되어 공통 시간 표시가 없는 결함을 재현했다. 설치된 타입의 `className`으로 수정했다. 편집 중 목록 순서가 바뀔 때 다른 항목을 수정할 수 있는 인덱스 경계와 창 크기 변경 시 보기 선택 초기화도 함께 보완한다.
- UTC/미국 시간대, 빈 제출/기한 연장, 요청 실패의 입력 보존·동일 재시도, 저장 성공과 조회 실패 구분, 이전 회차 초안 복구를 실제 세션·PG로 시험한다. 아직 전체 실행과 독립 구현 검증을 통과하지 않아 웹 완료로 기록하지 않는다.

## T08b main 통합 검증 — 독립 verifier 대기

- 담당자의 실제 세션/PG 수용시험 10개와 달력 조작 시험 3개가 통과했다. 추가 홈 오류 복구 시험은 최초에 자산 요청까지 차단한 시험 결함을 고쳤고, 이후 드러난 SSR 직후 재시도 버튼의 hydration 경계를 수정했다. 업무 성공 응답을 mock하지 않았다.
- 최종 main 전체 실행: `TEST_DATABASE_URL=… pnpm test` **17개 파일 117/117**, `CI=true pnpm exec playwright test --retries=0` **49/49 (35.7초)**. 실제 Server Functions를 통한 pointer 선택/이동/resize의 저장값 변경, 키보드 추가/수정/삭제/빈 제출, UTC/미국 시간대 입력, 새 회차 URL과 초안 보존을 포함한다.
- 타입·전체 lint·design 생성 검사·diff·build/production smoke를 통과했다. public JavaScript 30개에서 pg protocol/connection string, Node fs/net/tls와 자격 증명 환경 이름 표식이 없었다. 마지막 홈 변경 뒤 빌드·실행/migration 재적용도 다시 수행하고 별도 verifier가 최종 소스로 재확인한다.
- main이 실제 hydration 뒤 데스크톱과 360px 캡처를 직접 열어 한국어 달력, 개인/공통 구간의 읽을 수 있는 색·텍스트, 모바일 일 보기와 직접 입력·관리 폼을 확인했다. 고정 행동 영역은 저장/제출 두 개다.
- [독립 소스 리뷰](findings/web-source-review.md)는 수정 후 **APPROVE**다. 전체 동작의 별도 verifier 판정, PR/CI/병합 전이므로 README/INDEX/TASKS는 리뷰이며 전체 완료 수는 0/1이다. 실제 Discord/Steam 미완료 항목은 별도 이슈에 유지한다.

## T08b 독립 구현 검증 — PASS

새 verifier가 최종 소스에서 전체 **117/117**, Chromium **49/49 (36.0초, 재시도 없음)**, 타입·린트·design·diff·build/production 2회·migration·client bundle을 직접 실행해 PASS를 판정했다. [실행 근거](findings/web-verification.md)에 AC 대응과 최종 해시를 보존했다. main은 주요 8개 소스/시험 해시 일치와 원래 사용자 작업 폴더 60/60 파일 보존을 확인했다. PR/CI/병합 단계로 진행한다.

## T08b PR 병합

[PR #35](https://github.com/mskwon1/assemble/pull/35)의 head `72f1aa36c3f32058f5f1bbe2be3fe5c19ae8db2d`에서 [CI 41955433815](https://github.com/mskwon1/assemble/actions/runs/41955433815)가 SUCCESS다. CI의 Chromium 49개도 모두 통과했다. 2026-11-05 02:34:52 UTC에 main `0a4c4bba1a67c975bc9e1691583d70960c71b1c7`로 squash 병합됐다. 서버 PR #34와 웹 PR #35가 전체 T08 수용기준을 충족해 완료 처리한다.

## 2026-11-14 제출 길이 계획 R1

별도 verifier `availability_duration_plan`은 순수 helper의 구체적 경로/입출력·열린 화면의 시계 경계·README/INDEX 상태를 명시하도록 FAIL 판정했다. 구현은 시작하지 않았다. TDD에 구체적 browser-safe 파일/now 주입/제출 클릭 재검증/exact replay 위치를 추가하고 README/INDEX 상태를 후속 구현중으로 맞췄다. 새 verifier로 R2를 진행한다.

## 2026-11-14 계획 R2 PASS

새 verifier `availability_duration_plan_r2`가 R1 보완을 실제 코드에 대조해 PASS했다. 순수 모듈 경계, 명시적 now 주입, 클릭 시 재검증, exact replay 보존, README/INDEX와 디자인 동기화를 확인했다. ADR-0003을 Accepted로 확정하고 후속 구현을 시작한다.
## 2026-11-14 구현 검증 기록

- `availability-duration.ts`의 순수 검사와 서버 제출 전 검증, 웹 비활성화·클릭 직전 시계 재검사를 구현했다. 초안 저장과 명시적 빈 응답은 유지한다.
- 승인된 IPv6 55433 격리 DB에서 표적 23/23, 전체 서버 365/365 통과. 짧은 초안 저장, 불연속 합산 거부, 이전 초안/제출 보존, 맞닿은 구간 병합, 시간이 지난 명령의 exact replay를 확인했다.
- 수정한 브라우저 표적 1/1 통과: 자정을 넘는 30분 입력 차단 → 초안 저장 → 60분 확장 → 브라우저 시계 경과 시 클릭 차단 → 시계 복원 후 제출 → 명시적 없음 확인/제출.
- 첫 전체 브라우저 실행은 117/118이었다. 기존 missing-bot 시험이 개인 `.env.local`의 봇 설정을 읽어 일반 발송 실패로 응답했다. `playwright.config.ts`의 시험 서버에 `DISCORD_BOT_TOKEN: ''`를 명시해 제공자 설정을 격리했다. assertion은 그대로 유지했고, 새 전체 실행에서 118/118(retries=0) 통과했다. 로컬 로그는 `/private/tmp/duration-browser-final-isolated.log`다.
- typecheck, lint, build, production smoke, design sync check, diff check 통과. 브라우저 번들의 `node:` 검색 결과는 React/Router의 객체 속성뿐이며 `pg-pool`/`pg-protocol`은 없었다.
- 로컬 수정본을 재시작해 `/login` HTTP 200 확인. 기존 개발 HTTPS 주소는 두 번 모두 DNS 해석 실패로 외부 확인을 완료하지 못했다. 실제 Discord 동의 성공은 별도 D03 기록이며 새 UI의 실제 사용자 시험을 대신하지 않는다.

## 독립 구현 검증 — 2026-11-14

별도 verifier `availability_duration_implementation`의 최종 판정은 PASS다. 같은 최종 소스에서 서버 365/365(44 files), 브라우저 118/118(retries=0), typecheck/lint/design/diff check를 재실행했다. 순수 helper의 브라우저 경계, 저장 전 검증 위치와 exact replay, 초안/기존 제출 보존, 빈 응답, 실제 시계 경과 클릭 가드를 소스와 시험으로 대조했다. main의 build/production smoke 근거를 함께 확인했다. 생성된 기존 D04 스크린샷은 복원했다.

자동 검증은 완료됐으며 실제 사용자 새 UI 재시험과 외부 HTTPS 복구는 별도다. 브라우저 실행에 ResizeObserver 및 의도적으로 중단한 fetch 로그가 있었으나 118개 assertion은 모두 통과했다. PR CI와 기본 브랜치 병합 전까지 README 상태는 리뷰로 둔다.

## PR 병합 — 2026-11-14

PR [#53](https://github.com/mskwon1/assemble/pull/53)은 최신 head `3dae379`의 [CI 43589363068](https://github.com/mskwon1/assemble/actions/runs/43589363068)에서 서버 365/365·브라우저 118/118(재시도/불안정 시험 없음) 및 타입/린트/빌드/production 검사를 통과하고 main `f80f420b795bab80a0140dfa4c4501d4f4b149f7`에 병합됐다. 이슈 #8의 후속 수정을 완료했다. 실제 D03 거절·재조율 등 잔여 제공자 시험은 해당 작업에서 계속 추적한다.

## PC 주간 시간 칠하기

30분 칸 24px와 금요일 밤부터 같은 열의 다음 날 새벽까지 이어지는 선택을 확인했다. 로스앤젤레스 시간대로 실행하는 Chromium에서 2100년 12월 31일(금)과 2101년 1월 1일(토)의 23:00~다음 날 01:00을 역방향 드래그 한 번으로 지정했다. 구간 일부 지우기·실행 취소·새벽 보기에서 동일한 선택·키보드 입력·기간 마지막 날 밖의 비활성 칸을 확인했다. 초안 저장 후 새로고침하고 제출했을 때 PostgreSQL에 두 구간이 각각 14:00~16:00 UTC로 남았다. [주간 입력 화면](screenshots/week-paint-night.png)

독립 설계 검토를 통과했다. 구현 검토에서 기한이 지난 시간표의 공통 시간으로 이동하는 동작과 직접 입력 중인 새 날짜·시각의 보존을 보완했다.

2026-12-03에 단위·통합 시험 543개, 브라우저 시험 175개, 운영 빌드 브라우저 시험 1개를 통과한 뒤 병합 커밋 `52acc79`를 배포했다. Lambda 코드 해시, CloudFront 시간 입력 페이지 자산, HTTPS 상태 응답을 확인했다. [PR #155](https://github.com/mskwon1/assemble/pull/155) · [CI 실행](https://github.com/mskwon1/assemble/actions/runs/47123365923)

운영 QA 모집의 저녁 보기에서 금요일 열의 네 칸을 차례로 선택했다. 선택 요약에는 2026-12-11 23:00 (금)부터 2026-12-12 01:00 (토)까지 한 구간이 표시됐다. 실행 취소 네 번 후 선택은 비었고 제출 현황은 5명 중 4명이었다. 초안 저장과 제출은 위의 격리된 PostgreSQL 시험에서 검증했다.

### 기본 화면과 시간대 선택기

A4의 요구사항, 편집 동작, 검증 항목은 구현 전에 독립 검토를 통과했다. Chromium의 360·390·430·1024·1280px 화면에서 기본 목록과 폼이 숨겨지고 상단 ‘직접 입력’을 키보드로 여닫을 수 있음을 확인했다. PC 두 너비에서 좌우 패딩과 화살표 공간을 제외한 내용 폭이 가장 긴 옵션의 실제 글자 폭보다 6px 이상 넓었다. 달력의 내 구간을 눌러 직접 수정하고, 패널을 통한 초안 저장과 제출, 마감 후 조회·수정 제한을 포함한 관련 브라우저 시험 49개를 통과했다. [기본 시간표 화면](screenshots/week-paint-night.png)

독립 구현 검토와 CI의 브라우저 시험 177개를 통과하고 운영에 배포했다. 공개 CSS와 Lambda 해시를 빌드 결과와 대조했다. 운영 QA 모집에서는 목록과 수기 폼이 기본 화면에서 숨겨지고, 직접 입력을 열면 나타나며 다시 닫으면 접히는 동작을 확인했다. 확인 전후 모두 5명 중 4명 제출 상태였다. [PR #156](https://github.com/mskwon1/assemble/pull/156) · [CI 실행](https://github.com/mskwon1/assemble/actions/runs/47127568347)

### 드래그 중 시간 안내

A5 설계 독립 검토 후 Chromium에서 금·토 두 열의 23:00부터 다음 날 01:00까지 역방향 드래그 중 날짜별 2시간 안내와 제출 후 PostgreSQL의 실제 구간을 대조했다. 주 마지막 날은 기간 경계인 월요일 00:00에서 끝나는 1시간으로 표시됐다. 한 칸 30분, 지우기, 포인터 추적, 오른쪽·아래쪽 경계 배치, Escape 취소 후 초안 보존도 확인했다. [드래그 중 화면](screenshots/drag-hint.png)

독립 구현 검토 및 CI 브라우저 시험 178개가 통과했다. 2026-12-04 운영 배포 후 QA 모집에서 실제 드래그 도중 ‘금 23:00 → 토 00:30 · 1시간 30분’이 보였고, 한 칸 더 칠해 놓았을 때는 금요일 23:00부터 토요일 01:00까지 한 구간이 선택됐다. 실행 취소 후 선택한 시간은 비었고 제출 현황은 5명 중 4명이었다. [CI 실행](https://github.com/mskwon1/assemble/actions/runs/47135432135)

### 기본 구간과 연속 선택 표시

Chromium과 로컬 PostgreSQL로 시간표 시험 12개를 통과했다. PC 화면 두 너비에서 기본 24칸은 한국 시간 12:00부터 23:30까지였고 선택은 비어 있었다. 금요일 마지막 칸을 키보드로 선택했을 때 종료 시각은 토요일 00:00이었다. 저녁 보기로 바꿔도 해당 선택을 유지했다. [기본 화면](screenshots/week-noon.png)

금요일과 토요일에 걸쳐 날짜별 두 시간을 칠할 때 여덟 칸이 채워지고 두 시작 칸에만 체크가 보였다. 중간을 지우면 네 구간으로 나뉘어 체크도 네 개가 됐다. 드래그 중과 놓은 후 모두 확인했고, 별도 검토자가 요구사항과 구현, 시험 결과를 대조했다. [드래그 화면](screenshots/drag-hint.png)

2026-12-04 운영 QA 모집에서 처음 열린 시간표의 첫 행은 12:00, 마지막 행은 23:30이었다. 금·토 14:00~16:00을 한 번에 드래그했을 때 여덟 칸에 색이 채워지고 각 날짜의 14:00에만 체크가 보였다. 실행 취소 후 선택은 0칸, 제출 현황은 5명 중 4명이었다. 운영 빌드 시험 1개와 전체 브라우저 시험 177개가 통과했다. [PR #158](https://github.com/mskwon1/assemble/pull/158) · [CI 실행](https://github.com/mskwon1/assemble/actions/runs/47144583484)

### 개인 시간 입력 화면

[Stitch 프로젝트](https://stitch.google.com/projects/9723984342428622658)에 개인 입력 페이지의 구조를 전달하고 데스크톱 1280px·모바일 360px 시안을 생성했다. 기존 모바일 화면에서는 계정·관리 버튼과 제목 카드가 달력을 첫 화면 아래로 밀었다. 새 화면은 계정과 방장 메뉴를 접고, 게임명·내 상태·플레이 기간을 모았다. 1200px부터 제출 현황을 옆에 두고 1024px에서는 주간 시간표 너비를 확보한다. 좁은 화면은 일간 달력이 먼저 온다.

설계와 구현을 독립 검토했다. 제출 뒤 초안을 수정할 때 ‘변경 후 미제출’을 표시하며 과거 성공 메시지를 해제한다. 저장 후 서버 상태를 갱신하지 못한 경우 재시도로 회복되면 오류 표시가 사라진다.

| 화면 | 변경 전 | 변경 후 |
| --- | --- | --- |
| 1280px | [이전 PC](screenshots/input-before-1280.png) | [새 PC](screenshots/input-after-1280.png) |
| 360px | [이전 모바일](screenshots/input-before-360.png) | [새 모바일](screenshots/input-after-360.png) |

로컬 PostgreSQL·Chromium에서 관련 브라우저 시험 65개를 재시도 없이 통과했다. 1280px에서는 5명 중 4명이 제출한 진행률을 시간표 옆에, 1024px와 360px에서는 시간표 다음에 표시했다. 360px에서 실제 일간 달력 셀과 제출 버튼이 첫 화면에 보였고 계정 메뉴 열기와 Escape 복귀를 확인했다. 마감된 회차, 빈 제출, 공통 시간 왕복, 초안 저장 및 기한 연장도 검증했다.

12월 4일 [PR #160](https://github.com/mskwon1/assemble/pull/160)을 병합해 `ea7dbba`를 운영에 배포했다. GitHub Actions [장애](https://stspg.io/ty2lj8g7ps5q) 중 원격 PR 검사 실행이 생성되지 않아 로컬에서 타입·린트·디자인 동기화, 테스트 543개, 운영 빌드 브라우저 시험 1개, Terraform 4개를 검증했다. 전체 브라우저 시험 179개 중 177개가 첫 실행에 통과했다. 모집 상세를 불러오지 못한 360·430px 종합 시험 두 개는 같은 커밋에서 다시 실행해 모두 통과했다. 최초 실패의 원인은 특정하지 못했다.

운영 Lambda 3개의 코드 해시와 CloudFront의 CSS 및 시간 입력 페이지 에셋을 배포본과 대조했다. 하면하지 QA 2의 스타듀 밸리 모집에서 5명 모두 제출한 상태로 ‘내 시간표 보기’를 열어 개인 제출 상태, 기한, 계정 메뉴의 키보드 복귀를 확인했다. 360×844 화면에서 일간 달력 시작점은 위에서 460px, 하단 버튼 시작점은 784px였고 가로 넘침은 없었다. 운영 응답을 저장하거나 제출하는 조작은 하지 않았다.

## 방장의 참가자별 제출 현황

실제 PostgreSQL로 초안 저장, 빈 시간 제출, 기한 경과, 방장 양도 직후의 조회, 이전 회차·나간 참가자 처리를 확인했다. 일반 참가자의 시간 입력 응답에는 다른 사람의 이름과 제출 상태를 포함한 명단이 없다. 관련 통합 시험 19개가 통과했다.

두 세션에서 참가자가 빈 시간을 제출한 다음, 방장이 현황을 갱신하면 해당 이름이 제출 완료로 이동하고 편집 중인 구간을 유지하는지 확인했다. 키보드로 명단을 열고 좁은 화면에서도 그룹명을 읽을 수 있었다. 전원이 제출한 공통 시간표에서 전체 명단이 제출 완료로 표시됐다. 관련 브라우저 시험 29개와 타입·린트·디자인 동기화 검사, 독립 설계 및 구현 검토를 통과했다.

[PC 제출 현황](screenshots/host-submission-roster-1280.png) · [모바일 제출 현황](screenshots/host-submission-roster-360.png)

## 연속 시간표

헤드리스 Chromium에서 정오가 고정 날짜 헤더 바로 아래에 보이는지 확인했다. 휠로 지난 시각으로 이동하고 주를 바꿔도 스크롤 위치가 유지됐다. 드래그를 유지한 채 휠로 내렸을 때 포인터 아래 칸까지 칠해졌고, 가장자리 자동 스크롤과 Escape 취소도 확인했다.

금요일 밤부터 토요일 새벽까지 입력한 실제 한국 시각을 저장 후 재조회했다. 부분 삭제와 되돌리기, 기간 마지막 자정, 하루 모집의 48칸, 읽기 전용 공통 시각 이동을 확인했다. [정오 화면](screenshots/continuous-noon.png) · [자정을 넘겨 칠한 화면](screenshots/continuous-night.png)

## 2026-12-04 후속 화면 설계

독립 사전 검토 PASS. 기존 PRD·TDD·웹 계약·검증 태스크의 연결과 구현 경로를 확인했다. 종료 당시 권한 경계는 PostgreSQL에서 원본 timestamp와 참여 ID로 비교한다.

Chromium 주간 칠하기에서 자정을 넘는 구간 상세, 30분 한 칸과 구간 전체 삭제, 드래그 부분 삭제와 실행 취소, 실제 시간 저장·재조회가 통과했다. 모바일 터치와 키보드로도 같은 상세와 삭제를 확인했다. [검증 화면](../../../src/assets/guide/time-entry.webp)

## PC·모바일 날짜별 칠하기

360px Chromium의 터치 입력으로 스크롤, 한 칸 탭, 기존 구간 상세·삭제, 드래그 취소와 실행 취소를 확인했다. 기기 시간대가 로스앤젤레스여도 한국 시간 월·화 20–22시를 칠해 저장하면 DB에는 날짜별로 두 시간씩 두 구간이 남는다. [모바일 입력 화면](screenshots/touch-week-paint.png)
