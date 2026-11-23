# TDD — main 코드 리뷰

## 1. 개요 / 범위 (Overview)

R1 세 Discord 큐, R2 빌드 후 브라우저 시험, R3 Steam 목록 동기화와 R4 네 폴링 루프의 오류 기록.

## 2. 기술 목표 (Goals)

A1 미시작 작업 보존, A2 상한·재시도 유지, A3 로그인 후 읽기·쓰기, A4 멈춘 요청 취소 후 재시도, A5 비밀 노출 없는 실패 진단.

## 3. 배경 / 제약 (Context)

기존 토큰과 PostgreSQL 행 잠금, 테스트 회원 세션을 사용한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

종료 신호 확인 → 단건 선점 → 실행 및 기록 → 상한까지 반복. CI는 빌드 후 Nitro를 실행한다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

세 큐는 src/modules/notifications/service.ts, src/modules/discord/interactions.server.ts, src/modules/discord-events/worker.server.ts에서 처리한다. CI에서 Playwright로 Nitro를 검증한다. R3은 src/modules/games/steam.ts의 requestSteamPage, R4는 src/worker/index.ts의 네 폴링 진입점에 적용한다.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

선점 토큰과 재시도 상태를 재사용한다. 한 배치에서 같은 작업의 재시도 예산을 중복 소비하지 않는다. Steam 요청 시간 초과는 루프의 기존 재시도 대기로 복귀한다. 오류 로그용 상태는 저장하지 않는다.

## 7. API / 상호작용 (API & Interaction)

로그인한 브라우저에서 링크를 누르고 서버에 변경을 저장한다. Steam 요청에는 종료 신호와 인기 조회에서 사용하는 10초 한도를 함께 전달한다.

## 8. 보안 · 성능 고려 (Security / Performance)

기존 SKIP LOCKED, 처리 상한, 불명확한 발송 결과의 복구 정책을 유지한다. 로그는 루프 이름과 미리 정의한 오류 범주만 출력한다. 외부 오류 메시지·스택·URL·페이로드는 기록하지 않는다.

오류 분류에는 요청 시간 초과, 연결 실패, 데이터베이스 오류, 그 밖의 오류를 사용한다. 알 수 없는 오류 코드나 이름은 그대로 출력하지 않는다.

## 9. 테스트 전략 (Testing)

T1 실 PostgreSQL에서 첫 건 중단·점유 시 뒤 작업 확인. T2 Nitro에서 회원 이동과 쓰기 확인. T3 Steam 목록 fetch에 종료 신호와 요청 시간 제한을 결합하고 지연 fixture로 검증한다. T4 네 워커의 오류 로그에 루프와 허용 목록에 있는 오류 분류만 기록하고 민감한 메시지·URL을 출력하지 않는지 검증한다. T5 전체 회귀와 독립 검토.

## 10. 범위 밖 (Out of Scope)

스키마 및 모집 정책 변경, 실제 Discord 전송.

## 11. 기각한 접근 (Alternatives Considered)

이미 실행한 작업의 선점을 일괄 해제하면 중복 실행될 수 있다.
