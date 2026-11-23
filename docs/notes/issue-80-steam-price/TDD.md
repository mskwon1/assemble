# TDD — Steam 모집 가격

## 1. 개요 / 범위 (Overview)

R1·R2 공통 표현, R3 비동기 조회와 캐시, 웹·Discord 노출.

## 2. 기술 목표 (Goals)

A1–A4의 가격 단위·노출 조건·장애 격리를 보장한다.

## 3. 배경 / 제약 (Context)

Steam 한국 상점에서 KRW 정수 원화로 정규화한다. 기존 Node 워커와 이벤트 조회를 이용한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

모집이 있는 게임 선정 → 제한 시간 내 상점 요청 → DB 저장 → 모집 조회 시 신선한 값만 읽기.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

games/store-price.ts 공통 타입·표현, games 가격 어댑터와 worker/index.ts, db/schema.ts와 SQL migration, events/service.ts의 DTO, PartyCard·모집 상세, Discord 명령·현황 렌더.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

steam_games에 nullable KR 가격 JSON과 확인·다음 확인 시각을 추가한다. 기존 행은 빈 값으로 시작한다. 워커 동시 처리에서 늦은 응답은 새 결과를 덮지 못하게 한다. 조회 55분 뒤부터 갱신하며 한 시간이 지난 가격은 숨긴다. 호출은 전체 워커를 통틀어 5초 이상 간격을 두며, 대기할 게임이 없으면 1분 후 확인한다. 일반 실패는 15분 후 재시도하고 429 응답은 Retry-After를 전체 워커에 반영한다.

## 7. API / 상호작용 (API & Interaction)

한국 상점 appdetails?appids=<id>&cc=kr&filters=basic,price_overview. 구매 링크는 저장된 숫자 ID에서 만든다. appdetails 정수 금액은 100으로 나눈 원이며 무료 기본 게임과 유료 게임 100% 할인을 구분한다.

## 8. 보안 · 성능 고려 (Security / Performance)

웹 요청·Discord 처리 트랜잭션에서 외부 HTTP를 호출하지 않는다. 호출 속도, 타임아웃, 실패 재시도를 제한한다.

## 9. 테스트 전략 (Testing)

T1 가격 어댑터·워커·DB에서 유료, 무료, 100% 할인, KRW 부재·오류, 만료·경쟁 검증. T2 웹 카드·상세·회원 목록과 Discord 모집/현황에 공통 가격 표현 검증. T3 전체 회귀·배포 빌드 확인.

## 10. 범위 밖 (Out of Scope)

Steam 결제·최저가 감시·자동 할인 추천.

## 11. 기각한 접근 (Alternatives Considered)

상점 API 실패를 0원으로 바꾸거나 할인 종료 시각을 추정하지 않는다.
