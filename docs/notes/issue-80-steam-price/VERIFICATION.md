# 검증 기록

한국 상점 appdetails에서 스타듀 밸리의 KRW 가격과 도타 2의 무료 플래그를 확인했다. 외부 가격은 테스트에 고정하지 않는다.

## 계획 검토 — PASS

독립 verifier가 R1–R3와 A1–A4의 R/T 연결, 실제 이벤트 DTO와 모집 정보의 경로, 캐시·실패·재시도 계약, 문서 메타데이터를 확인했다. 무료 플레이와 일시적인 100% 할인은 구분하고 세일 종료 시각은 추정하지 않는다.

## 한국 상점 응답 표본

2026-11-23 조회한 It Takes Two의 KRW 응답은 `initial=4400000`, `final=880000`, `discount_percent=80`이었다. 금액을 각각 100으로 나눠 얻은 44,000원·8,800원 중 현재가가 Steam의 `final_formatted`와 일치했다. 도타 2는 `is_free=true`이고 가격 필드가 없었다. [It Takes Two 응답](https://store.steampowered.com/api/appdetails?appids=1426210&cc=kr&filters=basic,price_overview) · [도타 2 응답](https://store.steampowered.com/api/appdetails?appids=570&cc=kr&filters=basic,price_overview)

## 구현 검증

- 서버·DB 회귀 465개와 Chromium 브라우저 회귀 148개가 통과했다. 모집의 가격과 상점 링크, 360px 화면, 만료 후 참가, 워커 동시 요청과 429 재시도를 포함한다.
- 타입 검사, 린트, 디자인 동기화 검사, 프로덕션 빌드와 기동 검사가 통과했다. 빌드한 앱에서 인증 후 화면 이동과 DB 반영까지 확인하는 브라우저 시험 1개도 통과했다.
- Discord 모집 명령과 채널 응답 현황은 실제 핸들러가 만드는 메시지와 버튼으로 검증했다. 개인 서버에 시험 메시지를 발송하지 않았다. 명령에 대한 개별 답장은 실행 시점 기준이며, 활성 응답 현황 메시지는 워커가 갱신한다.

## 독립 구현 검토와 병합 — PASS

독립 verifier가 공통 표시와 Discord 렌더 시험 12개, 격리 PostgreSQL에서 마이그레이션·가격·모집·Discord 통합 시험 62개를 다시 실행했다. A1–A4, 타입 검사, 린트, 디자인 동기화, diff 검사를 통과했다. GitHub CI도 통과했고 기능은 main의 `947bdad`에 반영됐다. [기능 PR #81](https://github.com/mskwon1/game-schedule-arrange/pull/81) · [CI 결과](https://github.com/mskwon1/game-schedule-arrange/actions/runs/45156335531)
