# TDD — 게임 관심과 Steam 태그

## 1. 개요 / 범위 (Overview)

관심 도메인, 태그 캐시, 웹 게임 찾기와 모집 초깃값.

## 2. 기술 목표 (Goals)

관심 요청 멱등성·세션 기반 권한·외부 장애 격리.

## 3. 배경 / 제약 (Context)

기존 steam_games와 members의 실제 ID를 쓴다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

회원 세션 → 관심 서비스 → PostgreSQL. 선택한 게임의 태그는 독립 요청으로 조회·저장한다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

게임 서버 함수와 서버 전용 DB 서비스, Steam 태그 어댑터, /games, /parties/new를 연결한다.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

회원 ID와 app ID 복합 키로 유일성을 강제한다. 게임별 순서 있는 태그 스냅샷과 갱신 시각을 저장한다. steam_games.community_tags JSONB에 상위 20개의 {id,name}을 Steam 순서로 보관한다. community_tags_checked_at과 community_tags_retry_at을 분리한다. 선택 시 7일 지난 캐시만 서버에 별도 POST로 갱신하며 이 요청을 기다리지 않고 관심을 누를 수 있다. 짧은 선점 기한, 10초 이내 HTTP 요청, 실패 시 15분 재시도 간격을 둔다. GetItems(include_tag_count=20)의 ID를 프로세스에서 하루 캐시한 한국어 사전과 결합한다. 누락된 이름은 만들지 않으며 오류·해석할 수 없는 응답으로 기존 스냅샷을 지우지 않는다.

## 7. API / 상호작용 (API & Interaction)

설정 함수는 명시적 boolean을 받고 같은 요청의 재실행을 허용한다. 읽기는 내 선택·총원만 돌려준다. /games의 이름·인기 검색과 별도 섹션에 관심 1명 이상인 게임을 관심 수 내림차순으로 표시한다. 동률은 이름과 app ID로 정렬한다. 나만 관심을 표시한 게임도 포함하며 빈 상태를 표시한다. 0명이 된 게임은 섹션에서 사라지고 검색에서는 계속 선택할 수 있다. /parties/new?gameAppId=<id>는 기존 카탈로그의 유효한 게임만 초깃값으로 받아, 검색하거나 제출하기 전까지 모집을 만들지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

콘텐츠·인원은 회원만 조회한다. 태그 요청은 확인된 카탈로그 ID로 고정 Steam 주소에 보내며 시간 제한과 중복 요청 제한을 둔다.

## 9. 테스트 전략 (Testing)

T1 관심 권한·중복·취소·집계 DB 시험(A1,A2). T2 실제 태그와 fixture, 빈 값·장애 검증(A3). T3 브라우저와 모집 초안 검증(A1–A4).

## 10. 범위 밖 (Out of Scope)

Discord·알림·태그 필터·전체 카탈로그 일괄 수집.

## 11. 기각한 접근 (Alternatives Considered)

모집 참가를 관심으로 집계하면 모집 없는 게임에 의사를 표시할 수 없다.

## 구현 계약

### PostgreSQL 마이그레이션 0020

- `game_interests(member_id uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE, app_id integer NOT NULL REFERENCES steam_games(app_id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(member_id,app_id))`. 합계 조회 인덱스는 `(app_id)`다. 관심 설정은 `INSERT ... ON CONFLICT DO NOTHING`, 해제는 회원과 게임을 지정한 DELETE이며 요청자가 보낸 회원 ID는 받지 않는다. 비활성 계정의 표는 합계에서 제외한다.
- 기존 `steam_games`에 `community_tags jsonb NOT NULL DEFAULT '[]'`, `community_tags_checked_at timestamptz NULL`, `community_tags_retry_at timestamptz NULL`, `community_tags_lease_token uuid NULL`를 추가한다. JSON은 `[{id: number, name: string}]`이고 배열 순서가 원본 순위다. weight는 응답 검증에만 사용한다.
- 갱신을 시작할 때 유효기간이 지나고 `retry_at`이 NULL 또는 현재 시각 이하인 행을 단일 UPDATE로 선점하고 UUID와 `retry_at = now()+30초`를 설정한다. retry_at은 선점 중에는 임대 만료, 실패 시에는 다음 시도 시각이다. 성공·실패 UPDATE 모두 앱 ID와 같은 lease token을 검사한다. 성공하면 태그·확인 시각을 저장하고 토큰과 retry_at을 지운다. 실패하면 기존 태그·확인 시각을 유지하고 토큰을 지우며 retry_at을 15분 뒤로 정한다.

### Steam 한국어 태그 요청

1. 서버가 고정 주소 `GET https://api.steampowered.com/IStoreBrowseService/GetItems/v1/`에 URLSearchParams로 `input_json`을 보낸다. 예시는 `{"ids":[{"appid":413150}],"context":{"language":"koreana","country_code":"KR"},"data_request":{"include_tag_count":20}}`이다. 키와 사용자 쿠키는 보내지 않는다.
2. `response.store_items`에서 `appid`가 요청과 일치하고 `success=1`인 항목 한 개의 `tags:[{tagid,weight}]`를 읽는다. 상점 순서로 ID를 중복 제거하고 최대 20개를 사용한다. 명시적인 빈 태그 배열은 정상 빈 결과다. 항목 누락·잘못된 ID·응답 구조 변경은 실패로 처리한다.
3. 서버가 `GET https://store.steampowered.com/tagdata/populartags/koreana`의 `[{tagid,name}]`을 읽고 정수 ID와 비어 있지 않은 이름으로 매핑한다. 하나라도 이름이 누락되면 불완전한 새 결과로 기존 스냅샷을 덮지 않고 다음 시도까지 유지한다. HTML, 장르, 카테고리를 섞지 않는다.
4. 사전 캐시는 프로세스당 24시간이고 진행 중인 요청은 한 Promise를 공유한다. 서버 재시작이나 복수 인스턴스에서 사전 요청이 각각 한 번 발생하는 것을 허용한다. 개별 게임의 갱신 선점은 DB에서 인스턴스 간에도 공유한다.
5. 알려진 카탈로그 ID만 별도 POST로 갱신하고 관심 설정·해제와는 독립적으로 실행한다. 성공한 스냅샷은 목록에서도 재사용한다. 자동 시험은 공개 Steam 대신 fixture 응답을 사용한다.

## 2026-12-05 게임 메뉴 간소화

게임 페이지 로더는 회원만 확인한다. 전체 관심 게임의 초기 조회·정렬을 빼고, 사용자가 검색 결과를 선택할 때 해당 게임만 읽는다. 서버 전환 시 선택·비동기 상태가 새 회원에게 남지 않도록 회원별로 컴포넌트를 초기화한다. 관심 데이터와 DB 스키마는 보존한다.
