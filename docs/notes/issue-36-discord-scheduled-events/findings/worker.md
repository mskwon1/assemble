# D04 worker 구현 인계

- **작성일**: 2026-11-06
- **범위**: `src/modules/discord-events/client.server.ts`, `worker.server.ts`, `src/worker/index.ts` 및 worker 전용 시험.

## 반영한 복구 경계

- `engine-review.md`의 늦은 reconcile 결과는 현재 primary ID를 덮어쓰지 않는다. 이미 선택된 ID와 다른 원격 ID는 target별 cleanup job으로 남긴다.
- create/inspect/restore/adopt의 원격 결과는 현재 lease 확인보다 먼저 immutable attempt receipt에 기록한다. 이후 event → settings `FOR SHARE` → binding → job 순서의 현재성 확인을 통과한 경우만 binding을 갱신한다.
- restore는 GET 전과 PATCH 직전에 현재 final proposal·미래 시각·enabled 설정 revision/configuration·scheduled desired state·primary ID·live lease를 확인한다.
- absent binding으로의 adopt와 늦은/추가 원격 ID는 게시 상태를 되살리지 않고 cleanup을 예약한다. cleanup은 target ID가 현재 primary일 때만 observable binding 상태를 terminal로 바꾼다.
- global 429는 공유 Discord provider control에 기록하고 retry 상태로 남긴다. 이벤트 전용 429만 settings의 local cooldown을 사용한다. provider-blocked/configuration처럼 HTTP를 하지 않은 poll은 retry 예산을 쓰지 않는다.
- bot identity GET이 실제 5xx/네트워크 실패를 반환하면 leased job의 retry 예산을 소비하며 6회에서 blocked 처리한다.
- Discord 길이 제한은 canonical payload로 한 번만 계산한다. marker와 전체 웹 링크는 description에 보존하고, 100자를 넘는 location은 안내 문구로 대체한다. 제목과 설명의 mention-like text는 zero-width separator로 정규화한다.
- 명시적 recreate가 `operator_released_at`을 기록한 이전 uncertain create attempt는 새 create gate를 막지 않는다. 늦게 도착한 이전 결과는 receipt/cleanup 대상으로 남는다.

## 검증 근거

- 이 레인에서 실행한 초기 PostgreSQL worker 통합 시험은 5개 통과, HTTP/client 및 orchestration 시험은 18개 통과했다. 모두 작업 전용 IPv6 PostgreSQL 컨테이너를 사용했다.
- 이후 `/root/d04_recovery_regressions` 담당이 최신 worker 소스로 **22개 recovery regression 시험을 실행해 22/22 PASS**를 보고했다. 여기에는 stale inspect receipt와 identity 5xx six-attempt 경계가 포함된다. 이 실행은 본 작성자가 직접 실행한 결과가 아니다.
- 최종 전체 회귀·browser·실제 Discord 제공자 검증은 root의 별도 검사 단계이며 이 문서의 worker 단위 근거와 구분한다.

## 실제 제공자 경계

- 실제 guild의 Create Events 권한, bot identity, External 생성/종료/복원, Discord의 실제 rate-limit payload, 공개 이벤트 가시성·Interested는 아직 D04b에서 확인해야 한다.
- 실제 token, guild, Discord API 호출은 이 구현/회귀 검증에서 사용하지 않았다.
