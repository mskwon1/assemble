# TDD — Discord 명령 수신·인증·중복 처리

- **작업**: issue-21-discord-interactions
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-21-discord-interactions` · 커밋 — · PR —
- **입력 문서**: PRD.md · ADR-0001-surface-boundary.md

## 1. 개요 / 범위 (Overview)

서명된 Discord 요청을 같은 서비스 회원과 업무 명령으로 안전하게 연결한다.

## 2. 기술 목표 (Goals)

공통 업무 규칙을 재사용하며 이 진입점의 권한·상태·실패 경계를 검증한다.

## 3. 배경 / 제약 (Context)

선행 T03, T06. 아래 경로와 인터페이스는 구현 예정이며 설치 버전의 실제 타입/소스는 착수 시 대조한다. 기존 앱의 실행 기반·DB·UI는 재사용한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

서명 검증 → 현재 초대 회원/호출 위치 → inbox commit → ephemeral defer ACK → 독립 worker claim → 업무 명령/결과 원자 저장 → 응답 수정.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

`src/routes/api/discord/interactions.ts` (예정 HTTP 진입점), `src/modules/discord/` (예정 서명/actor/inbox/dispatch), `src/worker/` (기존 실행 진입점 확장), `drizzle/` (예정 inbox/action binding).

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

inbox는 `(application_id, interaction_id)` 고유 키, 검증된 actor ID, 허용 명령과 정규화한 payload digest, 처리 상태/lease token/expiry, 결과 receipt를 보존한다. 원문 요청 전체를 저장하지 않는다. webhook token은 인증된 암호화로 저장하고 AAD에 application/interaction ID를 묶으며 최대 15분의 hard expiry를 둔다. 성공·만료 시 암호문을 제거하고 로그/DTO에 token을 노출하지 않는다. 별도 서버 환경값 `DISCORD_INTERACTION_ENCRYPTION_KEY`를 사용한다.

업무 commandId는 `discord:<applicationId>:<interactionId>`로 결정적으로 만들고 T07의 1–128자 command ID 경계를 따른다. 동일 ID/동일 payload 재전달은 같은 접수 결과이며 다른 payload는 거부한다. 신선한 요청의 timestamp 허용 창은 5분을 앱 기본값으로 둔다. 창 밖 replay와 악의적인 동일 ID 변조는 업무 변경 없이 거부한다.

## 7. API / 상호작용 (API & Interaction)

원문 body와 X-Signature-Ed25519/X-Signature-Timestamp를 먼저 확인한 뒤 JSON을 읽는다. 검증된 PING은 PONG으로 응답한다. guild command는 설정한 application ID, 단일 guild ID, 허용 channel ID와 active app member를 검사한다. role은 가입 권한이 아니다. guild가 없는 DM component는 D03의 발행된 action binding과 actor를 검사한다. 브라우저 cookie를 요구하거나 신뢰하지 않는다.

변경/일반 조회는 3초 이내 ephemeral deferred ACK를 반환하되 inbox commit 이후에만 접수로 답한다. 접수 트랜잭션에 짧은 timeout을 두고 DB 실패 시 변경 없이 즉시 재시도 안내를 돌려준다. HTTP 응답 뒤 임의의 fire-and-forget 작업을 실행하지 않는다. autocomplete는 defer 대상이 아니므로 local DB의 제한된 조회를 3초 안에 끝내거나 빈 결과로 응답하며 업무 상태를 바꾸지 않는다.

worker는 claim transaction을 끝낸 뒤 현재 actor/권한과 실행 deadline을 재검사한다. 업무 시작 전 token 만료이면 expired로 종료하고 업무를 수행하지 않는다. handler는 caller transaction client로 같은 업무 명령을 호출하고, 업무 결과와 inbox 결과 receipt를 같은 transaction에 기록한다. events의 event-first lock 순서를 유지하고 마지막 inbox 갱신의 lease 조건이 실패하면 업무 transaction도 rollback한다. HTTP 응답 전송은 commit 뒤다.

결과 receipt가 있으면 업무를 다시 실행하지 않고 응답 전달만 재시도한다. commit 후 webhook 전달 전에 token이 만료하면 업무 결과를 유지하고 응답 실패로 남기며 웹에서 결과를 조회한다. 정확히 한 번 도착은 보장하지 않는다. inbox loop는 Steam/DM loop를 막지 않고 T06 lease/fencing/종료 규약을 재사용한다. production handler registry는 D02/D03 첫 사용 전에는 비어 있고 시험 handler만 주입한다. 실제 없는 명령을 등록하지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

[표면별 계약](../../surfaces.md)을 적용한다. 권한과 현재 버전은 서버에서 재검사하며 공급자 HTTP는 업무 DB transaction 밖에서 호출한다. 원문 token·cookie·DM 내용은 로그나 클라이언트 데이터에 넣지 않는다. UI는 현재 서버 결과를 보여 주고 미완료를 성공으로 바꾸지 않는다.

## 9. 테스트 전략 (Testing)

raw body 변경·잘못된 서명/시간/app/guild/channel·비초대자·비활성 회원·DM 수신자 불일치·같은 ID 중복/변조·ACK 전 crash·worker 재시작/lease 경합·업무 rollback·commit 후 응답 실패·처리 전후 token 만료를 실제 PG와 서명 fixture로 검사한다. 테스트 시 3초 내 ACK, autocomplete bounded response, plaintext token 미저장을 확인한다.

PRD AC1–AC4를 TASKS의 같은 기준과 대조한다. 실제 업무 DB/서버 경계를 사용하고 외부 HTTP만 대역 처리한다. 독립 verifier와 구현자가 다른 리뷰를 거친다.

실제 제공자 b: 개발용 HTTPS endpoint에 실제 앱의 PING/서명된 요청이 도달하고 지정 시험 서버·채널에서 초대 회원만 요청할 수 있는지 확인한다. D02 명령을 등록하기 전에는 공식 PING과 프로토콜 시험만 수행하고 D01b 완료의 실제 command 관찰은 첫 D02 시험과 함께 기록한다. D02a는 검증된 D01a에 의존할 수 있다.

## 10. 범위 밖 (Out of Scope)

제품 모집 명령 전체, 일반 메시지/Gateway/개인 설치, 공개 채널 게시, 유료 운영 배포.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 최종 판단으로 사용** — 현재 DB 권한·기한·버전과 다를 수 있어 거절한다.
2. **실패를 숨기고 다음 단계 진행** — 현재 결과·재시도/웹 복귀 경로를 명시한다.
