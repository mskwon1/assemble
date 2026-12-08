# TDD — 관리자 초대·Discord 단일 로그인

- **작업**: issue-3-invited-kakao-members
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-3-discord-members` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0002](ADR-0002-discord-only-identity.md)

## 1. 개요 / 범위 (Overview)

관리자 초대 발급/회수 화면, 일회용 초대, Discord 로그인·세션·활성 회원 경계, 최소 관리자 지정 절차.

## 2. 기술 목표 (Goals)

- Discord는 유일한 로그인 제공자다. Better Auth 계정이 생겨도 초대 소비 트랜잭션을 통과한 active member만 서비스에 접근한다.

## 3. 배경 / 제약 (Context)

선행 T01/T02. 표의 경로는 과거 Kakao 구현에서 존재하는 영역이며 현재 Discord 전환 대상이다. Discord 전환 성공은 아직 검증하지 않았다. [공식 근거](../issue-20-discord-first-plan/API-RESEARCH.md)와 설치된 Better Auth 1.7.16 타입/소스를 대조한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

초대 확인 → 서버에 묶인 OAuth state → Discord callback → 계정 → 초대 단일 소비/회원 활성화 → 보호 화면.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/identity/auth.ts`, `service.ts` | 인증 후크·signed session·초대/활성화 DB 명령 | 실제 Better Auth/PG 경계 |
| `src/server/identity.functions.ts` | viewer·설정 여부·관리자 초대 서버 함수 | 서버 전용 구현 import |
| `src/routes/api/auth/$.ts` | Better Auth GET/POST handler | 제품용 시험 로그인 경로 없음 |
| `src/routes/login.tsx`, `src/routes/invite/$token.tsx` | POST 로그인·실패 안내·초대 intent cookie | 원문 초대 token은 redirect URL에서 제거 |
| `src/routes/admin/invitations.tsx` | 관리자 발급·목록·회수 | 목록에는 원문 URL/token 없음 |
| `src/cli/identity.ts` | bootstrap-invite/list-members/promote | 운영자 CLI, 공개 관리자 우회 없음 |
| `drizzle/`, `src/db/schema.ts` | 인증·초대·회원 스키마와 고유 제약 | 전용 PG에서 마이그레이션 검증 |
| `tests/identity.oauth.test.ts`, `tests/identity.service.test.ts` | 실제 handler·DB의 가입/복구/경쟁 검증 | 외부 Discord HTTP만 대역 |
| `tests/e2e/identity.spec.ts`, `identity-fixtures.ts` | 실제 화면/서버 명령과 정상 형식의 session fixture | 제품 인증 API 대역 없음 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

초대는 기존 7일·난수 32바이트·hash-only, intent는 10분 HttpOnly/SameSite=Lax/HTTPS Secure를 유지한다. member의 신원은 고유한 Discord subject와 auth user ID다. `(provider_id, account_id)` 고유 제약과 callback의 실제 persisted account 대응을 검사한다.

Discord는 `disableDefaultScope:true`, `scope:['identify']`로 설정한다. Better Auth의 필수 로컬 email에는 `${profile.id}@discord.placeholder.invalid`, `emailVerified:false`를 mapProfileToUser로 지정한다. 표시 이름은 global_name/username, 아바타는 provider 매핑을 사용한다. 호환 email을 연락처로 노출하거나 이메일 로그인/복구에 쓰지 않는다. `accountLinking.enabled:false`이고 신규 Discord 로그인에 필요한 OAuth account 자체는 유지한다.

초대 소비와 active member 생성은 같은 앱 transaction이다. 인증 계정만 남은 pending은 새 유효 초대로 복구할 수 있지만 inactive 회원은 자동 복원하지 않는다. 이전 Kakao ID를 Discord ID로 추측하지 않는다. migration 전에 실사용자 존재를 확인하고 기존 행이 있으면 소유 확인된 명시적 대응 없이 자동 병합/삭제하지 않는다. 기존 데이터는 보존하고 열/고유 제약과 로그인 전환을 실제 PG에서 검증한다. 이번 초기 전환 migration은 members가 비어 있을 때만 기존 subject 열과 고유 인덱스의 이름을 Discord로 바꾼다. 회원 행이 하나라도 있으면 DDL 전에 오류로 중단하므로 기존 ID를 재해석하지 않는다. 과거 인증·초대 자료는 삭제하지 않으며, 실제 기존 회원 이전은 소유자가 확인한 명시적 대응이 필요한 별도 전환이다.

## 7. API / 상호작용 (API & Interaction)

모든 보호 웹 server function/route는 Better Auth가 검증한 세션과 현재 active member를 확인한다. 로그인은 실제 POST `/api/auth/sign-in/social`의 provider `discord`, callback은 `/api/auth/callback/discord`다. 초대 진입은 원문 token을 URL에서 제거하고 유효 intent만 서버 OAuth context에 전달한다.

OAuth 시작 자체에는 초대를 요구하지 않아 기존 active 회원이 새 초대 없이 재로그인할 수 있다. 낡은/회수/완료 intent cookie는 무시/삭제하지만 DB 장애를 무효 cookie로 숨기지 않는다. 신규/pending 활성화는 callback의 유효 intent와 persisted Discord account 대응, 초대 일회 소비를 검사한다. 계정 생성 후 hook 실패는 active/session을 만들지 않으며 새 초대로 복구한다. session 생성은 active 회원만 허용한다.

Kakao·다른 provider·명시적/암묵적 계정 연결·unlink·token 조회/갱신·이메일 기반 인증/복구·불필요한 user mutation endpoint는 닫는다. `link-account` action을 로그인 성공으로 허용하지 않는다. Discord 로그인은 T04의 수신 동의/확인 완료가 아니다.

최초 admin은 공개 우회 없이 bootstrap 초대 → 본인 Discord 가입 → 운영자 CLI가 정확한 Discord subject를 지정하는 순서다. 첫 방문자/서버 관리자 역할을 자동 admin으로 취급하지 않는다. `list-members/promote`의 ID 의미와 안내를 전환하고 실제 명령으로 검증한다.

초대/설정/관리 화면의 실패·취소·프로필 대체를 구현한다. Discord 링크에서 로그인으로 이동했을 때 내부 상대 경로만 허용한 returnTo로 원래 보호 화면에 복귀하고 외부 URL/open redirect는 거부한다. 보호 페이지 HTML/OG에는 비로그인 대상의 약속·회원 정보를 넣지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 취소/재시도에서 발견한 복귀 보완: 이미 소비됐거나 만료된 OAuth state는 계속 거부한다. 검증한 개별 흐름의 복귀 주소를 읽을 수 없으면 Better Auth의 전역 오류 복귀를 같은 origin의 `/login?error=oauth`로 고정한다. 이 경우 임의 returnTo를 복구하지 않으며 새 로그인 버튼으로 새로운 state를 시작한다. 실제 signed session의 로그아웃 버튼 → 로그인 화면 → 보호 경로 재접근 거부와 취소 callback 재방문 → 새 로그인 시도를 함께 회귀 시험한다. Discord 자체 SSO와 앱 세션 종료를 구분하며 세션 검증을 완화하지 않는다.

실제 Better Auth handler/PG로 identify-only scope, 호환 email/false verification, 새/기존/pending/inactive 회원, 초대 만료/회수/동시 소비, 중간 실패 복구, 같은 Discord ID의 동시 callback, provider 우회/계정 연결 거부를 검사한다. 기존 데이터가 없는/있는 migration 경로와 자동 병합 없음도 확인한다.

실제 브라우저에서 로그인 POST, callback cookie, SSR/클라이언트 이동, 안전한 returnTo, 관리자 초대 발급/회수, 프로필 오류, 비회원 직접 RPC 호출과 generic unfurl을 검증한다. 외부 Discord HTTP만 대역 처리하며 앱 인증 우회 경로를 만들지 않는다. T03b는 승인된 실제 계정의 이메일 없는 동의·callback·재로그인·실패 복귀를 별도 기록한다. PRD AC1–AC4는 TASKS a+b가 소유한다.

## 10. 범위 밖 (Out of Scope)

- Discord 준비 완료 판정·모집·개인정보 관리 기능 확대.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.

## Discord 표시 프로필 · 2026-12-04

가입의 기존 guild member 검증 응답에서 서버 닉네임 → 전체 표시 이름 → username, 서버 avatar → 사용자 avatar → 기본 avatar를 정규화한다. 초대 디렉터리와 같은 파서를 사용한다. 계정·초대 소유권은 변함없이 Discord ID로 판정한다. OAuth 전역 프로필을 회원 표시 값으로 복제하지 않는다.

운영은 매일 한국 시간 04:00에 별도 EventBridge Scheduler가 기존 worker에 profiles 작업을 전달한다. 분당 sweep과 사용자 wake는 프로필 DB 조회도 하지 않는다. 로컬 worker는 시작 시와 이후 하루 간격으로 실행한다. 오늘 이미 확인한 회원(가입 시 확인 포함)은 건너뛴다. 다음 KST 달력 날짜의 자정을 기준으로 다시 대상이 되므로 작업 시각 편차 때문에 격일로 밀리지 않는다.

활성·연결된 회원을 오래 기다린 순으로 한 명씩 점유한다. 초기 NULL은 즉시 대상이다. 5분 lease는 DB 정밀도 그대로 비교하며 외부 HTTP 호출 동안 트랜잭션 잠금을 잡지 않는다. 반영 시 guild·회원·subject·활성 상태·lease를 재검사한다. 확인된 탈퇴·잘못된 응답·일시 오류에서도 마지막 표시와 권한을 유지하고 다음 날 다시 확인한다. 429는 서버가 제시한 시간만큼 프로필 작업군을 쉬고 전역 제한·인증 실패는 기존 provider 제어에 연결한다. 짧은 제한은 같은 호출에서 기다리고, 5초를 넘어가는 경우 15분까지 지연된 후속 메시지로 이어 간다. 15분 초과 제한·자격증명 차단은 다음 정기 작업에서 재확인한다. 날짜가 지난 메시지는 폐기한다. enqueue 실패는 실행 오류로 남기며 미처리 회원은 다음 정기 작업에서 다시 대상이 된다. 배치가 Lambda 시간 제한에 근접할 때도 기존 SQS에 profiles 후속 메시지를 보내 남은 회원부터 이어 간다. 정상적인 소규모 서버는 일일 호출 한 번으로 끝난다. SQS의 wake와 profiles가 함께 배달되면 둘 다 처리해야 한다. 회원별 처리 완료 시각과 점유 조건으로 중복 배달을 견딘다.

P1은 실제 OAuth 테스트 및 아바타 fallback으로, P2는 예약 실행 경로와 저장된 표시 변경으로, P3는 PostgreSQL 두 서버·만료된 점유·실패·재시도 테스트로 확인한다. 운영은 기존 데이터에 additive migration을 먼저 적용하고 QA 서버의 실제 조회 응답을 저장 값과 대조한다.

## 로그인 전 서비스 소개

공통 로그인 카드의 브랜드 아래에 고정 소개를 배치한다. 서버 렌더 단계에서 읽을 수 있고 OAuth 요청 및 복귀 경로는 기존 흐름을 사용한다.

## 관리자 회원·초대 현황

기존 /admin/invitations에 회원·가입 초대·모집 초대 보기를 두고 모집 관리에서 연결한다. 서버 세션의 활성 관리자 회원을 기준으로 DB에서 서버 범위를 확인한다. 정렬·페이지 나눔으로 과거 기록도 조회한다. 모집 이력은 실제 DM outbox와 서버 멤버 초대 링크를 바탕으로 표시하며 참가 자격만 복사된 참가자는 발송으로 간주하지 않는다. DM 기술 상태, 링크 발급 및 사용, 현재/과거 참가는 구분한다. 서버 간 회원 조인과 초대 대상/발급자도 해당 서버로 한정하고 원문 토큰·Discord ID·알림 payload는 목록에 반환하지 않는다. 발급자 기록에는 nullable 열을 사용한다. 만료 링크를 교체할 때는 이전 링크에 대상·모집 정보를 보관한다. 화면에서 이름이나 게임으로 검색하고 상태별 집계에서 해당 목록을 연다.

관리자 가입 링크 API는 세션에서 얻은 회원 ID를 서비스에 전달한다. DB 트랜잭션에서 현재 활성 관리자 행을 공유 잠금으로 확인한 후 그 행의 서버에서만 조회·발급·회수한다. 초기 서버 설정용 CLI는 활성 관리자가 없을 때만 발급하는 기존 규칙을 유지한다. 일반 회원, 비활성·강등 관리자, 다른 서버의 링크, 유효 관리자와 부트스트랩을 로컬 테스트 DB에서 검증한다.
Discord 채널 현황과 예약 이벤트의 관리자 설정 조회는 기존 withEventRead로 감싸 권한 확인부터 결과 조회까지 하나의 트랜잭션을 사용한다. 쓰기 트랜잭션에서 호출되면 기존 DB 연결을 그대로 재사용한다.
