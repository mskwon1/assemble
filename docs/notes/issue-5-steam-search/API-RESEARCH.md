# Steam 목록 API 확인 — 2026-11-04

독립 researcher `steam_api_evidence`가 공식 Steamworks 문서를 확인했다. 실제 키나 목록 요청은 사용하지 않았다.

## 공식 문서로 확인한 계약

- `IStoreService/GetAppList/v1`은 Web API key를 요구한다. 개인 사용자 키의 기본 호스트는 `api.steampowered.com`이다. 인터페이스 문서에 나오는 `partner.steam-api.com`은 publisher key 전용이며 일반 키에는 403을 반환할 수 있다.
- `include_games=true`, `include_dlc=false`, `include_software=false`, `include_videos=false`, `include_hardware=false`를 명시한다. 문서에 없는 `exclude_nongames`를 만들지 않는다.
- 결과는 appid 오름차순이며 다음 요청은 `last_appid`를 사용한다. `max_results`의 기본값은 10,000, 상한은 50,000이다. MVP는 10,000으로 제한한다.
- `if_modified_since`, `last_modified`, `price_change_number`는 문서에 있다. MVP는 24시간마다 전체 목록을 페이지 단위로 다시 읽고 upsert한다. 증분 watermark·삭제 동기화는 이번 범위에 추가하지 않는다.
- 기존 `ISteamApps/GetAppList/v2`는 deprecated이며 대체 경로로 사용하지 않는다.

## 아직 확인하지 못한 응답

공식 페이지는 JSON envelope, 제목의 언어, 이미지 필드, `have_more_results`의 존재를 보장하지 않는다. 구현 adapter의 `response.apps` 및 각 항목의 appid/name 메타 구조는 런타임 검증하는 **통합 가정**이다. 로컬 fixture를 공식 실응답처럼 표현하지 않는다. T05b에서 실제 키의 응답 구조를 민감값 없이 확인하고 필요하면 adapter를 수정한다.

응답이 빈 목록이면 스캔을 끝내고, 비어 있지 않은 페이지가 커서를 전진시키지 않으면 실패로 처리한다. 문서에 없는 continuation boolean이나 짧은 페이지라는 이유만으로 완료를 추정하지 않는다. 스캔 중 실패하면 기존 검색 캐시와 커서를 유지하고 마지막 성공 시각을 갱신하지 않는다.

완료 처리 트랜잭션은 요청 시의 커서를 확인하고 cursor를 NULL로 되돌리며 lastSuccessAt과 다음 실행 시각을 함께 저장한다. 24시간 뒤 새 전체 스캔은 처음부터 시작한다. 실패한 스캔의 재개와 완료한 스캔 이후의 새 주기를 구분한다.

이름·이미지는 실제 제공된 유효 값만 저장한다. 한국어 번역이나 CDN 이미지 주소를 만들어서 제공된 메타처럼 취급하지 않는다. `have_description_language`는 설명 언어 필터이며 한국어 게임명을 반환한다는 보장이 아니다. 이름이 없으면 '이름 없는 게임'을, 이미지가 없거나 실패하면 공통 대체 표시를 사용한다. 선택 데이터는 appid를 유지한다.

근거: [IStoreService](https://partner.steamgames.com/doc/webapi/IStoreService), [Web API 호스트와 호출](https://partner.steamgames.com/doc/webapi_overview), [사용자·publisher 키 구분](https://partner.steamgames.com/doc/webapi_overview/auth), [기존 API 폐기](https://partner.steamgames.com/doc/webapi/ISteamApps).

## 구현 직전 요청 형식 재확인

독립 researcher `steam_api_current`가 공식 문서를 재확인했다. `IStoreService`는 서비스 인터페이스의 `input_json` 호출을 안내한다. 상위 문서는 개별 GET/POST 매개변수도 설명하지만, 구현에서는 `key`를 별도로 보내고 flags·`last_appid`·`max_results`를 URL-encoded `input_json`에 담는다. fixture도 이 요청 형태를 검사한다. 호스트·정렬·페이지 크기 및 응답 구조의 미확인 범위는 위와 같다. 실제 키를 사용하거나 목록을 호출하지 않았다.
