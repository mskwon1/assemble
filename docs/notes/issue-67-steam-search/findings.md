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
아직 미실행.
