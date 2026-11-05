# 검증 기록 — T11 / #11

## 2026-11-05 구체화 문서 검토

- 독립 `t11_plan_verifier_r1`: **조건부 PASS**. PRD AC1–AC5 ↔ TDD §6–§9 ↔ TASKS/WEB-CONTRACT, 방장 선택 재오픈·재마감 때 새24h/draft-only·현재 확정 시간 보존·새 참여/agree/알림 원자성·직접 PG/브라우저 경합 근거를 확인했다.
- 작성 중인 T09 `service.ts`, command/finalizer와 migration 0005–0008에서 실제 event lock·receipt·현재 참여 유니크·제안/응답·의미 키를 대조했다. T10 reminder helper는 아직 없으며 병합 뒤 실제 signature/finalizer hook/cancellation 상태/캘린더 DTO와 정렬해야 한다.
- 추가 소스 대조 조건: 닫힌 current round 포인터가 재마감의 draft 원본으로 보존되고 활성 입력 회차로 소비되지 않는지 확인한다. 새 회차와 요청은 재오픈 시점이 아니라 재마감 때 생성한다.
- README 6개 메타와 INDEX 상태/요약/날짜, 기존 Accepted ADR-0001 본문 보존, diff check를 확인했다. main은 새 ADR-0002의 상태만 Accepted로 바꿨다.
- 실제 앱·DB·브라우저·제공자 시험은 실행하지 않았다. 이 판정만으로 선행 구현을 건너뛰거나 T11을 시작/완료 처리하지 않는다.

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T11의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

아직 수행하지 않았다. 이 문서의 PASS는 계획 검토이며 앱 기능, 실제 제공자 연동, PR 병합을 의미하지 않는다. 구현 후 실행 명령·결과와 독립 verifier·코드 리뷰를 추가한다.

## 현재 계획 전환

#20의 Discord 단일 신원·완성형 웹 계약과 현재 문서 변경을 독립 검토 대상으로 추가한다. 이전 문서 PASS를 이번 변경의 검증으로 간주하지 않는다. 앱 구현은 재개하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 착수 조건 충족 — 병합 소스 대조

2026-11-05 main `1dfd7a523b1451001491314f1bf83c3d9b4433f2`에서 독립 explore `t11_merged_source_alignment`의 read-only 결과와 main의 service/server/helper 읽기를 대조했다. TDD의 병합 소스 대조 절에 실제 helper signature, 6개 recoverable 상태/lease, 닫힌 회차 가드, final DTO snapshot 보강을 기록했다. 기존 거절 재조율과 모집 재오픈은 분리한다. 조건부 계획 PASS의 남은 소스 대조 조건을 충족했다. 새 제품 결정이나 Accepted ADR 본문 수정은 없다. 착수 전 타입 검사·린트(경고 0)도 통과했다.

## 구현 담당·main 실행 근거 — 독립 구현 판정 전

- `t11_web_test_completion`: 전용 브라우저 7/7, 전체 브라우저 72/72 통과. 실제 PG/session/Server Functions를 사용했고, 응답 유실만 실제 서버 처리 뒤 연결을 끊어 시험했다. UTC/Los Angeles의 동일 KST 날짜·밤샘 종료일, 360px·키보드·SSR/새로고침/client 이동을 포함한다.
- main은 실제 360px 화면을 보고 두 열 일정 요약/좁은 버튼의 줄바꿈을 발견했다. 작은 화면 한 열 배치를 적용한 뒤 전용 7/7을 재실행하고 활성 버튼 캡처를 다시 확인했다. 두 캡처를 screenshots에 보존한다.
- source-review 초기 REQUEST CHANGES 4건과 후속 DTO 시간 가드 1건은 수정 후 SOURCE APPROVE를 받았다. 원래 지적과 해결은 findings/source-review.md에 보존한다. 이것은 독립 구현 수용 판정과 별개다.
- main의 최종 `pnpm build`, `pnpm verify:production` 통과. DB 연결 없는 프로덕션 시작/보호 경로·종료 검사다. 브라우저 로그의 기존 ResizeObserver와 의도적 응답 유실 ECONNRESET은 제품 신규 결함으로 확정하지 않았으며 무오류 로그를 주장하지 않는다.
- DB 상태/고정 시계 시험과 별도 강제 잠금 순서 시험은 최종 실행 뒤 결과를 기록한다. 기존 9개 시험의 통과 뒤 일부 oracle를 보강했으므로 그 이전 결과로 최종 소스를 완료 처리하지 않는다.

### 최종 구현 담당 DB 검증

- 상태 전용 파일 10/10 통과: 이전 회차 save/이전 proposal answer의 실제 거절, 고정 시계의 엄격한 24h/1h 경계와 확정 안내 TTL, 같은 participation 초안 보존/재참가 분리, 6개 recoverable 상태의 취소/lease 해제와 terminal 이력 보존, 비방장/정원/취소/기간 종료/현재 제안 시작 경계를 직접 확인했다.
- 경합 전용 파일 8/8 통과: 서로 다른 연결의 contender PID가 `pg_blocking_pids`에서 holder PID를 가리키는 것을 확인한 뒤 잠금을 해제한다. 마지막 자리와 accept↔close/cancel 양쪽 순서, receipt 재생/충돌, trigger 실패의 전체 rollback, 기존 P/동의/캘린더·알림 row 보존을 검증한다. 시도 이력은 실제 schema의 outbox retry counter/timestamp를 의미하며 별도 attempt-history table이 있다고 주장하지 않는다.
- 모든 파일을 합친 `TEST_DATABASE_URL=<isolated test DB 55433> pnpm test`: **23 files / 165 tests PASS**. 이 시험은 실제 PostgreSQL이고 제공자 HTTP/실제 친구 DM을 실행하지 않았다.
- 앞선 판정/미완성 시험의 한계는 findings에 보존한다. main은 전달된 결과와 소스·캡처를 읽고 기록했으며, 다음 독립 구현 verifier가 수용기준/게이트를 별도로 재실행한다.

## 독립 구현 검증 1라운드

`t11_implementation_verifier_r1`은 AC1–AC5를 **PASS**로 판정했다. 직접 PG 18/18·전체 backend 23개 파일/165개, 전체 브라우저 통과 기록, 타입·린트·빌드·프로덕션 smoke·디자인 동기화·diff를 확인했다. 상세는 findings/implementation-verification-r1.md에 보존한다.

초기 전용 브라우저 실행에서 마지막 자리 경쟁의 즉시 DOM count가 `[0,0]`이었다. 그 직전 DB 인원/동의/리마인더 검사는 통과했고, 정확한 재실행과 5회 반복·전체 회귀는 통과했다. main은 이 실패를 재시도 없는 DOM count가 페이지 새로고침을 기다리지 않은 시험 결함으로 확인했다. 제품 성공 조건을 낮추지 않고 실제 승자/실패 화면의 갱신을 기다리는 assertion으로 고친 뒤 최종 시험 변경을 독립적으로 재검증한다. 최초 실패는 삭제하지 않는다.

## 최종 독립 구현 검증 2라운드

새 `t11_implementation_verifier_r2`가 **PASS**를 판정했다. 보강한 경쟁 시험은 DB에서 실제 승자를 정하고 승자의 갱신 화면·패자의 오류를 기다린다. 초기 경쟁을 없애거나 성공 조건을 약화하지 않았음을 확인했다. 직접 전용 E2E 3회 반복 **21/21**, 최종 전체 E2E stdout/종료 결과 **72/72**, backend **23 files/165 tests**, 타입·린트·빌드·프로덕션 smoke·디자인 동기화·diff/bundle 경계를 통과했다. 상세는 findings/implementation-verification-r2.md다.

main은 원 작업 공간의 기존 파일 SHA256 60건이 모두 그대로임을 재확인했다. 개인 Git 작성자와 github.com origin, 명시적 stage 대상을 확인한 뒤 커밋한다. T11은 PR 병합 전까지 리뷰이며 실제 Discord 예약 수신(T10b)과 이후 기능은 완료로 세지 않는다.

## PR 연결

구현 커밋 `631b2cc5b8974ac097dbed0cc5743a681ed12422`를 개인 origin에 올리고 PR #40을 생성했다. 문서의 PR/커밋 연결을 추가한 최종 head에서 CI를 확인한 뒤 병합한다. 현재 상태는 리뷰이며 이 시점에는 병합을 주장하지 않는다.

## 병합 확인

최종 head `7d0181d6099b993b37f21b76d16812b25d122064`에서 CI 42003228496 SUCCESS를 확인한 뒤 PR #40을 2026-11-05T09:39:07Z에 `167b294fe1f892fc0fa8206bad226bdd8e7c5581`로 병합했다. GitHub #11 CLOSED를 확인했고 README/INDEX/TASKS를 완료로 맞춘다. T10b 등 다른 작업 조건은 별도로 남긴다.
