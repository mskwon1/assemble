# ADR-0002: 시간 초안·제출본 저장과 회차 명령의 경계

- **상태**: Accepted
- **날짜**: 2026-11-05
- **작업**: issue-8-availability · 브랜치 `feature/issue-8-availability`
- **관련**: [GitHub #8](https://github.com/mskwon1/game-schedule-arrange/issues/8)

## 맥락 (Context)

T07은 공고·참여·현재 회차와 명령 receipt를 구현했다. T08은 개인 초안과 최종 제출본을 구분하면서 현재 참가자 전원의 연속 공통 시간을 계산해야 한다. 기존 잠금·중복 처리 규칙을 복제하면 후속 웹·Discord 명령에서 차이가 생길 수 있다.

## 결정 (Decision)

- `availability_responses`는 round/participation마다 한 행을 두고 draft 저장 시각과 submitted 시각을 별도로 보존한다. `availability_ranges`는 response와 draft/submitted 종류, UTC 시작·종료를 저장한다. 미응답은 submitted 시각 없음, 가능한 시간 없음의 응답은 submitted 시각 있음과 빈 submitted 구간으로 구별한다.
- `saveAvailabilityDraft`는 초안만 교체한다. `submitAvailability`는 받은 전체 구간을 검증·정규화한 뒤 초안과 제출본을 같은 트랜잭션에서 교체하고 제출 시각을 기록한다. 저장은 제출 완료 수를 늘리지 않는다.
- 기존 event-first 잠금과 actor 확인 뒤 exact receipt를 재조회한다. 새 변경에만 현재 phase/round/participation/기한 검사를 적용한다. 외부 caller transaction과 rollback을 지원하며 웹이 DB 변경 순서를 조립하지 않는다.
- 실제 재사용이 생기는 transaction·actor·command ID·receipt 처리는 `internal/command.server.ts`, 주/월 기간 계산은 `period.ts`로 좁게 이동한다. receipt 저장 helper만 결과 타입을 generic으로 받고 공개 명령 결과는 각 명령별 타입을 유지한다. generic repository나 새로운 상태 머신을 만들지 않는다.
- `setAvailabilityDeadline`은 현재 방장이 동일 회차의 미래 기한을 지정한다. 미제출 현재 참가자의 미발송 요청 만료 시각을 갱신하고, expiry 때문에 취소된 요청만 재활성화한다. 발송 완료·다른 취소 이유·전송 횟수 한도를 초기화하지 않는다. 기본 24시간은 유지하며 기간 끝으로 자동 단축하는 새 정책은 추가하지 않는다.
- `changeAvailabilityPeriod`는 현재 참가자 전원이 제출했으며 미래의 연속 공통 후보가 없을 때 현재 방장만 수행한다. 기존 회차를 닫고 새 기간·24시간 회차·전원 요청을 함께 만든다. 현재 참가자의 기존 draft를 새 기간에 맞게 잘라 초안으로만 승계하고 새 회차의 제출 상태는 초기화한다.
- 공통 후보는 현재 참여자의 제출본에서 계산한다. 종료된 참여·회차를 제외하고 현재 시각 이전을 다음 30분 경계로 자른 뒤 필요한 연속 길이를 검사한다. 다른 사람의 원본 구간이나 공통 후보 사본을 저장·노출하지 않는다. T09 제안/동의는 이 작업에서 추가하지 않는다.

## 고려한 대안 (Alternatives)

1. **초안과 제출을 같은 행위로 취급** — 편집 중인 시간이 전원 제출과 공통 후보에 잘못 반영된다.
2. **회차 전체를 한 JSON에 저장** — 개인별 수정·제출 상태와 참여 이력 제약을 DB 관계로 확인하기 어렵다.
3. **별도 명령 프레임워크 도입** — T07의 좁은 helper 재사용으로 충분하며 이벤트별 권한·상태 검사를 숨길 필요가 없다.

## 근거 · 증거 (Rationale & Evidence)

- [TDD](TDD.md)의 초안/제출·회차·기한 계약, [요구사항](../../requirements.md)의 전원 응답과 기본 24시간 정책.
- [T07 ADR-0002](../issue-7-recruitment/ADR-0002-phase-and-command-receipts.md)의 exact receipt와 원자성.
- 독립 architect `t08_contract_advice`의 저장 모델·최소 helper 재사용 권고. 기간 끝으로 응답 기한을 단축하는 추가 제안은 기존 기본 정책과 달라 채택하지 않았다.

## 결과 (Consequences)

- **좋은 점**: 빈 제출과 미응답을 구별하고, 웹·Discord가 동일한 원자적 명령을 공유한다. 참가 취소와 기간 변경 후에도 이전 제출을 잘못 집계하지 않는다.
- **트레이드오프 / 위험**: 초안/제출본의 두 집합과 회차 변경을 실제 PG로 검증해야 한다. 시간대·자정·기한 경계는 순수 함수와 DB/브라우저 시험으로 함께 확인한다.
- **되돌리는 법 (rollback)**: 사용 전에는 T08 변경을 분리해 되돌릴 수 있다. 사용자 제출이 생긴 뒤에는 기존 응답을 보존하는 후속 migration과 새 ADR로 변경하며 응답 행을 삭제하는 역 migration을 자동 실행하지 않는다.
