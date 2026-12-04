# 검증 기록 — T04 / #4

## Discord 단일 신원 구현 재개

사용자 재개 요청에 따라 T03a의 PR #27 병합 후 `feature/issue-4-discord-delivery`에서 구현한다. 현재 ADR-0003과 계획 변경 #20의 문서 검증 PASS가 기준이며 원 작업 공간의 secondary-linking WIP는 보존한다. 실제 Discord 로그인은 확인됐으나 수신 준비의 새 로컬/실제 DM 검증은 별도로 수행한다.

### 구현 근거와 코드 리뷰

- 서버 executor는 실제 PG에서 delivery 10/10·migration 2/2, 타입·린트를 통과했다. 초기 지연 HTTP 시험의 준비 신호를 실제 fetch 진입 시점으로 보강했으며 같은 generation의 새 요청과 과거 요청 결과를 구분해 시험한다.
- 화면 executor는 타입·린트·빌드와 실제 보호 transport를 사용하는 E2E 3/3을 통과했다. raw token을 포함한 DM URL은 설정한 origin만 사용한다. 별도 확인 GET은 표시만 하고 명시적 본인 POST만 소비한다.
- 독립 `t04_delivery_code_review`: **APPROVE**, 18개 파일·지적 0. 동의/토큰/세션/잠금/HTTP/server-only 경계와 canonical origin을 검토했다. main이 최종 서버·화면·schema·migration·시험 9개 파일의 Git blob hash가 리뷰 대상과 같음을 재확인했다.
- 첫 임시 화면 캡처는 서버 프로세스에 fixture 환경을 전달하지 않아 로그인 설정 누락 화면이었다. main이 이미지를 직접 열어 발견했고 시각 증거에서 제외했다. 올바른 서버 설정·인증·URL·헤딩 확인 후 독립 검증에서 다시 촬영한다. 이 캡처 실패를 앱 기능 실패나 시각 검증 성공으로 기록하지 않는다.

## 연결 확정 흐름 구체화

- 독립 researcher는 Discord HTTP 계약을, architect `t04_link_boundary_advice`는 Better Auth 1.7.16 배포 소스의 실제 호출 순서를 확인했다. 최종 intent 상태안은 architect CLEAR다. 이는 실제 연결·수신 성공 주장이 아니다.
- 구체화 문서 독립 검증 1라운드 `t04_refined_notes_verifier`: **FAIL**. validation/finalize의 허용 상태와 after hook의 intent 출처가 충분히 엄격하지 않았고 README/PRD 색인에 새 문서가 빠졌다.
- validation은 `started → validated` 및 같은 ID의 validated 재호출만 허용하고, finalize는 validated 또는 완전히 일치하는 completed no-op만 허용하도록 명시했다. callback은 변경될 수 있는 cookie 대신 자기 OAuth server context의 intent를 사용한다. 새 시도로 대체된 이전 callback과 검증 전 finalize 거부를 시험 계약에 추가했다.
- README 문서 표와 PRD 결정 로그에 ADR-0002/API-RESEARCH를 연결했다. 수정본은 새 verifier가 확인한다. 원래 T04b 실제 DM 기준은 그대로 미완료다.
- 새 독립 verifier `t04_refined_notes_verifier_2`의 2라운드는 **PASS**다. 상태별 허용 전이·callback의 server context 출처·배포 소스 create/update 후크·문서 색인과 README/INDEX 일치를 확인했다. 문서 범위 미해결 사항은 없다.

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T04의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

아직 수행하지 않았다. 이 문서의 PASS는 계획 검토이며 앱 기능, 실제 제공자 연동, PR 병합을 의미하지 않는다. 구현 후 실행 명령·결과와 독립 verifier·코드 리뷰를 추가한다.

## 제공자 설정 전 실행 범위 검토

- 2026-11-04, 독립 verifier `provider_split_notes_verifier`, 1라운드 **PASS**.
- 기존 전체 계획 TDD §3에 따라 a(로컬 구현/자동 검증)와 b(실제 제공자 확인)를 나눴다. PRD 원래 AC는 수정하지 않았다. a PR은 Refs로 연결하고 b까지 완료하기 전에는 이슈를 닫지 않는다.
- 외부 HTTP만 대역 처리하며 제품의 인증·수신 필수 조건은 유지한다. 설정이 없을 때 가짜 성공을 허용하지 않는다.
- T03의 Better Auth 1.7.16 소스에서 Kakao subject, no-email explicit Discord link, 자동 연결 거부와 기존 Discord 로그인 거부 hook, server OAuth context를 실제 확인했다.
- 원래 실제 Kakao/Discord/Steam 검증은 여전히 미실행이다.

## 구현 중 계약 명시

- 기존 현재 연결·일회용 확인 요구를 구현하면서 GET의 무소비, 확인 버튼 POST, 동의 철회와 challenge 무효화의 원자성, 늦은 HTTP 결과의 challenge/revision 경계를 TDD에 명시했다. 원래 수용기준이나 인증 방식을 바꾸지 않으며 독립 구현 검증에 포함한다.

## Discord 중심 계획 전환

현재 PRD/TDD/TASKS는 #20에서 변경됐다. 위의 과거 PASS는 당시 Kakao/별도 연결 계약에 한정된다. 새 목표의 구현·실제 연동 검증은 미실행이다. 변경 전 원문은 history/에 보존한다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

### T04a 독립 구현 검증 — PASS (1라운드)

- `t04_delivery_verifier_r1`가 PRD AC1–AC4의 로컬 범위를 직접 대조해 **PASS**로 판정했다. 실제 제공자 조건 T04b는 미완료로 유지한다.
- 전용 PostgreSQL의 전체 시험 **34/34**, 타입·린트·디자인 생성·diff 검사, production build/smoke, 전체 Chromium E2E **17/17**이 통과했다. 실계정·개발 DB·실제 봇 전송은 자동 검증에 사용하지 않았다.
- 검증자가 별도 hydrated browser probe로 active fixture 회원의 확인 버튼을 눌러 POST → 설정 복귀 → 준비 완료와 DB 확인/소비 시각을 확인하고 시험 데이터를 정리했다. GET 무소비와 서버 함수 권한 거부도 기존 E2E에서 확인했다.
- 동의 세대와 멱등성, 30분 hash-only token, 본인/만료/중복/동일세대 재전송, 철회 경합, 늦은 HTTP 실패, Discord 실패 분류가 시험된다. 공개 client 출력에 pg/Node 서버 import가 없다. 문자열 `discord-delivery` 일치는 DOM aria id였으며 서버 모듈 누출이 아니었다.
- 올바른 fixture 서버에서 URL·헤딩을 확인한 뒤 설정 390/1280px와 확인 390px를 다시 촬영했다. main이 이미지를 직접 열어 실제 화면과 읽을 수 있는 배치임을 확인했다. 최초 잘못된 캡처는 증거로 사용하지 않았다.
- 기존 TanStack notFoundComponent 경고는 비차단이며 이번 구현의 검증 실패가 아니다. 원 작업 공간의 보존 대상 소스 **60/60** 파일 hash도 변경 없음이다.

### 실제 제공자 준비

사용자가 시험 서버에 봇 설치를 완료했다. 검증한 빌드를 별도 로컬 미리보기로 복사하고 개발 DB에 0003을 적용했다. 기존 인증 환경과 세션을 유지해 Safari의 `/settings`를 열었다.

### 커밋 전 발견한 429 저장 경계

main의 staged diff 검사에서 Discord `retry_after=2.5`를 정수 DB 열에 그대로 전달하는 문제가 발견됐다. 기존 전송 분류 시험은 소수점을 확인했지만 서비스→실제 PG 저장까지 연결하지 않아 첫 독립 PASS에서 놓쳤다. 커밋을 보류하고 해당 경계를 실제 PG 회귀로 재현한 뒤 대기 시간을 줄이지 않는 정수 초 올림을 적용한다. 보완 뒤 새 verifier의 2라운드와 코드 리뷰 재확인을 거친다.

### 실제 DM 수신 및 확인 진행 — 2026-11-05

사용자가 웹에서 수신 동의·테스트 전송을 실행한 뒤 실제 Discord DM을 받았다고 확인했다. 준비 완료 응답도 받았으나 바로 뒤 개발 DB 집계는 consent 존재·confirmed 없음·challenge 미소비 상태였다. 확인 화면의 버튼과 설정의 완료 상태를 구분해 다시 확인 중이며 저장 완료를 아직 주장하지 않는다. 원문 확인 링크·개인 식별값은 기록하지 않는다. 실제 철회/재동의·재확인과 DM 차단 안내도 추가 확인 대상이며 T04b 전체를 완료 처리하지 않는다.

이후 사용자가 설정의 `수신 준비 완료` 표시까지 다시 확인했고, 개발 DB 집계에서도 consent/confirmed가 모두 존재하는 preference **1건**, 소비된 challenge **1건**을 확인했다. 실제 본인 DM 수신→확인 POST→준비 완료 저장의 근거다. 철회/재동의·차단 실연동 조건은 아직 남아 있다.

### T04a 최종 재검증 — PASS (2라운드)

- executor가 `retry_after=2.5`의 실제 PG 저장 실패를 먼저 재현했고 저장 경계에서만 `Math.ceil`로 3초로 올렸다. transport의 원래 소수 대기 시간과 global 정보는 유지한다. migration과 실제 데이터는 바꾸지 않았다.
- 새 독립 verifier `t04_delivery_verifier_r2`: **PASS**. 실제 PG 전체 **6개 파일 35/35**, 타입·린트·디자인·diff 검사, production build/smoke, 전체 E2E **17/17**이 통과했다. 공개 번들에 pg/Node 서버 import가 없다. 이전 동의·링크·경합·권한 계약도 유지됐다.
- `t04_delivery_code_review`의 후속 판정도 **APPROVE**다. 최초 검토가 외부 분류와 정수 저장 경계의 연결을 놓쳤음을 기록했고 새 실제 PG 회귀와 최소 저장 변환을 확인했다.
- 최종 기록과 코드를 명시적 경로로 다시 stage하고 비밀값 검사를 거쳐 커밋한다. T04b의 남은 실제 철회/재동의·차단 조건은 완료로 세지 않는다.

### PR 병합

[PR #28](https://github.com/mskwon1/assemble/pull/28)은 정확한 head `318154e3a72e8f9da833ff4005896424bf198e7e`의 [CI 41858388641](https://github.com/mskwon1/assemble/actions/runs/41858388641) 성공 후 squash `d8f6e823b9f5331f57f5088f86fb66215e09cfc5`로 main에 병합됐다. T04a 코드와 검증 기록이 반영됐으며 남은 실제 예외 흐름 때문에 전체 이슈는 열어 둔다.

### 재동의 실제 응답과 저장 대조

사용자는 철회·재동의·새 DM 확인이 정상이라고 답했으나, 뒤의 두 개발 DB 조회는 generation 3·동의 존재·confirmed 없음·기존 소비 1건/새 미소비 1건이었다. 실제 철회/재동의는 저장됐으며 새 링크의 마지막 확인 저장은 아직 확인되지 않았다. 사용자 결과와 저장 근거를 구분하고 T04b를 체크하지 않는다. 같은 시점의 로그인 취소/로그아웃 보고는 #3에서 우선 진단한다.

### 새 DM 재확인 저장 — 2026-11-05

별도 debugger의 읽기 전용 재확인에서는 active 1·consented 1·confirmed 0, 현재 동의 세대의 미소비 challenge 1·유효 challenge 0으로 나타났다. 수신 준비 판정과 확인 POST의 원자적 저장 코드는 이 상태와 일치하며 코드 결함은 입증되지 않았다.

사용자가 설정에서 새 테스트 DM을 보내고 “새 DM 수신 확인 완료”라고 답했다. main은 기존 로컬 개발 DB만 가리키는지 host/port/database를 검사한 뒤 READ ONLY transaction으로 집계했다. 결과는 **active 1·consented 1·confirmed 1**이다. 따라서 재동의 후 최신 확인 저장까지 현재 DB에서 확인됐다. 원문 token·회원 식별값·환경 파일은 출력하거나 기록하지 않았다. 실제 차단/거부 안내는 아직 미실행이며 전체 T04b는 완료로 바꾸지 않는다.

## 2026-12-04 · 선택적 DM 알림

1차 독립 검토에서 후속 모집은 웹에만 진입점이 있다는 점을 확인했다. PRD N1의 적용 범위를 바로잡고, 새 검토자가 기존 권한·수신 세대와 웹·Discord 완료 경로를 다시 대조하여 구현 전 PASS를 기록했다.

구현 독립 검토는 완료 제안의 상태 조회가 일시 실패할 때 같은 화면에서 재시도할 수 있도록 보완한 뒤 PASS를 기록했다. 비공개 Discord 버튼의 actor/guild/channel/message 바인딩, 발송 동의와 세대, 서버 전환과 기존 철회 처리를 확인했다.
