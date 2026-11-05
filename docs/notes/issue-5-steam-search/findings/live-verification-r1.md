# T05b 실제 Steam 제공자 독립 검증 R1

- 검증일: 2026-11-05
- 검증자: `t05b_live_verifier_r1` (구현·기존 관측 작성자와 분리)
- 대상: 기존 main 계열 소스와 T05b 관측 문서. 이 검증은 앱 소스를 변경하거나 추가 Steam 페이지를 DB에 저장하지 않았다.
- 판정: **PASS — T05b의 실제 제공자 접근·부분 페이지 재개·로컬 검색/선택·통제된 실패 보존 조건은 독립 재현되었다.**

## 검증 대상과 한계

T05b의 단일 미완료 조건은 개인 키로 접근 가능한 실제 Steam 목록 호스트와 일부 페이지 동기화·중단/재개·검색 결과를 비밀값 없이 기록하는 것이다. 이 판정은 Steam 로그인/OAuth, Discord, 실제 DM, 전체 카탈로그 완료, 운영 배포를 확인하거나 완료로 표시하지 않는다.

초기 관측자가 제공한 근거는 `LIVE-VERIFICATION.md`의 두 페이지 저장·새 프로세스 재개 기록과 redacted JSON 로그다. 아래 **독립 실행**은 verifier가 같은 현재 DB와 기존 함수를 직접 읽어 확인한 새 근거다. 실제 Steam에는 `requestSteamPage`로 한 번만 읽기 요청을 했고, 결과는 DB에 저장하지 않았다.

## 독립 실행 근거

| 확인 | 실행·관측 | 결과 |
| --- | --- | --- |
| 격리 DB 경계 | 개인 키를 private env에서만 읽은 뒤 `TEST_DATABASE_URL`을 고정 loopback `55433/game_schedule_test`로 덮어쓰고 `databaseUrlFromEnvironment({ purpose: 'test' })`를 통과시킨 뒤에만 `DATABASE_URL`을 설정했다. 개발 DB 포트 55432에는 연결하지 않았다. | PASS |
| 기존 저장 상태 | PG read-only 조회 | cursor `780130`, catalog `20,000`행/`20,000` distinct app ID, 이름 없음 `2`, 한글 포함 이름 `1`, `image_url` `0` |
| 실제 공식 제공자 | 기존 `requestSteamPage({ lastAppId: 508580 })`를 사용한 비저장 읽기 | `10,000`행, first app ID `508600`, last app ID `780130`; 모두 `508580`보다 커서 재개 페이지가 전진함. 이 페이지에는 name 없음 `1`, 한글 name `0`, image URL `0` |
| 통제된 실패 보존 | 현재 cursor 상태에서 기존 `synchronizeSteamCatalogPage`에만 503 Response fetcher 주입 | 호출은 reject했고, 전후 cursor/예약/성공시각 및 catalog total/distinct가 동일했다. 실제 Steam 503을 주장하지 않는다. |
| 로컬 검색·선택 | 기존 `searchCatalogGames`와 `catalogGameByAppId`의 isolated DB read | `Stardew` → `413150` / `Stardew Valley`; 제공된 한글 원문 `유죄 평결` → `449210` / `Verdict Guilty - 유죄 평결`; 번역 별칭 `스타듀` → 0건; `413150` 선택 조회 성공 |
| 제공자/서버 경계 | `src/modules/games/steam.ts`, `service.ts`, `src/server/games.functions.ts` 정적 검사 | 요청 호스트는 `https://api.steampowered.com/IStoreService/GetAppList/v1/`; 검색은 DB SQL이고 Server Function의 games service import는 `createServerOnlyFn` 내부다. 사용자 검색 경로에 Steam HTTP 호출은 없다. |
| 자동 회귀·정적 검사 | `pnpm exec vitest run tests/steam.test.ts`; `pnpm typecheck`; `pnpm lint`; `git diff --check` | 4/4 PASS; typecheck PASS; lint 0 errors/warnings; diff check PASS |

독립 실행의 안전한 결과는 다음과 같이 요약된다. 키 문자열, 요청 query URL, 응답 원문, 사용자 계정 정보는 출력하거나 이 파일에 기록하지 않았다.

```text
test DB validated: true
stored catalog/state: 20,000 / 20,000 distinct, cursor 780130
official non-persisting page after 508580: 10,000 records, 508600..780130, all advancing
controlled 503: rejected; state unchanged: true; catalog unchanged: true
```

## 문서·범위 일치

- `README.md`와 `INDEX.md`는 모두 상태 `리뷰`, 2026-11-05, 같은 한 줄 요약을 표시한다. T05b는 `[~] 독립 검증중`이며 전체 PRD AC와 전체 이슈를 완료로 체크하지 않는다.
- `LIVE-VERIFICATION.md`의 20,000개는 부분 검증이며 전체 Steam 카탈로그·모든 언어/이미지·번역 검색을 의미하지 않는다고 명시한다. 실제 결과도 번역 별칭 `스타듀`가 0건이고 image URL이 없음을 뒷받침한다.
- localhost는 사용자 제공 등록 정보와 이 개발 환경의 실제 동작만 입증한다. 공개 문서가 일반적인 localhost/Origin 정책을 보장하지 않으므로 운영 등록 정보는 배포 시 재확인해야 한다.
- Accepted ADR-0001은 base `167b294`와 SHA-256 `397bdb1bc2d7e0c7264d68e2c0ed78615da8febc409f2d24be806b974a2550b0`으로 동일하다. 이번 문서 변경은 ADR 결정을 바꾸지 않는다.

## 잔여 조건

- 이 검증은 이미 저장된 실제 두 페이지와 비저장 두 번째 페이지 read만 다룬다. 전체 동기화 완료는 검증하지 않았고 실행하지 않았다.
- 별도 PR/병합, 더 넓은 회귀·E2E, OAuth/Discord/DM, 운영 배포는 T05b 판정 범위 밖이며 완료 근거가 없다.
- 검증이 끝나며 55433 test DB를 다른 lane이 사용할 수 있도록 해제했다.
