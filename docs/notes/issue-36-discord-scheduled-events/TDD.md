# TDD — Discord 예약 이벤트 연동

- **작업**: issue-36-discord-scheduled-events
- **작성일**: 2026-11-05
- **관련**: 브랜치 `feature/issue-36-discord-events` · 커밋 — · PR —
- **입력 문서**: [PRD.md](PRD.md) · [ADR-0001](ADR-0001-one-way-events.md)

## 1. 개요 / 범위 (Overview)

D04a는 T10–T13의 검증된 실제 상태 전이에 예약 이벤트 동기화와 웹 표시를 연결한다. D04b는 시험 서버의 실제 제공자 검증이다. 아래 모듈·테이블·DTO는 **구현 예정**이며 현재 기능으로 보고하지 않는다. 구현은 사용자 재개 요청 후 시작한다.

## 2. 기술 목표 (Goals)

- 현재 제안의 확정만 외부에 반영하고 이전 회차/제안의 작업은 종료한다.
- 업무 transaction과 동기화 의도를 원자적으로 기록하며 원격 호출은 DB transaction 밖에서 수행한다.
- 원격 결과가 불확실하면 이를 보존한다. 무조건 POST 재시도로 중복을 만들지 않는다.
- 이벤트 작업과 개인 DM의 저장/동의 계약을 분리하고 기존 worker의 실행·오류 관찰 방식을 활용한다.

## 3. 배경 / 제약 (Context)

현재 `src/modules/notifications/service.ts`의 enqueue/handler는 회원·동의 세대·DM content를 요구한다. `discord-client.ts`는 DM 생성/메시지 전송만 지원하며 nonce는 메시지용이다. `src/worker/index.ts`의 루프가 새 batch 실행 진입점이다. 자세한 위치는 [API-RESEARCH](API-RESEARCH.md)에 있다.

T09–T13의 로컬 구현은 main `5380985`까지 병합·검증됐다. [실행 계약](IMPLEMENTATION-CONTRACT.md)이 실제 hook/API·잠금 순서와 아래 초기 설계를 구체화한다. 공통 finalizer의 전원 동의·receipt 계약은 바꾸지 않는다.

## 4. 상위 설계 / 데이터 흐름 (High-Level Design)

```mermaid
flowchart LR
  A[전원 동의·재조율·취소] --> B[업무 상태와 동기화 의도 저장]
  B --> C[기존 worker의 별도 이벤트 batch]
  C --> D[현재 버전·설정 재검사]
  D --> E[Discord REST]
  E --> F[원격 ID·상태 기록 또는 결과 조정]
  F --> G[웹 상세·관리 화면]
```

| 업무 사건 | 원하는 원격 상태 |
| --- | --- |
| 활성화 이후 미래 최종 확정 | 현재 proposal의 External 이벤트 생성 |
| 잠정/미응답/기한 연장 | 생성하지 않음 |
| 확정 후 재조율·시간 변경 시작/전체 취소 | 이전 binding 취소/종료; 새 확정 전에는 없음 |
| 새 제안 최종 확정 | 이전 binding 정리가 확인된 뒤 새 binding 생성 |
| 확정 상태의 충원·개인 참가 취소·방장 양도 | 기존 이벤트와 확정 시점 명단 유지. 재조율 후 다시 확정하면 새 명단으로 게시 |
| 게시 중지 | 신규 생성 중단과 기존 binding 정리; 미확인 create도 조정 후 정리 |

전체 취소·재조율은 T07/T12 등 명령의 같은 event lock/transaction에서 desired revision을 갱신한다. finalizer가 호출되는 모든 경로(T09 제안·동의·참가 취소·기한 연장)는 최종 확정 전이를 통해 한 번만 생성 의도를 남긴다. 처음 활성화할 때 기존 확정 약속을 소급 게시하지 않는다. 재활성화도 새 확정부터 적용하며 관리 복구로 기존 오류 작업을 재검사할 수 있다.

## 5. 핵심 모듈 / 컴포넌트 (Key Modules)

| 모듈 / 파일 | 책임 | 비고 |
| --- | --- | --- |
| `src/modules/discord-events/` | binding·작업·현재성 검사·REST·조정 | 신설 예정, Node/DB 서버 경계 |
| `src/modules/events/` | 최종 확정/변경/취소와 enqueue 연결 | 기존 모듈, T09–T13 후 확장 |
| `src/db/schema.ts`, 다음 미사용 migration | 게시 설정·binding·sync job | migration 번호는 구현 시 할당 |
| `src/worker/index.ts` | DM·Steam·event batch 공정 실행 | 기존 실행 명령 유지 |
| 보호 server functions / 공고 상세 | 상태 조회와 현재 Discord 링크 | route/DTO는 실제 T10–T13에 맞춤 |
| 관리자 설정 화면 | 게시 범위 확인·활성화/중지·조회/재시도 | 기존 관리자 권한과 공통 UI 재사용 |

설정/상태 UI는 Button·Field·Card·Badge·Dialog와 ScheduleSummary를 재사용한다. DESIGN 토큰을 새로 만들지 않는다. web wrapper가 DB/Node/provider token을 client bundle로 가져오지 않게 한다.

## 6. 상태 · 캐시 · 데이터 설계 (Data / State Design)

예정 데이터:

- 게시 설정: singleton guild ID·config revision·enabled·노출 안내 확인 actor/time. bot ID는 서버의 실제 토큰 신원과 검증한다. server allowlist는 운영 설정으로 한 곳만 허용한다. 기존 binding 정리가 끝나기 전 guild 교체는 차단한다.
- binding: app event ID·proposal ID·guild ID·고유 correlation marker·provider event ID(nullable)·원격 관찰 상태·desired revision·cleanup 상태·오류 코드. `(event, proposal, guild)`와 원격 ID를 각각 유일하게 관리한다. 이전 binding 이력을 유지한다.
- sync job: binding·desired revision·operation·semantic key·next attempt·lease token/expiry·attempts·결과(`pending/leased/retry/reconcile/blocked/succeeded/obsolete`). 개인 recipient/generation을 넣지 않는다. 업무 event lock → binding → job 순서로 쓰며 `(binding, revision, operation)`은 유일하다.

claim은 작은 batch와 `SKIP LOCKED`, 제한된 HTTP timeout과 lease token을 사용한다. 같은 app event에 한 요청만 진행시키고 lease 회수 시 전송 시도가 있었는지 확인한다. POST 직전에 durable `create_started`를 남긴다. 이 상태의 임대 만료/프로세스 종료는 무조건 reconcile로 보내며 새 작업자가 POST하지 않는다.

HTTP 직전·응답 후에는 현재 proposal/확정 상태·게시 설정 revision을 다시 검사한다. 늦게 끝난 create의 ID도 먼저 이력에 보존하고 obsolete이면 cleanup을 예약한다. stale 결과가 새 binding/설정을 덮어쓰지 않는다. 만료 lease의 결과라도 일치하는 attempt의 원격 ID 관찰은 별도 receipt로 보존하고 현재 소유자가 조정한다. 취소 중 create가 아직 결과 불명확하면 후속 새 create는 막고 웹에 정리 대기를 표시한다.

**불명확한 생성 결과:** API에는 문서화된 생성 idempotency key가 없다. description 끝에 비밀이 아닌 무작위 binding marker를 넣고, 같은 guild·bot creator·정확한 marker로 목록/개별 조회를 조정한다. 정확한 하나가 있으면 해당 ID를 채택하고 현재 원하는 상태로 맞춘다. 0개·여러 개·marker 손상·조회 불가라면 bounded 조회 재시도 후 `관리 확인 필요`로 남긴다. 목록에 0개라는 이유만으로 POST하지 않는다. HTTP의 부작용 없는 명확한 거절만 일반 재시도가 가능하다. 5xx/timeout/응답 파싱 실패는 생성 여부가 불명확할 수 있다.

관리 복구는 같은 guild의 봇 소유 ID를 서버에서 다시 검증해 채택·정리하거나, 운영자가 원격 결과를 확인하고 생성 재시도를 명시적으로 승인하는 별도 action이다. 이 예외에는 중복 가능성을 안내하고 동일 binding의 동시 복구를 잠근다. 앱 참가/시간을 바꾸는 action으로 구현하지 않는다.

## 7. API / 상호작용 (API & Interaction)

공식 endpoint/field 근거는 [API-RESEARCH](API-RESEARCH.md)를 따른다. 인증은 기존 서버 전용 bot token이며 사용자 OAuth scope를 늘리지 않는다.

- POST guild scheduled event: `entity_type=EXTERNAL`, `privacy_level=GUILD_ONLY`, `channel_id=null`, UTC 시작/종료, 게임명, 웹 상세 링크, marker. location이 100자를 넘으면 안내 문구로 두고 description에 전체 링크를 넣는다. 앱이 확인한 참가자 ID로만 멘션을 생성한다.
- GET 단건/목록: 응답 유실 조정, 쓰기 전 현재 원격 상태, 관리자의 최신 상태 조회에 사용한다. 대상 guild·creator·marker·mapping을 확인하며 다른 봇/사용자의 이벤트는 관리하지 않는다.
- PATCH: 정리할 SCHEDULED는 CANCELED, ACTIVE는 COMPLETED, terminal/확인된 삭제는 완료로 취급한다. API 호출 중 상태가 바뀌어 거절되면 GET 후 허용된 전이를 재평가한다. 종료된 이벤트를 SCHEDULED로 되돌리지 않는다.
- 수동 수정/삭제: 관리 조회 또는 작업 실행 때 감지한다(실시간 탐지 없음). 앱의 시간·참여를 변경하지 않고 `불일치/삭제됨`을 표시한다. 관리 재시도는 SCHEDULED일 때 앱 시간/제목 복원을 허용하고, 삭제/terminal의 재생성은 명시적 복구로만 수행한다. 시작 시각 이후에는 새 이벤트를 생성하지 않는다.

일시 오류의 일반 재시도 예산은 기존 T06의 최대 6회 정책을 따른다. 429는 응답 retry-after와 global/bucket 범위를 존중한다. 403은 해당 guild 작업을 차단하고 권한 복구 후 재시도한다. 401·global 429는 같은 bot의 provider control과 연동한다. 이벤트별 403/404는 회원의 DM ready/동의 상태를 바꾸지 않는다. 설정 중지 후에도 cleanup/조정은 허용한다.

웹 상태는 `미설정/게시 안 함`, `동기화 대기`, `게시됨`, `이전 이벤트 정리 중`, `실패`, `관리 확인 필요`, `삭제/불일치`를 구분한다. 약속의 최종 확정 Badge와 별도로 표시한다. 현재 binding만 활성 링크를 제공하고 이전 링크는 일반 참가자 행동으로 노출하지 않는다. 읽기 실패는 게시 실패로 추론하지 않고 조회 재시도를 제공한다. 관리자만 게시 설정·공개 범위 확인 Dialog·재시도/복구 action을 쓰며 최신 server result 뒤에 성공으로 표시한다. 일반 참가자는 웹 상세를 계속 사용한다.

일반 조회는 DB 상태를 반환하고 관리자 새로고침만 bounded provider 조회를 예약한다. 수정 명령은 세션·active admin·CSRF와 config/binding revision을 검사한다. 재시도는 현재성·권한·미래 시작을 다시 검증해 과거 작업을 되살리지 않는다.

## 8. 보안 · 성능 고려 (Security / Performance)

External 게시가 서버 전체에 보임을 활성화 화면에서 안내한다. 앱의 초대 제한·비로그인 일반 OG는 유지한다. Discord 이벤트 링크로 회원이 자동 가입되지 않는다. 이벤트 description에 초대 token·DM 확인 token·프로필·전체 응답을 넣지 않는다.

기존 worker 안의 별도 제한 concurrency로 이벤트 처리 때문에 DM/Steam 진행이 멈추지 않도록 한다. 긴 외부 호출 중 공고 row lock을 잡지 않는다. 공유 bot의 global rate limit/인증 장애는 DM에도 적용되는 실제 제공자 제약이므로 숨기지 않는다. 재시도는 이벤트·binding 단위로 제한하고 토큰·원격 전체 응답 대신 안전한 오류 코드/작업 ID를 기록한다.

## 9. 테스트 전략 (Testing)

| PRD | D04a 자동 시험 / D04b 실제 시험 | 소유 |
| --- | --- | --- |
| AC01 | 미설정/잠정/최종·중복 finalizer·지난 시작·UTC/KST 경계, transaction rollback | a |
| AC02 | create 중 재조율/취소·늦은 응답·복구 worker 경합·재확정, ACTIVE/terminal 상태 정리 | a, b |
| AC03 | 충원/탈퇴/양도 후 provider ID 유지; Interested 조작 후 앱 참가/동의 불변 | a, b |
| AC04 | POST 수락 후 응답 유실·응답 전후 crash·lease 회수·목록 0/1/복수·marker 손상·관리 복구 | a |
| AC05 | 401/403/404/429/5xx·네트워크 timeout·수동 삭제/수정·시작 뒤 재시도·동기화와 만기 DM 병행 | a, b |
| AC06 | 일반 회원/비회원의 직접 설정 호출·게시 확인·guild 교체 차단·중지/cleanup·민감정보/번들 검사 | a, b |
| AC07 | 시험 guild에서 미래 약속 생성→재조율 취소→새 최종 확정→전체 취소; 링크/실제 가시성 | b |

실제 PG로 unique/잠금/rollback/restart를, 제어 가능한 HTTP 대역으로 response-loss와 경합을 검증한다. 브라우저에서 상태/조회 실패/관리 설정·복구를 360/390/430px·PC·키보드와 실제 client navigation/SSR로 확인한다. D04a는 lint/typecheck·관련 및 전체 회귀·build·서버 경계·design 생성 검사를 실행하고 W01에 웹 증거를 전달한다. D04b 기록은 시각·대상 시험 서버·API 결과·사용자 관찰과 정리 결과를 포함하되 비밀값은 제외한다. 실제 시행 전 수용 기준을 체크하지 않는다.

## 10. 범위 밖 (Out of Scope)

Voice/Stage·복수 guild·역동기화·Interested 자동 등록/이전·Gateway·네이티브 알림으로 DM 대체·실시간 원격 drift 감시. 실제 이벤트 작성/시험은 D04b에서 별도 조건으로 수행한다. 현재 보강 문서 검토가 PASS인 뒤 D04a 앱 구현을 시작한다.

## 11. 기각한 접근 (Alternatives Considered)

1. **모든 오류 뒤 POST 재전송** — 이미 생성된 경우 중복되므로 create 결과 유실은 조정한다.
2. **재조율 중 기존 이벤트 시간만 변경** — 새 시간에 아직 동의하지 않았으므로 이전 이벤트를 정리하고 재확정 후 새 ID를 만든다.
3. **DM 수신 준비를 서버 게시의 동의로 사용** — 대상과 공개 범위가 달라 관리자 게시 설정으로 분리한다.
4. **모든 서버 이벤트를 자동 수정** — bot 소유·정확한 mapping만 다뤄 수동 이벤트를 건드리지 않는다.

## 현재 실행 계약

[IMPLEMENTATION-CONTRACT.md](IMPLEMENTATION-CONTRACT.md) §1–8과 [ADR-0002](ADR-0002-durable-attempts-and-server-settings.md)을 독립 소스/계약 검토를 통과한 현재 구현 경계로 따른다. 기존 목표·전원 동의·단방향·공개 범위·DM 분리 의미는 바뀌지 않는다. 구체화 사항은 attempt receipt 표, 원격 대상별 operation key, settings FOR SHARE 잠금, 서버 공개 origin snapshot, 기존 provider control API 재사용이다. 실제 구현/제공자 완료로 표시하지 않는다.

## 신규 이벤트의 참가자 멘션

확정 트랜잭션에서 같은 워크스페이스의 현재 참가자 Discord ID를 방장 먼저, 이후 참가 순서로 저장한다. 생성·검사·복원이 저장된 명단을 함께 사용한다. 기존 게시 작업은 원래 본문으로 비교한다. 작성자가 입력한 멘션은 일반 텍스트로 처리한다. 본문 1,000자 안에서 모집 링크·식별자와 명단 공간을 먼저 확보한다. 전원을 담을 수 없는 대규모 모집은 온전한 멘션까지 싣고 나머지 인원 수와 전체 명단 링크를 제공한다. 유효한 Discord ID가 없는 테스트·이전 회원도 나머지 인원 수에 포함한다.

## 신규 이벤트의 모집 설명

확정 시 해당 모집의 설명을 게시 작업의 선택 필드로 저장한다. 이벤트 제목은 게임명이고 본문에는 설명을 우선 표시한다. 빈 설명과 이전 작업은 기존 본문을 유지한다. 줄바꿈을 보존하고 멘션을 일반 텍스트로 표시하며 길이를 조절할 때 상세 URL과 식별 줄을 온전히 남긴다. 생성·상태 확인·복원은 같은 본문을 사용한다. 게시 설정의 주소 변경 검사는 저장한 location만 대조한다.
