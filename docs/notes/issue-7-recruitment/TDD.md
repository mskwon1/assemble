# TDD — 모집 만들기·참가·마감·취소

- **작업**: issue-7-recruitment
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-7-recruitment` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md) · [ADR-0002](ADR-0002-phase-and-command-receipts.md)

## 1. 개요 / 범위 (Overview)

모집 생성/목록/상세·내 약속, PartyCard/PartyStatusPair/참가자 조합, 참가·탈퇴·수동/자동 마감·전체 취소 명령.

## 2. 기술 목표 (Goals)

- 모집 open/closed와 일정 phase를 분리하고 참가·마감·취소 명령에서 DB 상태와 사건 알림을 함께 갱신한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #5, #6. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

활성/Discord ready → 검증된 명령 → 공고 row lock → 현재 권한/정원 → 참여/회차/알림 변경 → 최신 상세 조회.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/events/service.ts` | 공고 명령·검증·잠금·receipt·조회 DTO | T07a 독립 구현 검증 2라운드 PASS |
| `src/modules/events/notifications.ts` | 현재 회차·방장·취소 대상 판정과 한국어 DM 링크 | T07a 구현, 실제 provider 발송은 별도 |
| `src/server/events.functions.ts` | 세션 actor·입력 검증·안전한 오류와 업무 명령 연결 | T07b 구현 |
| `src/components/parties/party-ui.tsx`, `party-date.ts` | 공통 모집·참가자·확인·공유 UI와 KST 기간 기본값 | T07b 구현 |
| `src/routes/parties/new.tsx`, `$eventId.tsx` | 생성 폼·상세·현재 권한의 행동과 오류 복구 | T07b 구현 |
| `src/routes/index.tsx` | 활성 모집 목록·로딩·오류·빈 상태 | T07b 구현 |
| `src/routes/me/parties.tsx` | 본인 현재 약속과 취소된 약속 구분 | T07b 구현 |
| `drizzle/0006_pink_raza.sql`, `src/db/schema.ts` | 공고·참여·회차·취소 사건·명령 receipt | T07a 구현 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

host 포함 capacity, desired minimum은 권고값. 활성 참여 unique와 새 참여 ID를 둔다. 명령 ID는 actor+payload에 묶는다. 수동/자동 마감은 같은 조율 시작 함수를 호출한다. 전체 취소 안내의 대상은 취소 당시 참가자로 보존한다.

T07a에서 실제로 필요한 행만 추가한다. 제안·동의·양도 테이블은 해당 후속 작업에서 만든다.

- `events`: Steam app ID, 현재 host member ID, 모집 open/closed, 일정 uncoordinated/availability/cancelled, 기간 종류와 KST 시작일/종료 경계의 UTC 시각, 희망 최소/정원, 30분 배수 플레이 시간, 현재 round ID, 참가자 변경 번호, 생성/취소 시각.
- `event_participations`: 매 참가마다 새 ID, event/member, joinedAt/leftAt. `(event_id, member_id) WHERE left_at IS NULL` 부분 고유 제약으로 현재 참가 하나를 보장한다. host도 같은 행에 포함한다.
- `availability_rounds`: event ID, 새 round ID, 생성/종료 시각, 기본 24시간 deadline. 마감 시 현재 참여 ID들을 기준으로 요청을 만든다. 가능 시간 입력/제출 테이블은 T08에서 추가한다.
- `event_cancellations`와 취소 대상 행: 취소 사건과 당시 participation/member 목록을 보존한다. 현재 참여 집합을 다시 조회해 수신자를 바꾸지 않는다.
- `event_commands`: actor member ID + 검증된 command ID 문자열 고유 키, 명령 종류, 검증 후 정규화된 payload, 결과. 공고 명령 트랜잭션 안에서 함께 기록한다. 같은 ID와 같은 payload는 기존 결과를 돌려주고 다른 payload는 충돌로 거절한다. 실패한 트랜잭션은 receipt도 남기지 않는다.

일정 단계 이름은 아키텍처와 같은 `uncoordinated/availability/proposed/final/cancelled`를 기준으로 한다. 현재 단계의 phase는 T07이 만드는 세 상태만 처리한다. T09 이후 잠정/확정 상태를 추가할 때 참가 취소의 전원 조건 재계산도 같은 명령에 보강한다. 미래 상태를 지금 성공으로 흉내 내는 분기는 두지 않는다.

## 7. API / 상호작용 (API & Interaction)

create/join/leave/close/cancel 조회는 입력검증·active member·업무권한을 서버에서 확인한다. 비밀계정·원문 토큰을 DTO로 보내지 않는다.

입력과 트랜잭션 계약:

1. 생성 입력은 로컬 Steam 캐시에 있는 게임, `week`의 유효한 월요일 날짜 또는 `month`의 유효한 연·월, 양의 정수 최소/정원(`minimum <= capacity`), 양의 30분 배수 플레이 시간이다. 숫자는 유한한 DB 정수 범위여야 한다. 기간은 KST 기준 반열림 범위로 계산하며 이미 끝난 기간이나 전체 기간보다 긴 플레이 시간을 거부한다. 현재 주/월은 남은 날짜가 있으므로 선택 가능하다. 구체적 날짜 문자열 검증은 자동 보정된 잘못된 날짜를 허용하지 않는다.
2. 활성 actor를 서버 세션에서 얻는다. 생성/참가의 새 변경은 트랜잭션 안에서 현재 Discord consent·confirmation·revision을 다시 확인한다. 브라우저의 ready 또는 member ID를 신뢰하지 않는다. 조회는 active member이면 가능하다.
3. command ID는 ASCII 정규식 `^[A-Za-z0-9_:-]{1,128}$`를 만족하는 1–128자의 영문·숫자·`_:-` 문자열이다. 웹은 `crypto.randomUUID()`, Discord는 `discord:<applicationId>:<interactionId>`를 사용한다. 명령 종류와 정규화한 전체 입력을 함께 비교한다. 기존 공고 명령은 event 행을 가장 먼저 `FOR UPDATE`로 잠근다. 그 다음 command receipt와 현재 host/participation/round를 확인한다. 같은 receipt의 성공 결과 재조회는 부작용을 다시 만들지 않는다. 생성은 기존 event가 없으므로 actor/command ID receipt 삽입을 먼저 점유한 뒤 새 event와 host participation을 같은 트랜잭션에서 기록한다. 동시 고유 제약 충돌은 선행 트랜잭션 완료 후 기존 결과를 읽고 같은 종류/입력인지 비교한다. 성공 결과 기록 전 commit하지 않으며 실패와 caller rollback은 점유 receipt도 없앤다. 다른 공고의 행 잠금을 추가로 획득하지 않는다.
   생성의 형식·기간 계산은 payload 비교 전에 수행하되, 현재 시각 기준 기간 종료와 Discord 준비 상태는 신규 변경에만 적용한다. 성공한 같은 명령의 재조회는 기간 종료 후에도 기존 결과를 돌려준다.
4. join은 open/uncoordinated과 현재 활성 인원을 검사하고 참여를 추가한다. 정원이 찼으면 manual close와 같은 `beginAvailabilityRound` 경로로 closed/availability, 새 회차, 전원 요청 작업을 함께 저장한다. capacity=1인 생성도 같은 자동 마감 규칙을 따른다. 이미 마감한 공고를 다시 마감해 회차를 만들지 않는다.
5. leave는 현재 일반 참가자의 참여만 종료하고 해당 participation의 이후 요청 작업을 무효화한다. 공고를 자동 재오픈하지 않는다. host 자신의 leave는 거절한다. 현재 host 대상의 참가 취소 안내를 같은 트랜잭션에 예약한다.
6. cancel은 현재 host만 허용한다. 취소 당시 현재 participation/member 목록을 별도 취소 사건에 보존하고, 기존 업무 요청을 무효화한 뒤 취소 안내를 예약한다. 이후 참가 상태 조회에 따라 취소 수신 대상이 사라지지 않아야 한다.

T06 알림 계약의 최초 제품 등록:

| 종류 | 의미 키 / 수신 키 | 발송 직전 DB 판정 |
| --- | --- | --- |
| `availability-request.v1` | round + participation / member | 현재 availability/동일 round/현재 participation/기한 내. T08은 제출 완료 검사도 추가한다. |
| `participant-left.v1` | 종료 participation / current-host:event | 그 탈퇴 사건이 유효하고 공고가 취소되지 않았는지 확인한다. 매 시도 현재 host를 반환한다. |
| `event-cancelled.v1` | cancellation + snapshot participation / member | 해당 취소 사건의 고정된 수신 대상인지 확인한다. 현재 phase가 final인지 또는 현재 active participation인지는 조건으로 쓰지 않는다. |

실제 enqueue 함수는 T06의 caller transaction client를 받아 사용한다. request의 만료는 round deadline, 탈퇴/전체 취소 안내의 만료는 사건 생성 후 24시간을 초기 운영 기본값으로 둔다. DM 내용은 handler가 DB의 현재 표시 정보를 읽어 생성하며 outbox에 본문을 저장하지 않는다. 재연결·현재 방장 변경의 수신 대상 판정은 T06 정책을 따른다. 모집 명령 안에서 Discord HTTP를 호출하지 않는다.

제품 DM은 한국어로 게임 이름과 다음 행동을 안내한다. 시간 입력은 `/parties/<eventId>/availability?roundId=<roundId>`, 참가 취소·전체 취소는 `/parties/<eventId>`로 연결한다. 참가 취소 안내에는 취소한 회원의 현재 표시 이름도 포함한다. 링크의 기준 주소는 검증된 서버 설정 `BETTER_AUTH_URL`의 HTTP(S) origin만 사용하고 요청 Host나 payload의 외부 주소를 사용하지 않는다. 설정이 없거나 유효하지 않으면 `configuration` 사유로 발송을 유예하며 잘못된 링크를 보내지 않는다. T08이 시간 입력 경로와 오래된 round 검증을 완성한다.

T07b는 인증된 목록/내 약속/상세, 생성 폼, 참가/취소/마감/전체 취소와 링크 복사를 실제 Server Functions에 연결한다. 목록과 상세의 인원은 동일한 현재 참여 집계다. 시간 입력 요청 링크는 T08에서 완성되므로 T07 단계는 내부 검증만 수행한다.

T07b 웹 구현 계약:

- `/`는 현재 활성 모집을, `/me/parties`는 본인이 현재 참여한 공고를 표시한다. 취소된 공고는 내 약속에서 별도 종료 묶음으로 구별한다. `/parties/new`는 생성, `/parties/<eventId>`는 상세다. 익명은 안전한 내부 returnTo를 가진 로그인으로 이동하고 서버 명령도 세션을 다시 검사한다.
- `events.functions.ts`는 알 수 없는 외부 입력을 검증하고 세션의 actor로 공통 명령/조회만 호출한다. 브라우저가 보낸 actor·권한·게임 이름을 사용하지 않는다. 서버 전용 dynamic import 경계로 pg와 Node 모듈이 client bundle에 들어가지 않게 한다. 명령 실패는 안전한 한국어 결과로 바꾸고 SQL·내부 예외를 보여 주지 않는다.
- `PartyCard`, `PartyStatusPair`, `ParticipantStack`과 한국 시간 기간/플레이 시간 요약을 재사용한다. 기본 Button/Card/Field/Avatar/Dialog/GamePicker를 사용하며 중첩 form·중첩 클릭 카드를 만들지 않는다. 게임 검색은 생성 form과 분리하고 선택한 app ID만 저장한다. 긴 이름·이미지 없음·작은 화면에서도 정보와 행동을 유지한다.
- 생성은 게임, 주/월 범위, 방장 포함 최소·정원, 30분 배수 플레이 시간을 입력받는다. 필드 검증·요약 오류를 연결하고 서버 실패 후 초안을 유지한다. 주 범위는 선택한 월요일과 종료일을 한국 시간으로 보여 준다. Discord 미준비이면 설정으로 연결하고 서버의 최종 재검사를 유지한다.
- join/leave/close/cancel은 pending 중 중복 제출을 막고, 성공 후 목록·상세·내 약속을 다시 조회한다. 결과가 불명확한 네트워크 재시도는 같은 입력의 command ID를 유지하며 입력을 바꾼 새 명령은 새 ID를 사용한다. 충돌·마감·권한 변경에는 최신 상태와 재시도 경로를 제공한다.
- 참가 취소·모집 마감·전체 취소는 적용 범위를 설명하는 공통 확인 dialog를 사용한다. 방장 개인 탈퇴는 표시하지 않으며 전체 취소와 구별한다. 시간 입력 중에는 실제 phase를 표시하지만 T08 이전에는 미구현 편집 버튼이나 가짜 응답 진행을 만들지 않는다.
- 링크 공유는 현재 상세의 같은 origin URL을 복사한다. clipboard 실패에는 선택 가능한 링크와 수동 복사 안내를 제공한다. 외부 발송은 하지 않는다. 화면은 로딩·빈 상태·조회 실패·없는 공고·권한 거부·저장 실패를 각각 안내한다.
- 실제 PG 회원 세션과 Steam test fixture로 브라우저의 생성→상세→다른 회원 참가→자동 마감, 최소 미달 수동 마감, 참가 취소, 전체 취소, 내 약속·링크 공유를 검증한다. 외부 provider HTTP만 대역하고 제품 server function은 mock하지 않는다. 모바일/PC, 키보드, 초안 보존, SSR와 클라이언트 이동 및 서버 코드 미포함을 확인한다.

웹과 D01 worker가 같은 업무 명령을 호출할 수 있도록 공개 명령에 caller PoolClient transaction 참여 경로를 둔다. 웹 wrapper는 자체 transaction을 열고, worker는 업무 결과와 inbox receipt를 동일 transaction으로 완료한다. event 행을 먼저 잠그는 순서·명령 receipt·outbox 원자성은 두 경로에서 동일하다. adapter가 events 테이블을 직접 갱신하지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG 마지막자리/중복/동시마감/취소를 검증한다. 두 DB 연결의 동시 마지막 자리 신청에서 참여 한 건만 늘고 round/request도 한 세트여야 한다. 동시 중복 생성은 event 하나와 같은 결과를 만든다. 같은 actor/command/kind/payload 반복은 같은 결과, 다른 kind 또는 payload 재사용은 거부한다. 외부 caller transaction의 rollback도 receipt를 포함한 모든 행을 없앤다. 강제 실패 시 참여·회차·outbox·receipt 모두 롤백되는지 확인한다. capacity=1 생성 자동 마감, 최소 미달 수동 마감, 비활성/Discord 미준비 직접 호출, host 개인 탈퇴 거부, 일반 탈퇴 후 jobs 무효화·host 안내, 전체 취소 snapshot 안내를 포함한다. handler 시험은 실제 PG 상태와 외부 HTTP 대역을 사용한다. T07a 서버·DB와 T07b 목록/내약속/상세/공유 UI를 별도 PR로 내고 모두 통과해야 이슈를 닫는다.

- PRD AC1–AC6 → 아래 TASKS의 T07 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 가능 시간 편집·전원 동의·재오픈·양도.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.

## 서버 관리자 모집 관리

관리 페이지와 읽기·쓰기 서버 함수는 요청 시점의 회원을 사용한다. DB에서 활성 관리자 역할과 서버를 확인하고 이벤트 행을 잠근다. 방장과 관리자는 같은 취소 전이로 참가자 알림, 공지, 예약 이벤트 정리를 한 번만 수행한다. 제거는 취소된 이벤트에 관리자 및 시각을 기록한다. 웹과 Discord 회원 목록·과거 딥 링크에서도 제거된 모집은 조회할 수 없다. 관리자는 별도 목록에서 확인한다. 기존 기록에 적용 가능한 nullable 열을 추가하고 앱 배포 전 마이그레이션한다.

## 회원 홈과 모집 목록

브랜드는 보호된 홈(/), 주요 탐색의 모집은 독립 목록(/parties)을 연다. 기존 상세·편집·생성 주소를 유지하며 목록 복귀, 가이드, 캘린더의 모집 링크를 새 목록으로 연결한다. 각 화면은 세션으로 선택한 서버를 사용한다. 홈은 기존 요청별 기한·대상 식별·재시도를 보존한다. 요청에 표시한 모집은 내 약속에서 제외하고 이미 참가한 모집은 홈의 열린 모집에서 제외한다. 취소·지난 확정 약속은 홈에서 제외하고 가까운 확정 일정부터 보여 준다. 두 목록 모두 기존 PartyCard를 그대로 사용하며 모집 탭의 전체 목록에는 자신이 참가한 열린 모집도 포함한다. 각 데이터의 빈 상태와 실패 상태를 구분한다.
