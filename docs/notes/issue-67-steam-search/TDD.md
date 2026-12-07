# TDD — 한글 검색과 Steam 인기도

- **작업**: issue-67-steam-search
- **작성일**: 2026-11-17
- **관련**: 브랜치 `feature/issue-67-steam-search` · 커밋 — · PR —
- **입력 문서**: PRD.md · ADR-0001-steam-popularity.md

## 1. 개요 / 범위 (Overview)
검색 메타데이터·인기도 수집·공통 검색·웹 입력을 개선한다. 실제 Discord 등록/전송 검증은 계속 중단한다.

## 2. 기술 목표 (Goals)
외부 API 지연을 검색 경로에서 분리하고 기존 전체 카탈로그와 모집 데이터를 보존한다. 새 의존성 없이 구현한다.

## 3. 배경 / 제약 (Context)
steam_games는 일 단위 catalog upsert로 유지한다. worker는 알림/Discord/catalog 독립 loop다. metadata를 별도 테이블로 두어 catalog sync가 인기·별칭을 지우지 않게 한다. 현재 테스트 migration은 18개이며 새 migration 적용 후 기대값을 갱신한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)
버전 관리 주요 게임 목록 → catalog에 있는 ID만 metadata upsert → due row lease claim → 공식 앱별 API → token 조건부 저장 → 공유 SQL 검색 → 웹/Discord. 검색 중 외부 API 호출은 없다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)
아래 경로/심볼로 구현했다. 새 seed 행은 next_check_at=epoch로 저장해 첫 수집부터 due로 처리하며 기존 행의 수집 시각은 보존한다.
- src/db/schema.ts, drizzle/0018_steam_search_metadata.sql, journal: steam_game_search_metadata(app_id FK PK ON DELETE CASCADE, korean_name text NOT NULL, aliases text[] NOT NULL DEFAULT '{}', current_players integer nullable >=0, popularity_checked_at timestamptz nullable, next_check_at timestamptz NOT NULL, lease_token uuid nullable, lease_expires_at timestamptz nullable). count/time와 token/expiry 쌍 check, due index. 같은 migration에 steam_popularity_control(id=1 PK CHECK, next_request_at timestamptz NOT NULL DEFAULT now()) singleton을 추가한다. 전체 공급자 요청 간격과 429 cooldown을 재시작·새 seed·여러 worker 사이에서 공유한다.
- src/modules/games/search-metadata.ts: 약 60–80개 검증된 앱 ID의 한글명/별칭. seed는 DB에 존재하는 ID만 넣고 이름/별칭이 다를 때만 갱신하며 count/schedule/lease를 보존한다.
- src/modules/games/popularity.server.ts: 공개 https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid= 요청, result=1 및 safe integer>=0 검증. 10초 timeout, caller abort. 외부 호출 전 row claim transaction 종료, control 행을 먼저 FOR UPDATE 잠금하여 next_request_at<=now인 경우만 due metadata를 SKIP LOCKED+UUID token+60초 lease로 claim한다. claim 시 control next_request_at=now+5초로 저장한다. 성공은 측정 시각+1시간 후 재수집. 실패는 마지막 값을 유지하고 15분 후 재시도. 429 Retry-After는 15분 이상 최대24시간으로 제한한다. 429 응답 시 control next_request_at=GREATEST(현재 값, retryUntil)로 저장하고 본인 lease를 해제한다. 다른 success/failure finalizer는 control을 변경하지 않는다. 오래된 token의 429도 공급자 cooldown은 늘릴 수 있지만 게임 결과는 덮어쓰지 않는다. 만료된 worker는 token 불일치 시 결과를 버린다.
- src/worker/steam-popularity-loop.ts 및 index.ts: catalog loop와 독립. 한 번에 1앱, 요청 간 최소5초(80개를 약7분에 처리, 매시간 반복). claim 결과는 작업 여부와 nextEligibleAt(또는 waitMilliseconds)을 반환한다. control로 제한된 경우 그 시각까지 대기하며, 실제 due 행이 없는 경우만60초 idle 대기한다. 한 앱 처리 후에도 control의 남은 대기값(통상 최대5초)을 사용한다. 429는 저장된 cooldown까지 대기하되 abort가 즉시 해제한다. abort 가능한 sleep/fetch. seed는 loop 시작/idle 시 재조정해 늦게 들어온 catalog 게임도 포함. --once는 한 앱만. 테스트는 주입한 함수로 외부 호출을 차단한다.
- src/cli/steam-popularity.ts 및 package.json games:refresh-popularity: catalog된 주요 게임 seed 후 due 앱만 제한된 개수 순차 처리, worker와 동일 최소 간격/429 처리, signal 지원. Discord 모듈 호출 없음. 초기 warm-up에 사용한다.
- src/modules/games/service.ts 및 server/games.functions.ts: 현재 인증 경계 유지. SQL은 영문 이름, korean_name, aliases 각각 lower+공백 제거 후 strpos로 리터럴 포함 여부를 판정. JS trim/max80 validation. 공백 제거 규칙은 tab/LF/VT/FF/CR/일반 공백/NBSP/U+3000의 명시적 집합을 JS와 SQL 양쪽에서 사용하고 시험으로 고정한다. 영어 구두점은 임의 제거하지 않고 별칭으로 관리한다. fresh 기준 now-6시간, 미래 측정값 제외. ORDER BY 유효 count DESC NULLS LAST, name, app_id LIMIT20. 빈/공백 검색은 유효 count 있는 metadata만. DTO는 기존 name 유지하고 localizedName/currentPlayers 선택 필드를 제공(메타 없는 기존 객체 형태 보존).
- src/modules/discord/commands/production.server.ts: 동일 search 결과를 localizedName + 원래 name + appId로 이름 구성, 100자 제한, value는 기존 appId 문자열. 최대20개.
- src/components/games/game-picker.tsx: 입력 후300ms 자동 검색(연속 타이핑 요청 병합), IME 조합 종료 후 실행. focus 빈 검색 추천. 명시 버튼 유지, request sequence로 오래된 결과 무시. 선택/닫기/disabled/unmount 시 타이머와 pending 요청 무효화. 키보드 선택 및 SSR hydration 유지. 한국어/원래 이름과 캐시 기반 인기도 안내, 초기빈값/결과없음/실패 구분. styles.css 변경은 필요 최소.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)
1시간 갱신은 낮은 운영 비용과 변동성의 절충이다. 6시간까지 마지막 성공을 순위에 쓰고 그 이후는 순위를 모르는 게임으로 취급한다. 0명은 null과 다르다. metadata seed 목록은 인기값이 아닌 수집 범위다. catalog upsert·seed 반복은 측정값을 변경하지 않는다. 빈 검색은 stale 항목을 보여주지 않는다. 수집 실패로 기존 검색을 실패시키지 않는다.

## 7. API / 상호작용 (API & Interaction)
searchGames({query})의 기존 계약/인증을 유지한다. 공통 결과에 localizedName?:string 및 currentPlayers?:number를 추가한다. count는 유효할 때만 노출한다. 빈 검색을 허용하며 web/Discord는 같은 함수를 사용한다. 요청 전후 query/sequence가 달라지면 UI 결과를 폐기한다. 검색 결과 선택은 기존 Steam appId를 저장한다.

## 8. 보안 · 성능 고려 (Security / Performance)
SQL 파라미터, API URL 고정+숫자 appId, 민감정보 로그 금지. 기존 server boundary 보존. 전체 catalog 이름 scan은 기존 비용과 같으며 실제 로컬 catalog에서 EXPLAIN ANALYZE를 확인한다. 인덱스/새 dependency 도입은 측정 후 별도 결정한다. 두 worker가 동일 앱을 동시에 갱신하지 않도록 lease를 사용한다. 검색 카운트를 수집하거나 순위에 쓰지 않는다.

## 9. 테스트 전략 (Testing)
- AC1–2/T2: 한국어·영어·별칭·공백/대소문자·%/_ literal, 미관리 게임, 21개 이상 후보에서 알파벳 뒤 고인기 우선, 0/null/stale/future/동률, 빈 검색, catalog/seed 보존, Discord 동일 순서/100자.
- AC3/T1: valid/invalid API, 429/timeout/abort, 실패 보존, seed 중복, 동시 claim 및 expired-token stale writer, 429 이후 새 worker/seed/재시작의 cooldown 존중·늦은 성공이 cooldown을 지우지 않음, backoff와 worker 독립성/종료, 정상 연속 요청의5초 control 대기와 실제 idle60초 및429 cooldown 대기를 각각 fake clock으로 검증. HTTP fake; 실제 공개 API 읽기는 별도 근거로 기록.
- AC4/T3: 자동 입력/버튼/빈 추천/한글 IME/Arrow·Enter/Escape/선택 후 응답/빠른 query 변경/disabled/오류 재시도, 360px 및 SSR→클라이언트 이동.
- AC5/T4: 허용된 [::1]:55433/game_schedule_test만 reset. DB 테스트는 한 실행 주체로 직렬. BOT_TOKEN 빈값. 전체 서버/E2E, 타입·린트·build·production smoke·designsync·diff 검증 후 독립 verifier. 실제 개발DB는 data-preserving migration 및 초기 metadata 수집만, 이벤트·인증 데이터 보존 비교. Steam 전용 CLI만 실행한다.

## 10. 범위 밖 (Out of Scope)
새 외부 provider·SteamDB scraping·서비스 모집 통계·전체 앱 polling·실제 Discord 등록/DM.

## 11. 기각한 접근 (Alternatives Considered)
이름순20개를 먼저 가져와 재정렬하면 인기 게임이 누락되므로 SQL에서 제한 이전 정렬한다. 정확 일치 우선 계층은 사용자가 선택한 단순 인기도순에 추가하지 않는다.

## 2026-12-05 웹 검색 연속 페이지

현재 순위(최근 6시간 동접 내림차순, 원제 오름차순 NULL 마지막, 앱 ID) 마지막 튜플로 다음 페이지를 조회한다. 서버는 11건을 읽어 다음 페이지 유무를 알려 준다. 클라이언트는 현재 검색에만 추가하고 앱 ID를 중복 제거하며 진행 중 요청을 합치고 다음 페이지 실패 시 현재 결과에서 재시도한다. 목록 내부에 최대 높이를 지정하고 방향키·Escape·선택·한글 조합을 지원한다.

## 2026-12-05 전체 카탈로그 한국 상점명

공개 IStoreBrowseService.GetItems에 KR/koreana 맥락으로 ID를 묶어 요청한다. 전체 카탈로그 스냅샷의 앱별 상태를 로컬 작업 파일에 기록해 재개하고, 전송 오류·429/5xx는 재시도한다. 응답은 요청한 앱 ID와 성공 상태 및 비어있지 않은 이름으로 대조한다. 누락과 명시적 비공개 상태는 계수한다. 공식 상점명 저장은 동접 수집용 메타데이터와 분리된 작은 테이블을 사용한다. 원제와 다른 확인된 이름을 멱등 반영하며 일시 오류로 기존 확인값을 지우지 않는다. 영속화한 명칭과 원래 명칭과 관리 별칭을 웹·Discord 공통 검색 및 선택 카드에 적용한다.

## 2026-12-05 리뷰 수를 활용한 검색 순위

한국 상점 GetItems 한 요청으로 summary_filtered.review_count와 표시명을 함께 확보한다. 원제와 차이 나는 한국 이름, 언어 전체 리뷰 수와 확인 시각을 로컬/운영의 별도 앱별 테이블에 저장한다. 검색과 인기도 데이터의 유무·0을 구분한다. 키셋은 이름/별칭 접두 그룹, 리뷰 수, 측정 동접, 원제, ID 전부를 포함한다. Discord는 같은 순위의 첫 20개로 유지한다.

## Discord 게임 후보 표시

자동완성 응답은 표시명에서 괄호와 내부 번호를 제거하고 value에 카탈로그 ID를 유지한다. 현지화명·원제와 100자 제한을 유지한다.
