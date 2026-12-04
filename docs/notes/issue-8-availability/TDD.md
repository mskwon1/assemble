# TDD — 가능한 시간 입력·공통 구간·기한 관리

- **작업**: issue-8-availability
- **작성일**: 2026-11-04
- **관련**: 브랜치 `feature/issue-8-availability` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-implementation-boundary.md) · [ADR-0002](ADR-0002-response-storage-and-commands.md)

## 1. 개요 / 범위 (Overview)

AvailabilityEditor/TimeRangeField/공통 후보 목록, 회차별 제출·교집합 계산, 기간 변경·입력 기한 연장.

## 2. 기술 목표 (Goals)

- 30분 구간을 서버에서 정규화하고 모든 현재 참가자의 제출 후 연속 공통 구간만 계산한다.

## 3. 배경 / 제약 (Context)

선행 이슈: #7. [아키텍처](../../architecture.md)와 [DESIGN.md](../../../DESIGN.md)를 따른다. 아래 경로는 구현 예정이며 실제 코드가 생기면 일치 여부를 검사한다. 정확한 패키지 버전은 설치·빌드로 검증한 lockfile이 기준이다. FullCalendar v7 공식 문서 확인은 [API-RESEARCH.md](API-RESEARCH.md)에 보존하며 설치 시 다시 대조한다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

현재 회차 → drag/manual 편집 → 초안 보존 → 서버 검증 제출 → 전원 여부 → 연속 intersection → 방장 후보.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/events/availability.ts` | 초안·제출·교집합·기한·기간 변경과 현재 회차 조회 | T08a 독립 검증 통과 |
| `src/modules/events/internal/command.server.ts`, `period.ts` | T07/T08의 actor·transaction·receipt와 KST 기간 계산 | 기존 공개 명령 결과 타입 유지 |
| `src/modules/events/notifications.ts`, `src/modules/notifications/service.ts` | 미제출 현재 회차 요청과 발송 직전 최신 lease 기한 검사 | T08a 실제 PG·대역 전송 검증 |
| `src/components/scheduling/` | 달력 어댑터·직접 입력·범례·공통 후보 목록 | 구현 예정; DESIGN의 일정 계층과 일치 |
| `src/server/availability.functions.ts` | 가능한 시간 입력·공통 구간·기한 관리의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `src/routes/parties/` | 가능한 시간 입력·공통 구간·기한 관리의 해당 영역 구현 | 구현 예정; 선행 코드와 실제 이름 대조 |
| `drizzle/0007_cuddly_marvel_boy.sql` | 회차별 response와 draft/submitted range 저장 | 신규·재적용 migration 검증 |

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

UTC instant로 저장, 한국 주/월 범위·월요일 시작을 계산한다. overlapping/adjacent range는 정규화한다. 회차/participation ID를 제출에 묶는다. deadline 기본 24h이며 초과 후 연장 전에는 제출 불가. 기간 변경은 새 회차와 전원 재요청이다.

회차 + participation ID마다 서버 초안과 최종 제출본을 따로 저장한다. 편집과 초안 저장은 제출 횟수/완료 상태를 바꾸지 않는다. 이미 제출한 후의 초안 변경도 마지막 제출본을 덮지 않으며, 화면에 저장한 초안과 제출본의 차이를 표시하고 다시 제출해야 반영됨을 안내한다. 제출은 해당 회원의 전체 구간을 원자적으로 교체한다. 빈 구간 제출은 “가능한 시간 없음”의 명시적 응답이며 미응답과 다르다.

구간은 offset 있는 ISO instant만 받고 finite/start<end/30분 경계/초 단위 0/현재 기간 포함을 서버에서 검사한다. 겹치거나 붙은 구간을 정렬·병합한 뒤 저장한다. 각 현재 참여자의 제출본을 교차시키고, 공고의 연속 플레이 시간보다 짧은 결과는 제거한다. 서로 떨어진 구간의 길이를 합산하지 않는다. 모든 현재 참가자가 제출하기 전에는 공통 후보를 반환하지 않는다. 탈퇴 이력의 제출은 현재 참가자 수와 계산에서 제외한다. 현재 시각보다 이른 후보 시작은 다음 30분 경계로 잘라 미래에 가능한 연속 시간을 다시 확인한다.

구체적인 저장 모델은 ADR-0002를 따른다. response의 round/participation 고유 제약과 범위의 response 외래키·종류·start<end 제약을 둔다. `submitted_at IS NOT NULL`로 제출 여부를 판별하며 구간 개수로 추측하지 않는다. 현재 참가자 중 응답 행이 없는 사람도 미응답 분모에 포함한다. 원본 가능 시간은 본인 것만 DTO에 싣는다.

## 7. API / 상호작용 (API & Interaction)

FullCalendar Standard 일/주 timegrid를 사용하고 작은 화면에 직접 시간 입력 대안을 둔다. 오류 시 draft는 보존한다. 기한 초과는 자동 동의/자동 탈퇴가 아니다.

화면 배치·공통 표시·직접 입력과 행동의 상세 계약 및 실행 검증은 [WEB-CONTRACT.md](WEB-CONTRACT.md)를 따른다. 서버 계약은 이 문서와 ADR-0002를 기준으로 유지한다.

- 저장·제출·기간 변경·기한 변경은 event 행을 먼저 잠그고 actor/current participation/current round/phase를 검사한다. 모든 변경은 T07의 명령 receipt 규칙을 재사용한다. 과거 round 링크는 현재 회차 안내만 제공하고 기존 요청으로 새 회차를 제출하지 않는다.
- 가능 시간 화면은 현재 참가자에게 본인 초안·제출본, 참가자별 응답 여부와 전체 공통 후보만 보낸다. 다른 사람의 원본 가능 시간은 UI DTO에 포함할 필요가 없다. 비참가 active member는 공고 상세로 안내한다.
- 제출 deadline 비교는 서버 시계 기준이다. 기한을 넘긴 제출은 거부하고 초안은 브라우저에 보존한다. 방장의 연장은 새로운 미래 deadline을 저장하며, timeout 자체는 phase/참가자를 변경하지 않는다.
- 기간 변경은 공통 후보가 없는 현재 availability 상태에서 현재 host가 수행한다. 기존 회차/요청을 종료하고 새 기간과 새 24시간 회차·현재 전원 요청을 원자적으로 생성한다. 새 기간과 겹치는 이전 구간은 초안으로만 옮길 수 있으며 제출 상태는 초기화한다.
- 회차 교체·참가 취소·공고 취소의 요청 무효화는 이미 delivered/cancelled인 행을 제외한 모든 미발송 상태를 포함한다. provider/unsupported 일시 중지와 leased도 취소하고 lease token/만료를 비워 오래된 작업자의 결과가 cancelled를 덮지 못하게 한다. 시도 횟수·기존 발송 이력은 보존하며 공고 취소 안내 자체는 제외한다. 전송 준비 전 lease는 발송되지 않아야 하지만 이미 시작한 외부 HTTP의 수신자 도착을 되돌린다고 보장하지 않는다.
- 기한 변경은 동일 회차의 유효한 미발송 요청 만료 시각을 갱신한다. 이미 발송한 요청을 반복 발송하지 않고 별도 자동 독촉은 만들지 않는다. 만료 처리로 취소된 미발송 요청은 명시적 기한 연장 명령에서 해당 round/미제출 참여자만 재활성화할 수 있다. T06의 다른 취소 사유나 전송 횟수 한도는 초기화하지 않는다.
- 미발송 요청의 기한 갱신은 scheduled/retry_wait/paused_readiness뿐 아니라 paused_provider/blocked_unsupported_kind/leased의 만료 메타데이터도 포함한다. blocked_unsupported_kind는 기존 운영자 재시도 명령이 만료 여부를 검사하므로 새 업무 기한을 반영해야 한다. delivered와 재시도 대상이 아닌 failed_terminal은 유지한다. 상태·실패 원인·lease·전송 횟수는 보존하며 expired 취소의 명시적 재활성화만 별도 처리한다. 변경 가능한 기한을 도입하므로 작업자는 전송 준비 시 현재 유효한 lease 행의 기한을 다시 읽는다. 기한 변경과 만료 판정은 해당 행의 잠금으로 직렬화하고 기존 provider-control → outbox 잠금 순서를 유지한다. 이미 시작한 외부 HTTP를 되돌리거나 lease를 초기화해 중복 전송하지 않는다.
- T07 availability-request handler는 현재 round와 participation에 더해 아직 제출하지 않았는지도 검사한다. 웹 요청 카드는 동일한 DB 상태에서 현재 회차와 deadline으로 계산한다. 요청 링크에 round ID를 포함해 종료된 링크를 구분한다.
- 시간 입력 경로는 `/parties/<eventId>/availability?roundId=<roundId>`다. T07 제품 DM과 같은 경로를 사용하고 인증 후 현재 참여·회차인지 다시 확인한다.
- FullCalendar는 전체 월을 timeGrid로 늘리지 않고 기간 내 날짜 탐색 + 일/주 입력을 제공한다. 수동 폼은 KST 날짜/시작/종료를 같은 30분 모델로 변환한다. 필드 오류는 해당 입력과 연결하고 색 외에 범례·목록·응답 상태 텍스트를 제공한다.

공개 명령은 `saveAvailabilityDraft`, `submitAvailability`, `setAvailabilityDeadline`, `changeAvailabilityPeriod`, 조회는 `getAvailability`와 `listAvailabilityRequests`를 기준으로 구현한다. 명령 입력은 command ID와 event/round ID, 개인 저장·제출에는 participation ID를 포함하며 실제 actor는 서버 세션에서 얻는다. 저장·제출은 offset ISO range 전체를 받고, 기한 변경은 offset ISO deadline, 기간 변경은 T07과 같은 week/month 입력을 받는다. 각 명령은 event/round ID와 해당 명령의 결과만 반환하고 화면은 현재 조회를 다시 가져온다.

조회에는 공고 요약, 현재 회차·기한, 본인 참여 ID와 초안/제출본, 참가자별 제출 여부, 제출/필요 인원, 계산된 공통 후보, 현재 가능한 행동만 포함한다. 이전 round 링크는 현재 회차 이동 안내를 반환하며 이전 링크를 현재 회차 제출로 자동 변환하지 않는다. 비참가자는 원본 응답을 받지 않고 상세로 돌아간다.

웹의 FullCalendar select/drop/resize와 직접 입력·수정·삭제는 같은 로컬 초안을 변경한다. 저장과 제출을 별도 버튼으로 제공하며 submit은 현재 초안 전체를 보낸다. 요청 중 중복 제출을 막고 불명확한 네트워크 재시도는 같은 command ID를 사용한다. 기한·회차 변경이나 실패 시 입력값을 덮지 않는다. 기간 변경/기한 변경은 방장에게만 제공하며 서버가 권한과 전원 제출·후보 없음 조건을 다시 검사한다. 홈의 실제 요청 카드와 상세의 행동은 같은 현재 회차 조회를 사용한다.

T08a 서버·구간 계산과 T08b FullCalendar 웹 연결을 검증 가능한 두 변경 단위로 나눌 수 있다. 전체 AC를 만족하기 전 이슈를 닫지 않는다. 먼저 T07b가 병합된 코드를 기준으로 최소 helper만 추출하고 기존 T07 회귀를 유지한다.

## 8. 보안 · 성능 고려 (Security / Performance)

인증한 actor를 서버에서 얻고 외부 입력을 검증한다. 비밀값은 서버 환경 변수만 사용한다. 업무 상태 변경은 공고별 트랜잭션으로 직렬화하고 외부 HTTP는 트랜잭션 밖에서 실행한다. 프런트 표시만으로 권한을 강제하지 않는다. T01/T02는 업무 명령을 아직 만들지 않는다.

## 9. 테스트 전략 (Testing)

실제 기간/30분/한국자정/월요일/월말 경계, 불연속 합산 거부, 탈퇴한 응답 제외, 전원 제출 전 후보 미노출, stale round/기한 연장, 브라우저 편집을 시험한다.

- AC1: 저장만 한 초안은 미응답이며 기존 제출본·제출 수를 바꾸지 않는다. 빈 배열 제출은 제출 완료로 집계한다. submit의 전체 교체와 범위 밖·잘못된 달력 날짜·offset 없음·초/밀리초·30분 경계 위반 거부를 확인한다. 서버 오류 뒤 브라우저 초안과 저장/제출 구분을 보존한다.
- AC2: 일부 미응답일 때 후보를 숨기고, 전원 응답 뒤 정규화된 교집합에서 연속 길이만 검사한다. 빈 제출·탈퇴한 응답·지나간 후보 시작을 포함해 KST 자정/월요일/월말, 서로 떨어진 구간의 합산 거부를 시험한다.
- AC3: 서버 시계의 deadline 경계 직전/정각/초과를 검사하고 timeout으로 phase/참가자가 바뀌지 않음을 확인한다. 방장 연장 후 미제출 현재 참가자의 expired 미발송 작업만 되살아나고 delivered/다른 취소 이유/종료된 participation/전송 한도는 바뀌지 않아야 한다. 단축 시 새 기한 이후 응답을 거부한다.
- AC3 작업자 경계: provider 일시 중지·unsupported·lease 상태에는 새 만료 시각만 반영되고 terminal 실패는 보존되는지 확인한다. 여러 작업을 lease한 뒤 앞 작업의 처리가 지연되는 동안 뒤 작업의 기한이 바뀌어도, 뒤 작업은 전송 준비 시 최신 기한과 유효 lease를 검사해야 한다. 외부 Discord HTTP는 대역하고 업무 기한 변경은 실제 PG 명령을 사용한다.
- AC4: 전원 제출 전 또는 공통 후보가 있으면 기간 변경을 거부한다. 허용된 변경은 새 round·전원 요청·draft-only 교집합 승계를 한 번만 만들고 submitted를 초기화한다. 이전 round/participation 제출을 거부하며 중간 실패와 외부 caller rollback은 새 회차·구간·outbox·receipt를 모두 없앤다.
- AC4 무효화 경계: 회차 교체·탈퇴·전체 취소에서 provider/unsupported/leased 상태가 남지 않고 token이 해제되는지 검사한다. 준비 전 batch의 뒤 작업은 외부 HTTP를 보내지 않으며, 이미 시작한 대역 HTTP의 늦은 결과는 cancelled를 delivered로 덮지 못해야 한다.
- 공통 명령: 실제 PG의 같은 actor/command/kind/정규화 payload 재전송은 결과와 부작용 하나로 수렴한다. 다른 입력/종류로 같은 ID 재사용은 거부한다. 성공 후 deadline·round가 바뀐 exact replay와 새 변경의 자격 검사를 구별한다. 동시 제출/기간 변경/탈퇴가 event-first 잠금 아래 일관된 현재 참여 집합을 사용함을 시험한다.
- AC5: 실제 세션·Server Functions를 사용하는 브라우저에서 홈 요청 카드와 DM의 round 링크로 같은 입력 화면에 도착한다. 현재 참가자 본인 구간만 반환하고 비참가·익명·오래된 링크는 제출하지 못한다. 데스크톱 drag/resize와 모바일 직접 추가·수정·삭제, 키보드, 오류 초안 보존, SSR/client navigation을 확인한다. 외부 provider HTTP만 대역하며 실제 Discord 도착으로 기록하지 않는다.

- PRD AC1–AC5 → 아래 TASKS의 T08 수용기준 전체에 1:1 대응한다. 구현 executor와 별도 verifier가 실제 명령 출력으로 판정한다.
- 변경 관련 검사 후 typecheck/lint/test/build와 git diff --check를 수행한다. 실패·미실행을 통과로 기록하지 않는다.

## 10. 범위 밖 (Out of Scope)

- 일정 제안·동의·최종 확정, 사람별 Premium 리소스 뷰.

## 11. 기각한 접근 (Alternatives Considered)

1. **클라이언트 상태를 진실로 사용** — 새로고침·동시 요청·재시작에서 일관성을 잃으므로 서버/DB의 현재 상태로 확인한다.
2. **미래 기능 전체를 미리 구현** — 이 작업의 AC에 필요한 범위만 만들고 제품 조합은 첫 사용 작업에서 추가한다.

## 2026-11-14 기간 길이 사전 검증 보완

ADR-0003을 따른다. 서버 normalizeRanges와 웹 normalizeRanges가 병합한 ISO 범위를 받는 작은 순수 helper를 두고 Node/DB 의존 없이 연속 길이를 검사한다. 현재 시각은 공통 후보와 같은 다음 30분 경계로 올림한 뒤 시작을 잘라 미래 길이를 계산한다. 빈 배열은 호출부에서 명시적 없음 응답으로 허용한다. submitAvailability는 기존 exact replay 반환과 권한/회차/범위 검증 후, 응답/구간 쓰기 전에 길이를 검사한다. 짧으면 EventError 고정 코드 문구를 내고 server function이 안전한 한국어로 변환한다. 초안 저장은 기존대로다.

웹은 필요한 연속 분 수를 표시하고 짧은 구간만 있을 때 바로 안내·제출 버튼 비활성화 및 mutate submit 가드를 제공한다. 초안 편집/저장과 빈 제출 확인 대화상자는 유지한다. 공유 helper는 server-only 모듈을 import하지 않는다. DESIGN.md와 components 계약을 갱신한다. 회귀 시험은 짧음·정확한 길이·붙은 30분 병합·불연속 합산 금지·빈 제출·이전 제출 보존·초안 저장·미래 길이 clipping·현재 receipt replay를 포함한다. 실제 브라우저에서 30분 선택 시 60분 제출 차단, 60분으로 확장 후 제출, 빈 제출 확인, client navigation을 검증한다. 테스트는 승인된 IPv6 55433 격리 DB만 사용한다.

### R1 보완: 순수 모듈·시계·replay 경계

구현한 공유 순수 모듈은 `src/modules/events/availability-duration.ts`다. 외부/Node/DB/runtime import 없이 구조적 타입 `{startAt:string,endAt:string}[]`, `durationMinutes:number`, 명시 주입 가능한 `now:Date`를 받는 `hasSufficientAvailabilityDuration` 함수를 export한다. 정규화·병합은 기존 호출부가 책임지며 helper는 `ceil(now/1_800_000)*1_800_000`으로 자른 이후 단일 구간이 플레이 분 수 이상인지 boolean만 반환한다. 빈 배열은 false이고 제출 호출부가 별도 없음 응답으로 허용한다. 서버 availability.ts와 웹 route가 이 순수 모듈만 직접 import하며 웹은 availability.ts를 import하지 않는다.

서버 검증 위치는 submitAvailability의 existingCommand exact replay 반환 이후, active/회차/참여/기간 확인 이후, response/replaceRanges 이전이다. 이미 성공한 명령은 시각이 지나도 저장된 receipt를 반환하고 새 명령만 새 길이 검증을 받는다.

웹은 hydration 완료 전 기존 locked 상태를 유지한다. 편집 렌더 시에는 현재 시각으로 판정하고, 제출 클릭 직전에도 새 Date를 주입해 다시 검사한다. 화면을 켜 둔 사이 30분 경계를 넘었으면 클릭 가드가 요청을 보내지 않고 오류와 최신 판정 상태를 표시한다. 서버 시계를 최종 기준으로 하므로 서버 거부도 안내하고 초안을 보존한다. 경계 시계는 helper 단위 시험과 브라우저 시계 제어/제출 시험으로 확인한다.

## PC 주간 시간 칠하기 설계

주간 편집기는 서버의 기존 절대시각 구간 배열과 기존 저장·제출 명령을 사용한다. 월요일 기준 일곱 열을 만들고 각 칸은 열 기준 한국 자정에 30분 단위 오프셋을 더해 계산한다. 24시 이후에도 같은 열에서 날짜가 넘어간다. 기준 열과 실제 슬롯 모두의 플레이 기간 경계를 확인한다. 새벽 보기로 기간 첫날 00시도 접근할 수 있다. 드래그 방향을 정렬한 사각형에서 시작 칸의 상태로 추가·삭제를 결정하고 기존 구간 전체와 합집합·차집합을 계산한다. 월·주·시간대 바깥에 있는 기존 값과 공통 시간의 읽기 전용 의미를 보존한다.

포인터 이동은 미리보기이고 같은 포인터를 놓을 때만 초안에 반영한다. 취소·화면 전환·읽기 전용 전환 시 미완성 선택을 버린다. 실행 취소는 같은 편집 세션의 이전 초안에만 적용한다. 키보드·작은 화면의 달력과 직접 입력을 유지하고 공통 시간 카드 선택은 해당 실제 시각으로 이동한다. 변경은 웹 편집기에 한정된다.

상단 ‘직접 입력’ 버튼으로 기존 목록과 입력 폼을 열고 닫는다. 달력의 내 구간을 클릭해 수정할 때도 이 패널을 연다. 입력 중인 값과 시간표를 유지하며 읽기 전용일 때는 조회만 허용한다. 시간대 선택기는 화살표 공간과 글꼴 크기를 고려해 폭을 확보하고 도구 모음은 필요할 때 줄을 바꾼다.

드래그 안내와 포인터를 놓을 때의 적용 로직은 같은 날짜별 구간 계산을 사용한다. 종료 시각은 마지막 30분 칸의 오른쪽 경계이며 기간 끝에서 잘린 구간의 요일과 길이도 실제 값을 표시한다. 지우기는 대상 범위임을 표시한다. 누른 동안에만 포인터를 따라가는 안내는 가장자리에서 위치를 조정하고 시간표의 포인터 입력과 키보드 포커스를 가로채지 않는다. 같은 칸 안에서 포인터만 이동하면 표 전체를 다시 렌더링하지 않는다.

기본 보기는 12:00부터 23:30까지 24칸이며 마지막 칸은 다음 날 00:00에 끝난다. 보기를 여는 동작 자체는 초안을 바꾸지 않는다. 추가·지우기 미리보기의 합집합·차집합과 초안 반영에는 같은 계산을 사용하며, 현재 칸과 직전 칸의 표시 상태로 시작 체크를 판별한다.

## A7 개인 시간 입력 화면

Stitch 프로젝트 9723984342428622658의 1280px·360px 검토에서 제목 카드 통합, 입력판과 제출 현황의 2열 배치, 모바일 단일 열, 방장 기능 접기, 고정 하단 액션을 채택한다. 진행률은 서버에서 제공한 응답 수만 사용한다. 마감 기한은 한국 시간으로 한 곳에 둔다. 빈 제출은 짧은 명시적 라벨과 기존 확인 대화상자를 사용한다. 기한 경과, 부족한 연속 구간, 저장 후 갱신 실패는 조치 가능한 상태로 구분한다. 계정·서버 전환은 입력 페이지의 접이식 메뉴를 통해 접근한다. 개인 편집기를 같은 DOM 위치에 유지하여 공통 보기 왕복 시 초안·실행 취소를 보존한다. 공통 결과, API, 데이터 모델은 기존 경로를 사용한다.

1280/1024/360px에서 초점·읽기 순서, 버튼 길이·높이, 제목 줄바꿈, 우측 현황의 모바일 이동, 하단 여백을 실제 렌더로 검사한다. 유효/빈 제출, 기한 연장, 취소, 초안 재제출, 공통 보기 전환은 기존 E2E로 검증한다.
