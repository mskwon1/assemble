# 검증 기록 — T05 / #5

## 구현 전 요청 형식 보완 — 2026-11-05

독립 verifier `t05_request_notes_check`는 `key`를 별도로 보내고 서비스 매개변수를 URL-encoded `input_json`에 담는 TDD/API-RESEARCH 보완을 **PASS**로 판정했다. 공식 IStoreService와 Web API Overview를 대조했으며 캐시·검색·재개·권한 및 a/b 범위는 바뀌지 않았다. 응답 envelope·언어·이미지는 여전히 실제 키로 확인할 가정이다. 구현은 별도 executor가 진행하며 이 문서 PASS를 기능 완료로 세지 않는다.

사용자는 2026-11-05 Steam 키를 나중에 준비한다고 답했다. T05b는 키 준비 후 실제 호스트·응답·페이지 재개·이름 언어를 확인할 때까지 미완료이며 로컬 a 구현에는 영향이 없다.

## 동시 동기화 저장 경계 구체화

main이 TDD §6에 요청 시 cursor와 nextSyncAt을 함께 비교하는 조건을 추가했고, 별도 `t05_request_notes_check`가 구현 보완 전에 **PASS**로 검토했다. 첫 페이지 요청이 지연된 동안 다른 작업자가 스캔을 끝내 cursor가 NULL로 되돌아오는 경우를 기존 nextSyncAt 변화로 구분한다. 새 schema/외부 계약을 추가하지 않으며 실패한 오래된 저장이 캐시·마지막 성공·다음 실행 시각을 바꾸지 않는 실제 PG 회귀가 필요하다.

## T04 기준 통합

PR #28이 main `d8f6e823`에 병합된 뒤 T05 작업 16개 파일을 정확한 stash와 별도 파일 backup으로 보존하고 main을 fast-forward했다. 색인과 scoped CSS의 추가사항 충돌을 두 작업 모두 보존해 해소했다. 변경이 필요한 색인·스타일·생성 routeTree를 제외한 13개 파일의 hash가 복원 전과 같고 `/settings`, `/notifications/confirm`, `/games` 경로가 함께 존재함을 확인했다. 원 작업 공간의 미커밋 T04 WIP는 변경하지 않았다.

## 첫 코드 리뷰 — 보완 요청

독립 `t05_steam_code_review`는 28개 파일을 읽고 Medium 2건·Low 1건으로 **REQUEST CHANGES**를 판정했다. 일시 제공자 실패가 주기 작업 프로세스를 종료하는 경계, 정렬되지 않거나 중복 appid를 허용하는 페이지 검증, singleton sync 행의 DB check 누락을 보완한다. 코드 리뷰는 DB 시험을 실행하지 않았으며 타입/린트나 일부 executor 시험 통과를 전체 완료로 세지 않는다. 보완 뒤 재리뷰·새 독립 구현 검증을 수행한다.

main은 390/1280px 화면을 직접 확인했다. 배치는 정상이나 동기화 내부 설명과 반복 appid 표시는 사용자 행동에 불필요해 일반적인 게임 검색·선택 문구와 이미지 없음 대체 표현으로 바꿨다. 내부 appId DTO는 유지한다. 수정된 화면의 브라우저 회귀는 DB lane이 비는 순서에 따라 수행한다.

후속 코드 리뷰는 앞선 세 항목의 구현과 회귀 추가를 확인해 **APPROVE**로 바뀌었다. 남은 Low 1건은 findings가 app ID를 계속 표시한다고 적은 낡은 문장으로, callback/DTO에는 유지하고 화면에는 숨긴다는 현재 동작으로 정정했다. 코드 reviewer는 DB를 실행하지 않았으며 새 PG·브라우저 실행은 독립 verifier의 다음 게이트다.

## 공식 API 계약 구체화

- 독립 researcher `steam_api_evidence`가 공개/partner 호스트와 키 종류, 페이지 매개변수, 문서가 보장하지 않는 응답 필드를 구분했다. 실제 키 요청은 하지 않았다. 응답 가정과 실제 검증 대기는 API-RESEARCH.md에 기록했다.
- 구체화 문서 1라운드 `t05_refined_notes_verifier`: **FAIL**. 전체 스캔 완료 후 다음 주기의 커서 초기화가 빠졌다.
- 완료 트랜잭션에서 요청 커서를 확인한 뒤 cursor NULL 초기화·성공 시각·다음 실행 시각을 함께 기록한다. 실패 스캔은 커서를 유지한다. 다음 주기 첫 페이지의 변경 메타 갱신을 PG 시험에 추가했다. 실제 목록 수집은 T05b로 명시했다. 수정본은 새 verifier가 확인한다.
- 새 독립 verifier `t05_refined_notes_verifier_2`의 2라운드는 **PASS**다. 실패 재개와 새 전체 스캔 구분, 완료 트랜잭션·다음 주기 시험, 실제 키 확인 범위 보존과 README/INDEX 일치를 확인했다. 문서 계약 범위 미해결 사항은 없다.

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T05의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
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

## 현재 계획 전환

#20의 Discord 단일 신원·완성형 웹 계약과 현재 문서 변경을 독립 검토 대상으로 추가한다. 이전 문서 PASS를 이번 변경의 검증으로 간주하지 않는다. 앱 구현은 재개하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.


## T05a 독립 구현 검증

- 1라운드 `t05_steam_verifier_r1`: **FAIL**. 새 구현의 실제 PG 9개 파일 46/46, 타입·린트·디자인·build/production smoke·client boundary 검사는 통과했지만 전체 E2E는 20/21이었다. 홈의 의도적인 게임 검색 진입점 교체에 기존 UI 시험이 예전 비활성 목록 placeholder를 기대했다. TDD에 현재 홈 계약을 명확히 하고 모집 생성 준비 안내 + 실제 게임 검색 이동으로 기존 시험을 갱신했다.
- 새 2라운드 `t05_steam_verifier_r2`: **PASS**. 깨끗한 전용 PG에서 **9개 파일 46/46**, 전체 E2E **21/21**, 타입·린트·디자인·diff·build/production smoke를 직접 통과했다. migration 0004와 singleton check, 페이지별 upsert/재개/24시간 새 주기, 늦은 첫 응답의 snapshot fencing, 엄격한 app ID, 일시 오류 후 재시도, 느린 HTTP 중 독립 PG 작업을 확인했다.
- 활성 회원 검색·키보드 선택·대체 이미지·빈 결과·입력 보존/재시도와 비회원/비활성 server-function 직접 호출 거부를 검사했다. 공개 bundle에는 pg/Node/게임 DB 서비스가 없다. 390/1280px 새 캡처를 main도 직접 열어 현재 문구·선택 상태를 확인했다.
- 현재 API 응답 형태·이름 언어·이미지 메타는 명시한 adapter 가정이다. 사용자가 키를 나중에 준비하기로 해 T05b는 남기며 제품 DB에 fixture 게임을 넣거나 실제 목록처럼 주장하지 않는다.
## 인증 수정과 최종 통합 검증

- PR #29를 병합한 main `a40b5b55cea14c05a857902f681a42f91f238a49`를 fast-forward로 반영했다. 기존 T05 소스를 보존하고 인증 취소·로그아웃 회귀를 함께 검증했다.
- 독립 `t05_steam_verifier_r2`의 통합 후 판정은 **PASS**다. 깨끗한 전용 PostgreSQL에서 9개 파일 **48/48**, 전체 Chromium **23/23**, 타입·린트·디자인 생성·diff·build/production smoke를 통과했다. 공개 번들에 pg/Node/게임 DB 모듈 참조가 없다.
- 이 결과는 T05a의 최종 조합 근거다. 사용자가 연기한 T05b 실제 키·응답·이름 언어 검증은 여전히 미완료다.

## PR #30 병합과 로컬 미리보기

- 정확한 head `b2f66259e2fc2256bb9328d9eaa49de59cdaca33`의 [CI 41867430767](https://github.com/mskwon1/game-schedule-arrange/actions/runs/41867430767)가 성공했고, squash `a53496cb983537bf054624e040c49ea576629797`로 main에 병합됐다.
- 같은 검증 build를 별도 snapshot으로 복사하고 기존 로컬 개발 DB에 추가 migration 0004를 적용했다. 기존 회원/세션과 인증 설정을 유지해 localhost 미리보기를 갱신했다. `/status` 200과 비로그인 `/games`의 `/login` 이동을 확인했다.
- 실제 Steam 키나 목록을 호출하지 않았고 제품 DB에 시험 카탈로그를 넣지 않았다. 실제 검색 품질과 목록 응답은 T05b로 남는다.

## T05b 재개와 실제 제공자 관측 — 2026-11-05

사용자가 개인 Steam 키를 준비했다. main은 키를 출력하지 않고 공식 public 호스트의 목록 10,000개 접근과 두 페이지 20,000개 DB 저장을 실측했다. 통제된 503의 커서/데이터 보존, 새 프로세스 재개와 로컬 영어/원문 한국어 검색·Steam app ID 선택을 확인했다. 실제 장애와 통제된 실패를 구분하고, 번역 별칭/커버 누락·부분 목록 한계를 [LIVE-VERIFICATION.md](LIVE-VERIFICATION.md)에 기록했다. T05b 독립 검증과 PR 병합은 다음 단계다.

## T05b 독립 검증 R1

- 독립 `t05b_live_verifier_r1`: **PASS**. [상세 근거](findings/live-verification-r1.md)의 실제 비저장 Steam 페이지 조회, 저장 상태 20,000/20,000 unique·cursor 780130, 통제된 503 무변경, 영어/원문 한국어 검색·app ID 선택을 직접 확인했다. 기존 Steam 회귀 4/4, 타입·린트·diff도 통과했다.
- 검증 중 앱 소스·Accepted ADR를 변경하지 않았다. 전체 카탈로그 완료, 번역 검색, 실제 Discord 발송이나 배포를 의미하지 않는다. 격리 시험 DB는 이후 기능 시험이 재사용하므로 관측 시점과 원본 로그를 LIVE-VERIFICATION에 보존했다.

## 실제 검증 PR 연결

검증 문서 커밋 `85cb896`을 개인 origin에 올리고 PR #41을 만들었다. 최종 head의 CI 성공과 병합을 확인한 뒤 T05 전체를 완료로 기록한다. T05a 구현은 기존 PR #30/main `a53496c`에 보존돼 있다.

## T05 완료

최종 head `e1c13e63f6821a6607c12523a1832cfd23dd00cd`의 CI 42006843736이 SUCCESS였다(전체 브라우저 72/72 포함). PR #41은 2026-11-05T10:05:37Z main `3ea8e6666bbddc68febe28688246e66bf5014131`로 병합됐고 #5 CLOSED를 확인했다. 실제 목록 검증 범위는 LIVE-VERIFICATION과 독립 R1 보고서대로 유지한다.
