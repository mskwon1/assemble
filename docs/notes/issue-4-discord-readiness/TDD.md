# TDD — Discord 수신 동의·DM 확인

- **작업**: issue-4-discord-readiness
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-4-discord-delivery` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0003](ADR-0003-consent-generation.md)

## 1. 개요 / 범위 (Overview)

현재 Discord 회원의 설정·수신 동의·직접 테스트 DM·일회용 확인·ready 상태. 별도 계정 연결은 제거한다.

## 2. 기술 목표 (Goals)

로그인 신원과 수신 준비를 구분하고 본인 DM 확인을 마친 현재 동의 세대만 생성/참가에 사용할 수 있게 한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #3. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

Discord active member → 수신 동의 generation → hash-only challenge/직접 DM → 본인 POST 확인 → ready.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/identity/discord*` | Discord 수신 동의·DM 확인의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/modules/notifications/discord-client*` | Discord 수신 동의·DM 확인의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/settings*` | Discord 수신 동의·DM 확인의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/notifications/confirm*` | Discord 수신 동의·DM 확인의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/` | Discord 수신 동의·DM 확인의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

회원별 delivery preference에 generation, consentAt, confirmedAt, 안전한 전송 실패/시각을 저장한다. Discord subject는 T03 신원에서 얻고 별도 link/relink account가 소유하지 않는다. generation은 동의 상태의 실제 변경마다 증가하며 기존 확인/미소비 challenge를 원자적으로 무효화한다. 동일 동의 값 반복은 no-op이다.

challenge는 32바이트 난수의 hash, member ID, generation, 30분 만료, 소비 시각을 저장한다. raw token은 생성 요청 메모리와 해당 DM URL에만 사용하며 outbox/로그/웹 DTO에 보존하지 않는다. 새 테스트는 이전 미소비 challenge를 교체한다. 전송 결과는 해당 challenge ID/generation 조건으로 기록해 늦은 과거 응답이 새 상태를 바꾸지 못하게 한다.

## 7. API / 상호작용 (API & Interaction)

웹 `/settings`에서 Discord 표시 프로필과 수신 준비를 조회하고 동의/철회·테스트 재시도를 실행한다. 모든 서버 함수는 현재 active 세션을 확인한다. 상태는 미동의/미확인/준비완료/전송실패와 설정누락을 구분한다. 계정 연결 버튼/intent와 관련 endpoint는 제공하지 않는다.

회원 → preference → challenge 순서로 잠근다. 동의 변경과 확인 무효화는 하나의 transaction이며 테스트 생성/확인/결과 기록도 같은 순서를 지킨다. 현재 generation·member·만료·일회 사용을 확인하고 본인 POST 동작으로만 ready를 만든다. GET/loader/prefetch는 소비하지 않는다. 확인 링크의 로그인 복귀는 T03의 안전한 returnTo를 사용한다. 발송 URL은 서버의 검증한 `BETTER_AUTH_URL` origin으로 만들며 요청 Host를 신뢰하지 않는다.

bot token으로 DM 채널 생성 후 메시지를 전송하고 allowed_mentions.parse=[]를 지정한다. 두 HTTP는 전체 8초 deadline을 공유한다. JSON error code 50007, 429 retry_after/global, 401,403,timeout/network/5xx를 구분한다. HTTP는 transaction 밖이며 API 수락만으로 ready가 되지 않는다. T06의 공용 gateway가 나중에 provider 전역 제한/중단을 공유한다. 직접 확인 DM은 hash-only 경계 때문에 outbox로 옮기지 않는다.

생성/참가는 웹/Discord 어디서나 현재 ready를 재검사한다. 조회·탈퇴·동의 응답 등 기존 회원의 다른 웹 기능은 준비 미완료만으로 모두 차단하지 않는다. 계정 변경/합치기는 범위 밖이다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG와 외부 Discord HTTP 대역으로 API 수락≠ready, 동의 generation 변경/동일값 멱등, 타회원/만료/이전세대/중복 확인 거부, HTTP 뒤 늦은 실패의 fencing, 동의 철회와 확인 경합, hash-only 저장을 확인한다. 429/50007/timeout/설정누락을 실제 웹 상태까지 연결해 시험한다. 정상 UI·세션/서버 함수 우회·로그인 복귀도 검사한다.

T04b는 실제 승인된 계정의 DM 수신 후 본인 링크 확인, 철회/재동의와 차단 실패를 기록한다. PRD AC1–AC4는 TASKS a+b에 대응한다. 과거 link/relink 시험으로 새 generation 정책을 검증했다고 주장하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 모집 알림·예약 리마인더·DM 안에서의 일정 응답.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.

## 2026-12-04 · 서버 단위 동의와 최초 제안
N1은 activeMember/초대 검증과 idempotent event_commands를 유지하고 confirmed_at 참조를 모집에서 제거한다. 확정 시간 추가 참가의 DM 예약은 동의한 경우만 수행한다. 웹 일정·방장 양도 등 본행위는 DM 여부와 독립적이다.

N2는 workspace별 members.id를 키로 기존 discord_delivery_preferences 행을 재사용한다. 최초 성공 명령 트랜잭션에서 generation=0, nudge_pending=true인 비동의 행을 INSERT ON CONFLICT DO NOTHING한다. 성공한 삽입만 명령 결과에 표시 신호를 싣는다. 기존 동의 또는 철회 행은 이미 선택한 것으로 본다. 같은 명령 재전송은 저장했던 결과를 복구한다. 승인·나중에·설정 변경 시 pending을 해제하고, 오래된 버튼은 상태를 바꾸지 않는다. 웹은 성공 응답에서만 상세에 신호를 넘기고 현재 로그인 회원과 pending 상태를 확인한다. 서버 전환 중인 다른 탭의 선택이 새 서버에 적용되지 않게 회원 ID도 확인한다. Discord는 기존 private receipt와 사용자·guild·채널·메시지에 묶인 일회용 action binding을 사용한다.

N3는 consent_at과 generation으로 실제 DM 발송·제안 버튼·초대·카드 수정을 검증한다. confirmed_at은 진단 전용이다. 알림 철회·재동의·만료·중복의 기존 차단 동작을 유지한다. 수신을 끈 동안의 과거 알림을 한꺼번에 보내지 않는다. 내 약속에 수동 설정 경로를 제공하며, 테스트 메시지의 실패는 설정에서 확인한다.

검증: 비동의 웹/Discord 생성·참가, 거절/확정 참가, 동시 생성/재시도, 이전 세대 버튼, 서버 간 격리, 실제 웹 클릭, 발송 클라이언트 테스트와 배포 패키지 확인. 운영에서는 승인된 테스트 서버 범위에서 사용자 설정을 보존하며 확인한다.
