# TDD — 모집 만들기·참가·마감·취소

- **작업**: issue-7-recruitment
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-7-recruitment` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md)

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
| `src/modules/events/` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/server/events.functions.ts` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/components/parties/` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/parties/` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/index.tsx` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/me/parties.tsx` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/` | 모집 만들기·참가·마감·취소의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

host 포함 capacity, desired minimum은 권고값. 활성 참여 unique와 새 참여 ID를 둔다. 명령 ID는 actor+payload에 묶는다. 수동/자동 마감은 같은 조율 시작 함수를 호출한다. 전체 취소 안내의 대상은 취소 당시 참가자로 보존한다.

T07a에서 실제로 필요한 행만 추가한다. 제안·동의·양도 테이블은 해당 후속 작업에서 만든다.

- `events`: Steam app ID, 현재 host member ID, 모집 open/closed, 일정 preparing/collecting/cancelled, 기간 종류와 KST 시작일/종료 경계의 UTC 시각, 희망 최소/정원, 30분 배수 플레이 시간, 현재 round ID, 참가자 변경 번호, 생성/취소 시각.
- `event_participations`: 매 참가마다 새 ID, event/member, joinedAt/leftAt. `(event_id, member_id) WHERE left_at IS NULL` 부분 고유 제약으로 현재 참가 하나를 보장한다. host도 같은 행에 포함한다.
- `availability_rounds`: event ID, 새 round ID, 생성/종료 시각, 기본 24시간 deadline. 마감 시 현재 참여 ID들을 기준으로 요청을 만든다. 가능 시간 입력/제출 테이블은 T08에서 추가한다.
- `event_cancellations`와 취소 대상 행: 취소 사건과 당시 participation/member 목록을 보존한다. 현재 참여 집합을 다시 조회해 수신자를 바꾸지 않는다.
- `event_commands`: actor member ID + 클라이언트 command UUID 고유 키, 명령 종류, 검증 후 정규화된 payload, 결과. 공고 명령 트랜잭션 안에서 함께 기록한다. 같은 ID와 같은 payload는 기존 결과를 돌려주고 다른 payload는 충돌로 거절한다. 실패한 트랜잭션은 receipt도 남기지 않는다.

현재 단계의 phase는 T07이 만드는 세 상태만 처리한다. T09 이후 잠정/확정 상태를 추가할 때 참가 취소의 전원 조건 재계산도 같은 명령에 보강한다. 미래 상태를 지금 성공으로 흉내 내는 분기는 두지 않는다.

## 7. API / 상호작용 (API & Interaction)

create/join/leave/close/cancel 조회는 입력검증·active member·업무권한을 서버에서 확인한다. 비밀계정·원문 토큰을 DTO로 보내지 않는다.

입력과 트랜잭션 계약:

1. 생성 입력은 로컬 Steam 캐시에 있는 게임, `week`의 유효한 월요일 날짜 또는 `month`의 유효한 연·월, 양의 정수 최소/정원(`minimum <= capacity`), 양의 30분 배수 플레이 시간이다. 숫자는 유한한 DB 정수 범위여야 한다. 기간은 KST 기준 반열림 범위로 계산하며 이미 끝난 기간이나 전체 기간보다 긴 플레이 시간을 거부한다. 현재 주/월은 남은 날짜가 있으므로 선택 가능하다. 구체적 날짜 문자열 검증은 자동 보정된 잘못된 날짜를 허용하지 않는다.
2. 활성 actor를 서버 세션에서 얻는다. 생성/참가의 새 변경은 트랜잭션 안에서 현재 Discord consent·confirmation·revision을 다시 확인한다. 브라우저의 ready 또는 member ID를 신뢰하지 않는다. 조회는 active member이면 가능하다.
3. 기존 공고 명령은 event 행을 가장 먼저 `FOR UPDATE`로 잠근다. 그 다음 command receipt와 현재 host/participation/round를 확인한다. 같은 receipt의 성공 결과 재조회는 부작용을 다시 만들지 않는다. 생성은 새 event와 host participation을 같은 트랜잭션에서 기록한다. 다른 공고의 행 잠금을 추가로 획득하지 않는다.
4. join은 open/preparing과 현재 활성 인원을 검사하고 참여를 추가한다. 정원이 찼으면 manual close와 같은 `beginAvailabilityRound` 경로로 closed/collecting, 새 회차, 전원 요청 작업을 함께 저장한다. capacity=1인 생성도 같은 자동 마감 규칙을 따른다. 이미 마감한 공고를 다시 마감해 회차를 만들지 않는다.
5. leave는 현재 일반 참가자의 참여만 종료하고 해당 participation의 이후 요청 작업을 무효화한다. 공고를 자동 재오픈하지 않는다. host 자신의 leave는 거절한다. 현재 host 대상의 참가 취소 안내를 같은 트랜잭션에 예약한다.
6. cancel은 현재 host만 허용한다. 취소 당시 현재 participation/member 목록을 별도 취소 사건에 보존하고, 기존 업무 요청을 무효화한 뒤 취소 안내를 예약한다. 이후 참가 상태 조회에 따라 취소 수신 대상이 사라지지 않아야 한다.

T06 알림 계약의 최초 제품 등록:

| 종류 | 의미 키 / 수신 키 | 발송 직전 DB 판정 |
| --- | --- | --- |
| `availability-request.v1` | round + participation / member | 현재 collecting/동일 round/현재 participation/기한 내. T08은 제출 완료 검사도 추가한다. |
| `participant-left.v1` | 종료 participation / current-host:event | 그 탈퇴 사건이 유효하고 공고가 취소되지 않았는지 확인한다. 매 시도 현재 host를 반환한다. |
| `event-cancelled.v1` | cancellation + snapshot participation / member | 해당 취소 사건의 고정된 수신 대상인지 확인한다. 현재 phase가 final인지 또는 현재 active participation인지는 조건으로 쓰지 않는다. |

실제 enqueue 함수는 T06의 caller transaction client를 받아 사용한다. request의 만료는 round deadline, 탈퇴/전체 취소 안내의 만료는 사건 생성 후 24시간을 초기 운영 기본값으로 둔다. DM 내용은 handler가 DB의 현재 표시 정보를 읽어 생성하며 outbox에 본문을 저장하지 않는다. 재연결·현재 방장 변경의 수신 대상 판정은 T06 정책을 따른다. 모집 명령 안에서 Discord HTTP를 호출하지 않는다.

T07b는 인증된 목록/내 약속/상세, 생성 폼, 참가/취소/마감/전체 취소와 링크 복사를 실제 Server Functions에 연결한다. 목록과 상세의 인원은 동일한 현재 참여 집계다. 시간 입력 요청 링크는 T08에서 완성되므로 T07 단계는 내부 검증만 수행한다.

웹과 D01 worker가 같은 업무 명령을 호출할 수 있도록 공개 명령에 caller PoolClient transaction 참여 경로를 둔다. 웹 wrapper는 자체 transaction을 열고, worker는 업무 결과와 inbox receipt를 동일 transaction으로 완료한다. event 행을 먼저 잠그는 순서·명령 receipt·outbox 원자성은 두 경로에서 동일하다. adapter가 events 테이블을 직접 갱신하지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 PG 마지막자리/중복/동시마감/취소를 검증한다. 두 DB 연결의 동시 마지막 자리 신청에서 참여 한 건만 늘고 round/request도 한 세트여야 한다. 같은 actor/command/payload 반복은 같은 결과, 다른 payload 재사용은 거부한다. 강제 실패 시 참여·회차·outbox·receipt 모두 롤백되는지 확인한다. capacity=1 생성 자동 마감, 최소 미달 수동 마감, 비활성/Discord 미준비 직접 호출, host 개인 탈퇴 거부, 일반 탈퇴 후 jobs 무효화·host 안내, 전체 취소 snapshot 안내를 포함한다. handler 시험은 실제 PG 상태와 외부 HTTP 대역을 사용한다. T07a 서버·DB와 T07b 목록/내약속/상세/공유 UI를 별도 PR로 내고 모두 통과해야 이슈를 닫는다.

- PRD AC1–AC6 → 아래 TASKS의 T07 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 가능 시간 편집·전원 동의·재오픈·양도.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.
