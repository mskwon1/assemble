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
