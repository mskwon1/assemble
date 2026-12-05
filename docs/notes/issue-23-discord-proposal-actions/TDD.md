# TDD — Discord 잠정 일정 동의·거절 버튼

- **작업**: issue-23-discord-proposal-actions
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-23-proposal-actions` · 커밋 — · PR —
- **입력 문서**: PRD.md · ADR-0001-surface-boundary.md

## 1. 개요 / 범위 (Overview)

본인에게 온 DM에서 현재 제안에 동의하거나 거절하고 웹과 같은 결과를 얻는다.

## 2. 기술 목표 (Goals)

공통 업무 규칙을 재사용하며 이 진입점의 권한·상태·실패 경계를 검증한다.

## 3. 배경 / 제약 (Context)

선행 D01, D02a, T04, T09, T12. 아래 경로와 인터페이스는 구현 예정이며 설치 버전의 실제 타입/소스는 착수 시 대조한다. 기존 앱의 실행 기반·DB·UI는 재사용한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

T09 제안 사건 → T06 개인 DM + action binding → 서명된 클릭 → 수신자/현재 제안 검사 → 동일 answerProposal 명령 → 웹·응답 결과.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

`src/modules/discord/components/` (예정 제안 action adapter), `src/modules/notifications/` (T06 DM payload 확장), `src/modules/events/` (T09/T12 명령 재사용).

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

발행 action binding은 member/Discord subject, 수신 동의 generation, participation ID, immutable proposal ID, 목적·expiry를 저장한다. custom_id는 서버가 발행한 불투명 식별자만 담고 권한 증거로 취급하지 않는다. 유일 의미 키로 같은 사건의 binding 중복을 막는다. 원래 메시지의 webhook token을 24시간 보관하지 않는다. 이후 버튼 클릭 자체가 새 interaction이다.

## 7. API / 상호작용 (API & Interaction)

제안 DM에는 게임과 정확한 날짜·요일·시작/종료·플레이 시간·KST, 동의/어려워요 버튼과 웹 응답 링크를 넣는다. 원문 링크로 봇 제어 없이 웹 응답할 수도 있다. Discord actor가 수신자와 같고 active member/current participation/current proposal/response deadline/current consent generation에 맞아야 한다.

동의·거절은 T09의 같은 명령을 호출한다. 새로운 제안·확정 시간 변경·취소·탈퇴·동의 철회는 이전 action binding을 논리적으로 무효화한다. 이미 답한 동일 결과는 중복 확정/알림 없이 현재 결과를 안내한다. 오래된 버튼을 최신 proposal에 자동 대입하지 않는다.

메시지 버튼의 외형 갱신은 최선의 보조 처리다. 실패해도 서버의 현재 상태 검사는 유지하며, click 응답은 본인에게 최신 상태와 웹 링크를 보여 준다. DM 실패가 약속을 취소하거나 웹 동의를 막지 않는다. guild-only slash command와 달리 이 DM component에는 수신자 기반 검증을 사용한다.

## 8. 보안 · 성능 고려 (Security / Performance)

[표면별 계약](../../surfaces.md)을 적용한다. 권한과 현재 버전은 서버에서 재검사하며 공급자 HTTP는 업무 DB transaction 밖에서 호출한다. 원문 token·cookie·DM 내용은 로그나 클라이언트 데이터에 넣지 않는다. UI는 현재 서버 결과를 보여 주고 미완료를 성공으로 바꾸지 않는다.

## 9. 테스트 전략 (Testing)

웹/Discord 동시 마지막 동의, 거절 후 이전 버튼, reschedule/withdraw/expiry 후 클릭, 다른 actor가 같은 binding을 전달한 요청, 동의 generation 변화, 발송/메시지 갱신 실패·중복 클릭을 실제 PG와 서명 fixture로 확인한다.

PRD AC1–AC4를 TASKS의 같은 기준과 대조한다. 실제 업무 DB/서버 경계를 사용하고 외부 HTTP만 대역 처리한다. 독립 verifier와 구현자가 다른 리뷰를 거친다.

실제 제공자 b: 승인된 수신자의 실제 DM에서 동의/거절을 누르고 전원 확정 또는 새 시간 입력 회차 및 웹 결과가 일치하는지 확인한다. 오래된 메시지·잘못된 수신자·응답 기한을 실제 버튼 흐름에서 확인한다.

## 10. 범위 밖 (Out of Scope)

DM에서 30분 시간표 편집, 채팅 문장 해석, 방장 제안·양도 UI의 봇 복제.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 최종 판단으로 사용** — 현재 DB 권한·기한·버전과 다를 수 있어 거절한다.
2. **실패를 숨기고 다음 단계 진행** — 현재 결과·재시도/웹 복귀 경로를 명시한다.

착수 시 구체화한 상세 계약은 [IMPLEMENTATION-CONTRACT.md](IMPLEMENTATION-CONTRACT.md), 경계별 시험은 [TEST-MATRIX.md](TEST-MATRIX.md)를 따른다. Outbox-owned pending→active binding, action/status inbox mode, 제한된 status registry와 atomic delivery를 사용한다. T09의 기한 이후 웹 reject 정책은 그대로 두고 만료된 DM은 조회 안내만 제공한다.

## 2026-12-05 전달 후 변경된 응답 기한

방장이 DM 전달 뒤 응답 기한을 앞당기면 카드에 표시된 최초 기한과 현재 제안의 기한이 다를 수 있다. 업무 명령에서 제안 행을 잠근 후 현재 제안·참가와 현재 기한을 함께 확인한다. Discord에서 요청한 동의와 거절 모두 현재 응답 기한이나 시작 시각에 도달하면 참가 응답과 다음 회차를 변경하지 않는다. 같은 요청의 성공 영수증 재사용, 기존 카드의 원래 만료 시각, 웹의 명시적 재조율을 보존한다.

Discord 응답에는 기한 초과와 최신 제안을 여는 링크를 표시한다. 과거 제안이나 다른 참가자의 상태는 공개하지 않는다. 검증은 이미 전달된 카드의 기한을 앞당긴 뒤 동의와 거절 각각의 안내, 응답·회차 보존, 웹에서의 명시적 재조율로 한다.
