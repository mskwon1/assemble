# TDD — 웹과 Discord의 한국어 문구

## 1. 개요 / 범위 (Overview)

실서비스 웹과 Discord의 한국어 문구를 검토한다.

## 2. 기술 목표 (Goals)

R1–R3을 적용하고 행동 검증을 유지한다.

## 3. 배경 / 제약 (Context)

입력값·오류 코드와 Discord 명령 계약을 보호한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

로컬 스킬로 정적 문구를 검토한 뒤 기존 표시 위치를 수정한다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

routes, components, server와 Discord 명령·알림 모듈을 검토한다.

`src/routes/login.tsx`, `src/routes/parties/`, `src/components/scheduling/`, `src/server/*.functions.ts`의 화면 출력과 `src/modules/discord/commands`, `src/modules/events/notifications.ts`, `src/modules/discord-channel-status/render.ts`의 사용자 메시지가 표본이다. 코드 diff에서 command name·custom ID·상태 enum·오류 코드·보간식·링크 대상·접근성 이름을 원문과 대조한다. 테스트 fixture는 바뀐 문구를 기대하는 부분만 수정한다.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

종전 상태값과 사용자 데이터를 그대로 사용한다.

## 7. API / 상호작용 (API & Interaction)

행동 버튼, 접근성 이름, 멘션, 링크의 의미를 보존한다.

## 8. 보안 · 성능 고려 (Security / Performance)

개인정보를 입력으로 쓰지 않고 고정 문구만 검토한다.

## 9. 테스트 전략 (Testing)

A1 전후 대조, A2 기존 서버·브라우저 회귀, A3 타입·린트·빌드·디자인 동기화를 검증한다.

## 10. 범위 밖 (Out of Scope)

사용자 글, 과거 작업 기록, 내부 로그, 게임 이름.

## 11. 기각한 접근 (Alternatives Considered)

런타임 AI 호출과 일괄 치환은 사용자 데이터와 상태 계약을 바꿀 수 있다.
