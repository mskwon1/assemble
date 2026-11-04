# T07b 웹 구현 계약 검토

- **검토일**: 2026-11-05
- **검토 범위**: T07b 구현 전의 PRD·TDD·TASKS·ADR, 현재 events 공개 API, 디자인·표면 계약
- **판정**: PASS

## 확인한 계약

1. PRD AC6과 TASKS의 목록·내 약속·상세·현재 상태·다음 행동·링크 수동 공유가 TDD의 `/`, `/me/parties`, `/parties/new`, `/parties/<eventId>`와 생성/참가/탈퇴/마감/취소·공유 계약으로 연결된다. T08 이전에는 시간 입력의 상태만 표시하고 편집이나 가짜 진행을 만들지 않는 경계도 명시되어 있다.
2. 현재 `src/modules/events/service.ts`의 `listEvents`, `listMyEvents`, `getEventDetail`, `createEvent`, `joinEvent`, `leaveEvent`, `closeEvent`, `cancelEvent`와 DTO의 `canJoin`, `canLeave`, `canClose`, `canCancel`, `currentRoundId`가 계획한 화면·행동을 수용한다. 취소된 공고는 `listMyEvents`에 남고 활성 목록에서는 제외되므로 내 약속의 종료 묶음으로 표시할 수 있다.
3. `events.functions.ts`의 세션 actor 확인·불명 입력 검증·server-only dynamic import, 한국어 안전 오류 변환, client bundle 검사 요구가 현재 `games.functions.ts`·`notifications.functions.ts`의 Start server function 경계와 일치한다. 브라우저가 actor, 권한, 게임 표시 이름을 보내지 않는 경계도 명시했다.
4. `PartyCard`, `PartyStatusPair`, `ParticipantStack`, 기본 Button/Card/Field/Avatar/Dialog/GamePicker와 디자인 문서의 상태·접근성·반응형 계약을 사용하도록 했다. 생성 폼의 초안 보존, 확인 dialog, 44px/키보드, 이미지·긴 이름 대체, 공유 clipboard 실패 경로도 빠지지 않는다.
5. command ID 재사용 규칙은 Accepted ADR-0002의 actor+명령+정규화 입력 receipt 규칙과 충돌하지 않는다. 서버의 readiness 재확인은 유지하며 UI의 설정 링크가 권한 우회가 되지 않는다.
6. 실제 PG 세션·Steam fixture·실제 product server function을 사용한 브라우저 흐름과 SSR/client navigation·bundle 검사 요구가 T07a의 별도 실제 PG 수용 시험을 대체하지 않도록 분리되어 있다.

## 경계와 후속 검증

- 이 판정은 구현 전 문서 계약만 대상으로 한다. 현재 T07a/T07b 앱 기능, Discord 실제 발송, T08 시간 입력 경로의 동작은 검증하지 않았다.
- T07b 구현 뒤에는 TDD에 적은 브라우저 시나리오와 client output의 Node/pg 미포함을 독립 verifier가 실제 실행으로 확인해야 한다.
