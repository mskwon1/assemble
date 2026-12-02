# Discord OAuth 보강 설계

## 1. 개요 / 범위 (Overview)

기존 로그인·초대·콜백 URL에서 R1~R3을 적용한다.

## 2. 기술 목표 (Goals)

기존 세션을 유지하고 새 로그인에서 코드 교환을 검증한다.

## 3. 배경 / 제약 (Context)

Better Auth 1.7.16이 state에 요청별 verifier를 저장한다. 현재 Discord 어댑터는 인증 URL과 토큰 교환에서 이 값을 생략한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

서버에서 verifier 생성 → S256 challenge만 Discord로 전달 → state·issuer 확인 → verifier와 기존 클라이언트 자격증명으로 서버에서 교환 → 세션 쿠키와 로컬 목적지로 복귀.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

서버 전용 Discord 어댑터 보강, 기존 초대 쿠키 처리, HTTP 인증 경로 헤더. SDK의 프로필 매핑과 계정 키를 재사용한다.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

새 테이블이나 장기 자격증명이 없다. verifier를 URL·로그에 출력하지 않는다. 잘못된 응답은 세션을 만들지 않는다. 구버전 진행 중 요청은 안전하게 새로 시작할 수 있다.

## 7. API / 상호작용 (API & Interaction)

등록된 Discord GET 코드 콜백의 누락·불일치·중복 iss는 토큰 교환 전에 거절한다. SDK가 POST 본문과 쿼리를 합치기 전에 Discord 콜백에 대한 POST를 405(Allow GET)로 거절한다. 취소·회원자격 거절·초대 복귀 오류는 기존 로그인 화면에서 처리한다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증 API, 로그인 문서 및 초대 진입 경로에 no-store와 no-referrer를 적용한다. 세션 및 여러 Set-Cookie를 보존한다. OAuth 네트워크 요청과 권한 범위 identify는 유지한다.

## 9. 테스트 전략 (Testing)

T1은 요청마다 다른 S256 challenge와 토큰 교환 verifier의 실제 해시 일치, issuer 오류 시 교환 0건을 확인한다. T2는 헤더·오류 리다이렉트와 기존 로그인·동시 초대 회귀를 확인한다. T3은 AWS 배포와 운영 공개 응답, Safe Browsing의 실제 회원 로그인 결과를 구분해 기록한다.

POST 콜백 거절을 검증한다. 정상 인증 콜백은 세션 쿠키를 유지해야 한다.

## 10. 범위 밖 (Out of Scope)

Google 분류 결정과 OAuth 공급자 추가.

## 11. 기각한 접근 (Alternatives Considered)

인증 코드를 브라우저 자바스크립트로 처리하면 코드 노출 범위가 늘어난다.
