# 게임 약속 서비스: 기술·아키텍처 추천안

2026-11-04 갱신. 개인 프로젝트, 관리자 초대 회원만 이용, 월 운영비 목표 1만~2만 원. 웹 프레임워크는 사용자 요청으로 TanStack Start를 선택했다. 나머지는 [확정 요구사항](requirements.md)을 구현하기 위한 추천 설계이며, 실제 연동·배포는 아직 수행하지 않았다.

## 추천 구성

**TypeScript + TanStack Start(React) + PostgreSQL을 Railway에서 운영한다.** 한 저장소에 웹/API와 알림 작업 코드를 두고, 실행 프로세스만 웹과 작업자로 나눈다. 예약 알림이 브라우저 접속이나 웹 요청 수명에 의존하지 않도록 한다.

| 영역 | 추천 | 선택 이유 |
| --- | --- | --- |
| 언어·웹/API | TypeScript, TanStack Start(React), TanStack Router | 화면과 서버 기능을 같은 프로젝트에서 개발한다. Server Functions가 인증·입력 검증 후 업무 명령을 호출한다. |
| 빌드·웹 실행 | Vite + Nitro, Node | 공식 Railway 배포 경로를 사용한다. 알림 작업자는 별도 Node 실행 명령을 둔다. |
| 화면 | Tailwind CSS, 로컬 공통 UI | 생성 디자인 토큰과 기본 요소를 공유한다. T02의 Dialog는 브라우저 내장 기능을 감싸며 [선택 근거](notes/issue-2-shared-ui/ADR-0002-native-ui-primitives.md)를 기록한다. |
| DB·접근 | PostgreSQL, Drizzle | 선착순 정원, 전원 동의, 방장 양도를 트랜잭션으로 처리한다. SQL에 가까운 쿼리와 마이그레이션을 사용한다. |
| 인증 | Better Auth | 카카오 로그인과 로그인한 회원의 명시적 Discord 연결을 구현한다. 이메일 없는 카카오 응답을 먼저 검증한다. |
| 알림 | 같은 저장소의 Node 작업자 + DB 알림 테이블 | 보낼 작업과 실패·재시도 상태를 저장해 재시작 후 이어서 처리한다. |
| 캘린더·시간 입력 | FullCalendar Standard | 확정 일정은 월·주·목록으로 표시한다. 가능 시간 입력은 TimeGrid의 일·주 보기와 30분 선택으로 시작하고, 저장·제출·공통 시간 계산은 앱이 담당한다. |
| 검증 | Vitest, 실제 PostgreSQL 통합 테스트, Playwright | 상태 전이, 동시 요청, 모바일 사용자 흐름을 각각 검증한다. |
| 배포 | Railway Hobby: 웹 1개 + 작업자 1개 + PostgreSQL 1개 | 배포·설정·로그를 한 서비스에서 관리한다. |

TanStack Start의 [Railway·Node 배포](https://tanstack.com/start/latest/docs/framework/react/guide/hosting), Drizzle의 [PostgreSQL 지원](https://orm.drizzle.team/docs/overview), shadcn/ui의 [컴포넌트 소스 제공 방식](https://ui.shadcn.com/docs)을 확인했다. FullCalendar는 [Standard의 MIT 라이선스 범위](https://fullcalendar.io/license)를 사용한다. 정확한 패키지 버전과 호환 Node 버전은 구현 시작 시 확인하고 lockfile과 런타임 설정으로 고정한다.

```mermaid
flowchart LR
    U[모바일·PC 브라우저] --> W[TanStack Start 웹·서버 함수]
    W --> P[(PostgreSQL)]
    N[Node 알림 작업자] --> P
    N --> D[Discord 개인 DM]
    W --> K[카카오 로그인]
    W --> O[Discord 계정 연결]
    N --> S[Steam 목록 동기화]
```

사용자는 DM 링크로 웹에 돌아와 입력·동의한다. DM 버튼 자체에서 가입·참가·동의를 처리하지 않는다. 초대 진입·로그인 화면을 제외한 모집·일정·회원 데이터와 공용 캘린더는 활성 초대 회원에게만 제공한다.

## TanStack Start의 역할

화면은 TanStack Router의 파일 기반 라우팅으로 구성한다. 앱의 조회·참가·취소·시간 제출·동의는 `createServerFn`으로 연결하고, 그 안에서 기존 업무 명령을 호출한다. 조회와 상태 변경의 HTTP 메서드를 구분하고 변경은 POST로 처리한다. 라이브러리의 타입 추론과 별개로 서버에서 입력을 검증한다. [Server Functions](https://tanstack.com/start/latest/docs/framework/react/guide/server-functions)

Better Auth와 OAuth 콜백처럼 정해진 HTTP 주소가 필요한 기능은 Server Routes로 연결한다. 일반 업무 명령에 Server Function과 별도 REST API를 동시에 만들지 않는다. 페이지 로더는 서버 함수를 통해 데이터를 조회하고 변경 성공 후 관련 데이터를 다시 읽는다. [Server Routes](https://tanstack.com/start/latest/docs/framework/react/guide/server-routes)

`beforeLoad`는 로그인 화면 이동 등 화면 접근 흐름을 담당한다. 모든 보호된 서버 함수와 서버 라우트는 각각 세션·활성 초대 회원을 확인하며, 업무 명령은 현재 참가자·방장 권한을 확인한다. 요청마다 사용자 정보를 얻고 서버의 전역 변수나 공용 캐시에 사용자별 상태를 보관하지 않는다. Start의 기본 CSRF 보호를 유지하고, 사용자 정의 서버 진입 설정을 둘 때도 보호가 빠지지 않게 한다. [인증 서버 경계](https://tanstack.com/start/latest/docs/framework/react/guide/authentication-server-primitives), [서버 함수 보안](https://tanstack.com/start/latest/docs/framework/react/guide/server-functions)

Railway 웹 서비스는 Vite와 Nitro의 Node 출력을 사용한다. 공식 문서의 빌드 명령은 `vite build`, 실행 명령은 `node .output/server/index.mjs`다. 알림 작업자는 같은 저장소의 별도 실행 명령으로 운영하며 웹 요청이나 SSR 과정에서 예약 루프를 시작하지 않는다. Nitro Vite 플러그인은 계속 개발 중이므로 선택한 Start·Nitro·Node 조합의 프로덕션 빌드와 시작을 먼저 검증한다. [호스팅 구성](https://tanstack.com/start/latest/docs/framework/react/guide/hosting)

## 비용 판단

Railway Hobby는 월 **$5에 $5 사용량을 포함**하며 초과 사용량을 추가 청구한다. $5를 내면 세 서비스가 무제한 제공되는 상품은 아니다. 공개 단가는 RAM $10/GB·월, CPU $20/vCPU·월, 볼륨 $0.15/GB·월이다. [요금표](https://docs.railway.com/pricing/plans)

계산 예시는 웹·작업자·DB의 **평균 합계 RAM 0.6GB, 평균 CPU 0.02 vCPU, 볼륨 1GB**를 가정하면 $6 + $0.40 + $0.15 = **월 $6.55**다. 여기에 전송량·백업·세금이 더해진다. 이 사용량은 실측값이 아니며, 실제 비용이나 원화 예산 충족을 보장하지 않는다. 가입비 $5를 다시 더하지도 않는다. [청구 방식](https://docs.railway.com/pricing/understanding-your-bill)

첫 시험 배포에서 세 서비스의 메모리와 CPU를 측정하고, 대표 사용량이 포함된 1주일 뒤 월 예상액을 확인한다. 환율·세금·선택한 도메인 비용까지 포함해 월 2만 원 안에 들어오는지 판단한다. 운영 환경 하나로 시작하고 상시 개발 환경 복제는 두지 않는다. 비용 알림을 설정하며, 서비스가 중단되는 강제 한도는 알림과 구분한다. [비용 제어](https://docs.railway.com/pricing/cost-control)

Railway 기본 PostgreSQL은 단일 노드다. 백업 설정과 복구 확인을 운영 범위에 포함한다. 완전한 자동 장애 복구를 갖춘 고가용성 DB로 설명하지 않는다. [PostgreSQL 운영 범위](https://docs.railway.com/databases/postgresql)

## 호출자가 사용하는 명령

다음은 구현 코드가 아닌 인터페이스 예시다. `actor`는 요청 본문의 사용자 ID가 아니라 서버가 세션과 활성 회원 상태를 확인해 만든 값이다. 가입 초대권과 공고 참가 신청은 서로 다른 작업이다.

```ts
// 이미 가입한 회원이 화면에서 확인한 확정 시간에 참가한다.
joinEvent(actor, eventId, {
  kind: "acceptFinalTime", proposalId: displayedProposalId, commandId
});

// 방장은 한 명령으로 모집을 다시 연다.
reopenRecruitment(actor, eventId, { expectedRevision, commandId });

// 동의와 양도 수락은 각각 화면에서 확인한 대상을 지정한다.
answerProposal(actor, eventId, { proposalId, answer: "agree", commandId });
acceptHostTransfer(actor, eventId, { transferId, commandId });
```

```ts
type Recruitment = "open" | "closed";
type Schedule =
  | { phase: "uncoordinated" }
  | { phase: "availability"; roundId: RoundId; deadline: Instant }
  | { phase: "proposed"; proposalId: ProposalId; deadline: Instant }
  | { phase: "final"; proposalId: ProposalId }
  | { phase: "cancelled" };

type JoinIntent =
  | { kind: "ordinary"; commandId: CommandId }
  | { kind: "acceptFinalTime"; proposalId: ProposalId; commandId: CommandId };

joinEvent(actor: ActiveMember, eventId: EventId, intent: JoinIntent): Outcome<EventView>;
reopenRecruitment(actor: ActiveMember, eventId: EventId, input: ReopenInput): Outcome<EventView>;
answerProposal(actor: ActiveMember, eventId: EventId, input: AnswerInput): Outcome<EventView>;
acceptHostTransfer(actor: ActiveMember, eventId: EventId, input: TransferInput): Outcome<EventView>;
```

각 명령은 성공한 최신 상태 또는 `full`, `refreshRequired`, `onboardingRequired`, `forbidden` 같은 결과를 돌려준다. 화면에서 정원 검사 → 참가 저장 → 알림 생성 순서를 조립하지 않는다. 동일 명령의 재전송은 인증한 회원과 `commandId`, 요청 내용으로 판별하고, 다른 내용으로 같은 ID를 재사용하면 거절한다.

## 모듈과 데이터 소유권

```text
src/routes/               화면, Better Auth 등 HTTP 서버 라우트
src/router.tsx            라우터 생성·설정
src/server/               Server Functions, 세션·초대 회원 검사
src/modules/identity/     로그인, 초대, 회원 활성화, Discord 연결·수신 준비
src/modules/events/       모집, 참가, 시간 입력·동의, 방장 양도
src/modules/notifications/알림 예약·발송·실패 처리
src/modules/games/        Steam 목록 동기화·검색
src/worker/               알림 폴링과 정기 작업 진입점
```

프로젝트 하나와 실행 명령 두 개로 시작한다. 모듈의 공개 함수로만 접근하도록 import 규칙을 두고, API나 작업자가 이벤트 테이블을 직접 변경하지 못하게 한다. 업무 규칙은 events가 소유하고, 알림 삽입은 동일 트랜잭션에 참여하는 notifications 함수를 통해 수행한다. 캘린더는 최종 확정 일정을 조회해서 표시하며 별도 일정 사본을 관리하지 않는다.

핵심 데이터는 다음과 같다.

- 인증 라이브러리의 사용자·계정·세션, 앱의 초대·활성 회원 정보. Discord 식별자는 연결 계정의 값이 기준이며 별도 데이터는 동의·테스트 수신 상태를 관리한다.
- 공고와 참여 이력. 활성 참가의 `(공고, 회원)` 조합은 유일하다. 취소 후 재참가하면 새 참여 ID를 부여해 과거 참가 때의 응답·작업과 구분한다.
- 시간 조율 회차와 참가자별 제출. 30분 경계로 정규화한 가능 구간과 제출 완료 상태를 구분한다. 초안은 제출로 세지 않는다.
- 변경 불가능한 시간 제안과 참가자별 동의. 동의는 해당 제안과 참여 ID에 연결된다.
- 양도 요청, 알림 작업, 중복 요청 처리 기록, Steam 게임 캐시.

표시는 `Asia/Seoul`, 주 시작은 월요일이다. 실제 시작·종료·마감 시각은 UTC로 저장하고, 주·월의 날짜 범위는 한국 시간 기준으로 계산한다.

## 상태와 동시 요청

**모집 개방 여부와 일정 상태를 분리한다.** `모집 중 + 최종 확정`은 빈자리 충원 상태다. 회차 ID, 제안 ID, 참가자 변경 번호도 구분한다. 참가자 한 명이 바뀌었다고 기존 확정 시간이나 남은 사람의 동의를 무효화하지 않는다.

| 동작 | 같은 트랜잭션에서 보장할 내용 |
| --- | --- |
| 참가 | 방장 포함 정원 검사, 참여 기록, 필요 시 자동 마감·조율 시작·요청 예약 |
| 확정 후 참가 | 현재 제안 ID 확인, 참가와 해당 시간 동의 기록, 새 참가자의 확정 안내·남은 리마인더 예약 |
| 동의 | 현재 제안인지 확인, 현재 참가자 전원의 동의를 검사, 최종 확정과 알림 예약 |
| 참가 취소 | 참여 종료, 해당 참여자의 향후 요청·리마인더 취소, 방장 알림 예약 |
| 방장 양도 수락 | 요청이 현재 유효하고 대상자가 현재 참가자인지 확인, 유일한 방장 교체 |
| 시간 변경 | 추가 모집 마감, 새 제안 생성, 이전 동의·알림 무효화, 현재 참가자에게 재동의 요청 |

해당 공고 행을 먼저 잠그고 현재 상태를 읽어 명령 전체를 처리한다. 관계 행을 쓰는 모든 명령이 이 순서를 지키며, 실제 PostgreSQL 동시 요청 테스트로 정원·전원 동의·유일한 방장 조건을 확인한다. [행 잠금](https://www.postgresql.org/docs/current/explicit-locking.html)

최소 인원은 희망값이다. 확정 전 재오픈은 기존 요청과 기한을 종료하고 가능 시간을 초안으로 보존한다. 재마감하면 새 회차와 기본 24시간 기한을 만든다. 거절·모집 기간 변경은 다시 시간 입력으로 이어진다. 전원이 제출한 뒤 플레이 시간만큼 연속되는 공통 구간을 계산한다.

방장의 시간 제안은 방장 자신의 동의도 기록한다. 일반 참가자의 취소 후에도 현재 참가자 전원 조건을 다시 계산한다. 기한이 지난 미응답은 자동 동의·자동 탈퇴로 처리하지 않는다. 초과 상태를 표시하고 방장이 연장 또는 취소한다. 마감 이후 늦은 응답은 기한 연장 뒤 다시 제출하는 것을 기본안으로 둔다.

확정 후 재오픈과 충원은 기존 일정·동의를 보존한다. 정원이 차면 모집만 닫는다. 시간 변경은 잠정 상태로 돌아가므로 확정 캘린더에서 빠지며, 새 제안에 대한 동의를 다시 모은다. 현재 방장은 양도 완료 전 개인 참가 취소를 할 수 없다. 방장 교체는 일정·동의·기한을 변경하지 않는다.

## 인증과 초대

1. 관리자가 발급한 난수 초대 링크를 카카오 로그인 과정과 안전하게 연결한다. DB에는 원문 대신 해시, 만료·회수·사용 상태를 저장한다.
2. 카카오 인증 성공 후 별도 트랜잭션에서 초대 소모와 회원 활성화를 처리한다. 인증 테이블에 사용자가 생성되어도 활성 회원이 아니면 서비스 데이터에 접근할 수 없다.
3. 카카오 로그인 상태에서 Discord를 명시적으로 연결한다. Discord 단독 가입·로그인 경로를 서버에서 막고, 이메일이 같다는 이유로 계정을 자동 합치지 않는다. 다른 회원이 연결한 Discord 계정도 중복 연결할 수 없다.
4. DM 수신 동의 → 테스트 DM → 로그인한 본인이 DM의 일회용 확인 링크를 열면 모집 생성·참가를 허용한다. 확인 토큰은 회원과 현재 Discord 연결 회차에 묶는다. 계정 재연결 시 테스트를 다시 받으며 이전 연결의 확인 링크로 통과할 수 없다. 새 연결 확인 후에는 아직 유효한 향후 알림 작업의 대상을 갱신하고 다시 활성화한다.

Better Auth는 [카카오 제공자](https://better-auth.com/docs/authentication/kakao)와 [명시적 계정 연결](https://better-auth.com/docs/concepts/users-accounts)을 제공한다. 기본 이메일 요청을 그대로 쓰지 않고 개인 앱의 동의 항목을 확인한다. 이메일이 없는 응답의 매핑은 첫 연동 시험에서 확인한다. 식별 기준은 카카오의 앱별 사용자 ID이며, 이메일 로그인·복구는 제품 흐름에 넣지 않는다.

Start에서는 `src/routes/api/auth/$.ts`의 GET·POST를 `auth.handler(request)`에 연결한다. 브라우저는 Better Auth의 소셜 로그인·연결 엔드포인트에 명시적 POST 요청을 보내고 응답을 처리한다. 서버에서 쿠키를 설정하는 Better Auth API를 호출할 때는 `tanstackStartCookies()`를 마지막 플러그인으로 등록해 응답 쿠키를 전달한다. 일반 업무 서버 함수에서도 현재 요청 헤더로 세션을 독립적으로 확인한다. [Better Auth의 TanStack Start 연동](https://better-auth.com/docs/integrations/tanstack)

세션은 서버 검증 가능한 Secure·HttpOnly 쿠키로 관리하고, 변경 요청의 출처와 OAuth state를 검증한다. Discord 연결로 카카오 표시 프로필을 덮어쓰지 않는다. 카카오 계정 연결 해제를 통한 로그인 경로 상실도 막는다. 최초 관리자 지정은 운영자가 명시한 카카오 식별자에 한정하고 첫 방문자에게 관리자 권한을 주지 않는다.

Discord 봇 자격 증명은 서버에만 둔다. DM에는 봇 자격 증명과 연결된 사용자 ID를 사용하고, 필요하지 않은 사용자 OAuth 토큰은 보관하지 않는다. 실제 연결·DM 성공은 초대 권한과 별개다. 테스트 이후에도 수신 설정 변경으로 실패할 수 있다. [Discord OAuth2](https://docs.discord.com/developers/topics/oauth2), [사용자·DM API](https://docs.discord.com/developers/resources/user)

## 예약 알림

알림의 근거가 되는 업무 변경과 알림 행을 **하나의 DB 트랜잭션**으로 저장한다. 작업자는 약 15초마다 발송할 행을 찾는다. 정상 상태에서 예정 시각으로부터 1분 안에 발송을 시도하는 것을 초기 목표로 하며, Discord 도착 시간을 보장하지 않는다.

1. 만기가 된 작업을 소량 점유하고 임대 만료 시각을 기록한 뒤 트랜잭션을 끝낸다.
2. 발송 직전에 현재 연결 계정과 수신 동의를 확인하고 사건별 유효성을 다시 검사한다. 응답 요청은 현재 회차·제안, 리마인더는 현재 확정 제안과 활성 참여자, 양도 요청은 유효한 요청이어야 한다. 연결이 바뀌면 이전 대상에게 만든 작업으로 새 계정에 자동 발송하지 않는다.
3. DB 트랜잭션 밖에서 Discord를 호출한다. 작업 임대보다 HTTP 제한 시간을 짧게 두고 점유 토큰으로 결과를 기록한다.
4. 일시 오류는 횟수·유효 기간을 제한해 재시도하고 429는 제공된 재시도 시각을 따른다. DM 수신 거부 같은 오류는 실패로 기록하고 웹에서 수신 설정 확인을 안내한다.
5. 작업자 재시작 시 만료된 점유를 회수한다. 이벤트 취소·시간 변경·참가 취소로 무효가 된 작업은 건너뛴다.

작업 종류별 의미 키에 유일 제약을 둔다. 제안/회차 ID, 참여 ID, 알림 종류 등을 포함해 동일 사건을 중복 예약하지 않는다. 방장 대상 알림은 현재 방장을 확인해서 보낸다. 전체 취소 안내는 취소 시점의 수신 대상과 취소 사건을 기준으로 판정하므로, '현재 확정 상태인가' 같은 공통 필터로 취소 안내까지 제거하지 않는다.

새 참가자에게는 확정 안내와 앞으로 도래할 리마인더만 만든다. 기존 참가자의 알림은 충원을 이유로 다시 만들지 않는다. 늦게 확정·참가한 경우 이미 지난 하루 전·1시간 전 리마인더를 생성하지 않고, 약속 시작 뒤에는 남은 리마인더를 폐기한다. 전송 실패로 약속 상태나 참가 여부를 자동 변경하지 않는다.

Discord 수락 직후 기록 전에 프로세스가 종료되면 중복 발송할 수 있고, 마지막 검사 직후 일정이 바뀌면 이전 안내가 도착할 수 있다. DB 중복 예약 방지와 재검사는 이 위험을 줄이지만 외부 발송의 정확히 한 번 처리를 보장하지 않는다. 링크는 항상 최신 웹 상태를 확인한다. [Discord 오류 코드](https://docs.discord.com/developers/topics/opcodes-and-status-codes), [호출 제한](https://docs.discord.com/developers/topics/rate-limits)

## 화면·검색·운영

가능 시간 입력은 초기 버전에서 FullCalendar Standard의 `timeGridDay`·`timeGridWeek`를 사용한다. `slotDuration`과 `snapDuration`을 30분으로 설정하고 interaction 플러그인의 선택 기능을 연결한다. 월 보기는 날짜 탐색에 쓰고 시간 선택은 일·주 보기로 이동한다. 확정 캘린더와 입력 화면은 목적별로 구성하되 같은 라이브러리를 사용한다. 별도 시간 그리드를 처음부터 구현할 필요는 없다. [TimeGrid](https://fullcalendar.io/docs/timegrid-view), [선택](https://fullcalendar.io/docs/selectable), [선택 간격](https://fullcalendar.io/docs/snapDuration)

FullCalendar의 현재 선택 영역은 여러 구간의 영구 저장소가 아니다. `select`로 받은 구간을 앱의 편집 초안에 누적하고 일반 이벤트로 표시한다. 삭제·이동·길이 조절은 초안을 갱신하고, 제출할 때 현재 회차에 해당하는 회원의 전체 가능 구간을 서버에서 검증·저장한다. 이미 제출한 이후의 수정도 해당 조율 상태와 회차를 확인해야 한다. 선택 칸의 색을 보고 제출 완료를 추론하지 않는다.

전원이 제출하면 서버에서 사용자별 구간을 정규화하고 교집합과 필요한 연속 플레이 시간을 계산한다. 공통 후보 구간은 배경 색으로 표시할 수 있다. Background Event 자체는 드래그·리사이즈할 수 없으므로, 편집할 본인 구간은 일반 이벤트로 구분한다. 최종 확정 이벤트를 드래그했다고 확정 시간을 즉시 바꾸지 않으며 기존 재제안·전원 동의 규칙을 따른다. [Background Events](https://fullcalendar.io/docs/background-events)

모바일에서는 길게 누른 뒤 드래그하는 기본 터치 동작을 검증한다. 선택·수정·삭제를 위한 시작/종료 시간 입력 폼과 버튼도 제공해 키보드와 터치 사용을 보완한다. 사람별 독립 행·열을 제공하는 Resource/Timeline 뷰는 Premium 범위다. 초기 화면은 본인 시간 입력과 공통 후보 표시로 구성하므로 Standard로 충족한다. [터치 지원](https://fullcalendar.io/docs/touch), [Premium 범위](https://fullcalendar.io/docs/premium)

Steam 목록은 작업자가 페이지 단위로 동기화하고 이후 주기적으로 갱신한다. 진행 위치를 저장하고 알림 작업을 우선해 긴 전체 동기화가 DM 발송을 막지 않게 한다. 검색은 로컬 DB 캐시에서 수행해 키 입력마다 Steam에 요청하지 않는다. 영어·한국어 게임명 제공 범위와 검색 품질은 실제 목록으로 확인한다. 게임 인원·플레이 시간은 공고 입력값이며 Steam에서 추정하지 않는다. [공식 게임 목록 API](https://partner.steamgames.com/doc/webapi/IStoreService#GetAppList)

일일 DB 백업을 명시적으로 켜고 첫 운영 전에 복구를 시험한다. 작업자 상태, 대기 작업 지연, 실패 DM, 비용 예상액을 관찰한다. 토큰·쿠키·초대 원문은 로그에서 제외한다. 마이그레이션은 배포당 한 번 실행하고, 이전·새 웹/작업자가 잠시 함께 실행되어도 호환되는 변경을 우선한다. [Railway 백업](https://docs.railway.com/volumes/backups)

검증 우선순위는 마지막 한 자리 동시 신청, 이전 제안 동의, 확정 후 재모집, 방장 양도와 참가 취소의 경합, 초대 동시 사용, 작업자 재시작·발송 실패다. Start 연동에서는 화면을 거치지 않은 서버 함수 직접 호출의 권한 검사, SSR·클라이언트 이동에서의 세션, 콜백 쿠키, 프로덕션 Node 시작을 확인한다. Playwright로 모바일 시간 선택과 초대 진입 흐름을 검증하고, 실제 휴대폰의 카카오톡 내부 브라우저에서 로그인·Discord 연결을 별도로 시험한다.

## 비교한 다른 구성

**Vercel 웹/API + Supabase PostgreSQL + Supabase Cron/Edge Function**도 가능하다. 상시 작업자를 없애는 대신 예약 실행과 DB·웹의 배포 및 비밀값을 나눠 관리한다. Vercel Hobby 자체 Cron은 하루 한 번과 시간 단위 정밀도 제한이 있어 이 리마인더의 스케줄러로 쓰기 어렵다. Supabase Cron을 통한 분 단위 함수 실행은 대안이지만, Free의 저활동 프로젝트 정지와 백업 조건을 관리해야 한다. [Vercel Cron](https://vercel.com/docs/cron-jobs/usage-and-pricing), [Supabase 예약 실행](https://supabase.com/docs/guides/functions/schedule-functions), [프로젝트 정지](https://supabase.com/docs/guides/platform/free-project-pausing), [무료 백업](https://supabase.com/kb/faqs/platform/free-plan-backups)

Railway의 5분 간격 Cron으로 작업자를 대체하면 상시 비용을 줄일 수 있으나 알림의 실행 간격도 달라진다. 1분 내 발송 시도 목표와 맞지 않아 기본안으로 선택하지 않았다. [Railway Cron](https://docs.railway.com/cron-jobs)

추천안은 상시 프로세스 비용과 단일 DB의 중단 가능성을 받아들이고, 한 운영 화면·한 런타임·짧은 장애 추적 경로를 얻는다. 공통 업무 명령을 유지하므로 향후 호스팅을 바꿔도 UI가 참가·확정의 내부 절차를 다시 조립할 필요는 없다.

## 다음 구현 단위

먼저 **초대 → 이메일 없는 카카오 로그인 → Discord 연결 → 실제 테스트 DM 수신 확인**을 작은 흐름으로 검증한다. 이어서 공고·참가·마감, 가능 시간·전원 동의, 알림·캘린더·양도를 순서대로 구현한다. 이번에는 문서 근거와 요구사항 대조만 수행했으며 실제 OAuth·DM·Steam 응답, 운영비, 백업 복구는 아직 검증하지 않았다.
