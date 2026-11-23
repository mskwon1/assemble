# ADR-0001-kr-price — Steam 모집 가격

- 상태: Accepted
- 날짜: 2026-11-23

## 맥락 (Context)

두 프로세스가 같은 게임의 현재가를 읽어야 한다.

## 결정 (Decision)

Steam 한국 상점에서 모집에 쓰인 app ID만 워커가 조회한다. PostgreSQL에 공유하고 한 시간 지난 가격은 표시하지 않는다.

## 고려한 대안 (Alternatives)

요청마다 조회하면 Discord 응답 기한과 웹 페이지가 제공자 응답에 묶인다. 전체 카탈로그를 순회하면 미사용 게임도 요청한다.

## 근거 · 증거 (Rationale & Evidence)

한국 상점 appdetails의 basic,price_overview에서 무료 게임의 is_free와 유료 게임의 KRW 가격을 확인했다. 게임 목록 API는 가격 변경 단서만 제공한다.

## 결과 (Consequences)

첫 동기화 전에는 확인 불가와 상점 링크가 보인다. 발송된 Discord 명령 응답은 그 시점의 스냅샷이다.
