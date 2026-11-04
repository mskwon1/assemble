# T05a 구현 기록 — Steam 캐시·검색

- **날짜**: 2026-11-05
- **범위**: 외부 목록 adapter, DB 접근 계약, active-member 전용 검색 server function, 재사용 가능한 게임 선택 UI와 worker 연결.

## 결정과 근거

- 요청은 `key`와 URL-encoded `input_json`을 분리한다. `input_json`에는 게임 유형 flag, `max_results=10000`, 재개 cursor를 둔다.
- `response.apps`와 `appid`/`name`/`image_url`은 T05b 실응답 전의 엄격한 adapter 가정이다. envelope가 다르거나 `appid`가 유효하지 않으면 빈 결과로 바꾸지 않고 실패한다. 이름·이미지 부재는 DB·UI에서 허용하며 이름 없는 게임·이미지 없음으로 표시한다. app ID는 선택 DTO에 유지한다.
- 원격 fetch는 sync state 읽기 뒤 transaction 밖에서 수행한다. 페이지 저장은 state lock, 게임 upsert, cursor와 원문 `next_sync_at` snapshot CAS를 한 transaction으로 묶는다. 빈 페이지도 두 값을 함께 비교해야만 완료 상태와 24시간 다음 실행을 기록한다. 이로써 cursor가 NULL로 돌아온 뒤 늦게 도착한 첫 페이지가 다음 스캔을 덮지 못한다.
- T04의 `0003` 뒤 `0004_icy_absorbing_man` migration에서 `steam_games`, `steam_catalog_sync`와 singleton `id=1` 상태 행을 추가했다. `STEAM_API_KEY`만 읽는다.
- 독립 리뷰의 보완으로 목록은 오름차순·중복 없음·요청 cursor 초과를 adapter에서 먼저 검증한다. 작업자는 일시적인 provider/DB 오류를 상세 오류나 비밀값 없이 기록하고 30초 뒤 다음 cycle을 계속 시도한다.

## SQL 개요

`steam_games(app_id integer primary key, name text null, image_url text null, updated_at timestamptz not null default now())`, 이름 검색 index와 `steam_catalog_sync(id integer primary key, last_app_id integer null, last_success_at timestamptz null, next_sync_at timestamptz null)`를 만들고 `id=1` row를 초기화한다.

## 검증 범위와 남은 항목

- 외부 HTTP adapter unit test는 실제 API key 없이 request format·invalid response·HTTP failure를 검사한다.
- 전용 PostgreSQL에서 0004 migration/rerun, upsert·메타 부재, 부분 실패/재개, 비전진·형식 오류, 새 주기의 첫 페이지와 지연된 첫 페이지의 ABA 경합을 자동 검증했다. 외부 fetch가 응답을 기다리는 동안 별도 client의 `FOR UPDATE NOWAIT` sync-row 작업도 완료됨을 확인해 HTTP가 transaction 안에서 row lock을 잡지 않음을 검증했다. browser/E2E는 프런트엔드 작업이 소유한다.
- 보완 후 adapter/worker 단위, PostgreSQL 회귀 및 전체 build 재검증을 통과했다.
- Steam API key 실호출, 실제 응답 envelope와 한글/영문 제목 범위는 T05b다. 이 기록은 실연동 성공 주장이 아니다.
