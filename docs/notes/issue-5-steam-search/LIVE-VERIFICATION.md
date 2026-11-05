# T05b 실제 Steam 제공자 검증

- 날짜: 2026-11-05
- 대상 소스: main `1dfd7a523b1451001491314f1bf83c3d9b4433f2`의 기존 games module. 이 검증에서 앱 소스를 수정하지 않았다.
- 제공자: `https://api.steampowered.com/IStoreService/GetAppList/v1/` · 개인 사용자 Web API 키.
- 저장소: 격리 테스트 DB `127.0.0.1:55433/game_schedule_test`. 실제 개발 DB 55432는 사용하지 않았다.
- 상태: main의 실측 완료 및 [독립 verifier R1 PASS](findings/live-verification-r1.md). PR 병합 대기.

## 확인한 순서

1. 사용자가 기존 git 제외 `.env.local`에 키를 준비했다고 알렸다. 키 문자열은 출력·기록하지 않고 존재 여부만 확인했다. 등록 도메인이 localhost라는 사실은 사용자 제공 정보다.
2. 기존 `requestSteamPage`로 실제 제공자에 접근해 10,000개를 파싱했다. 일반 사용자 키와 public API 호스트의 접근을 실측한 근거다.
3. 별도 프로세스에서 환경 파일을 읽은 뒤, `TEST_DATABASE_URL`을 고정된 55433 테스트 주소로 지정하고 `databaseUrlFromEnvironment({purpose:'test'})`가 검증한 주소만 application DB 주소로 사용했다. 테스트 마이그레이션과 시험용 events/catalog 초기화 후 기존 `synchronizeSteamCatalogPage`로 첫 실제 페이지를 저장했다.
4. 같은 API adapter에만 통제된 503 Response를 주입했다. 이것은 실제 Steam 장애가 아니다. 기존 동기화 명령은 실패했고 DB의 10,000개 행·커서·예약 상태는 그대로였다.
5. 프로세스를 종료한 뒤 새 프로세스에서 동일 검증 주소와 키를 읽었다. DB 커서 508580부터 실제 다음 페이지를 요청하고 20,000개의 서로 다른 app ID를 확인했다.
6. 기존 `searchCatalogGames`로 로컬 DB의 영어/제공된 한국어 제목/번역 별칭 검색을 비교하고 `catalogGameByAppId(413150)`으로 실제 선택 값을 확인했다. 사용자 검색 경로는 Steam HTTP를 호출하지 않는다.

## 관측 결과

| 구분 | 결과 |
| --- | --- |
| 첫 페이지 | 10,000행, distinct app ID 10,000, 커서 508580 |
| 통제된 503 | 실패 감지, 행·커서·sync state 동일 |
| 새 프로세스 재개 | 다음 실제 페이지 저장, 20,000행/distinct 20,000, 커서 780130 |
| 영어 검색 | Stardew → app ID 413150, Stardew Valley |
| 실제 제공된 한국어 제목 | app ID 449210, Verdict Guilty - 유죄 평결: 원문 제목 검색 성공 |
| 번역 별칭 | 스타듀 → 0개. 별칭/번역 데이터를 제공하는 기능이 아니다. |
| 제공 필드 | 첫 20,000개 중 name 없음 2개, 한글 포함 name 1개, image_url 0개 |
| 선택 조회 | app ID 413150 → Stardew Valley |

20,000개는 일부 페이지 검증이다. 전체 Steam 카탈로그 동기화 완료 또는 모든 게임의 언어/이미지 제공 범위로 확대 해석하지 않는다. 빈 이름·커버 누락은 기존 UI의 대체 표현을 사용한다. 모든 제공 게임의 한국어 번역이나 Steam 상점 현지화 검색은 이번 요구/구현에 포함되지 않는다.

## localhost 등록 도메인

공식 [키 인증 문서](https://partner.steamgames.com/doc/webapi_overview/auth)는 키에 연결할 도메인 이름을 요구한다. 공개 문서는 localhost 허용 형식이나 요청 Origin/Referer 제한 정책을 명시하지 않는다. [GetAppList](https://partner.steamgames.com/doc/webapi/IStoreService)는 Web API key 인증을 사용하며 우리 게임 목록 요청에는 Steam 사용자 로그인/콜백 설정을 쓰지 않는다.

따라서 현재 localhost로 등록했다고 사용자가 알려 준 키가 이 개발 환경에서 정상 작동함을 확인했다. 임의 도메인이 항상 허용된다거나 운영 도메인 설정을 영구히 무시해도 된다는 주장은 하지 않는다. 배포 때 등록 정보는 실제 서비스 기준으로 다시 확인한다.

## 안전하게 보존한 원본 관측

비밀값·요청 query URL·사용자 Steam 계정 정보는 없다. 다음은 공개 게임 식별자와 시험 DB 상태만 정리한 출력이다.

```json
{
  "phase": "first_real_page_then_controlled_503",
  "provider": "Steam",
  "host": "api.steampowered.com",
  "db": "isolated 55433/game_schedule_test",
  "result": "next",
  "controlledFailure": true,
  "statePreserved": true,
  "state": {
    "last_app_id": 508580,
    "next_sync_at": null,
    "last_success_at": null
  },
  "catalog": {
    "total": 10000,
    "unique_ids": 10000,
    "missing_names": 1,
    "hangul_names": 1,
    "image_urls": 0
  }
}
```

```json
{
  "phase": "new_process_resume_and_local_search",
  "provider": "Steam",
  "result": "next",
  "before": {
    "last_app_id": 508580
  },
  "state": {
    "last_app_id": 780130,
    "next_sync_at": null,
    "last_success_at": null
  },
  "catalog": {
    "total": 20000,
    "unique_ids": 20000,
    "missing_names": 2,
    "hangul_names": 1,
    "image_urls": 0
  },
  "english": [
    {
      "appId": 413150,
      "name": "Stardew Valley"
    }
  ],
  "koreanTranslated": [],
  "providedHangul": [
    {
      "appId": 449210,
      "name": "Verdict Guilty - 유죄 평결"
    }
  ],
  "selected": {
    "appId": 413150,
    "name": "Stardew Valley"
  },
  "completeCatalog": false
}
```
