# T08 구현 계약 독립 검토 R2

- **검토일**: 2026-11-05
- **범위**: ADR-0002와 이로 인한 README/PRD/TDD/TASKS/VERIFICATION/INDEX/API 연구 변경. 앱 구현·패키지 설치·실행 검증은 범위 밖이다.
- **판정**: **PASS** — R1의 추적 링크와 검증 기준 누락이 보완됐고, 새 저장·명령 계약은 현재 T07/T06 경계와 수용 기준을 줄이지 않고 연결된다.

## 확인한 계약

1. README 문서 표·핵심 결정·진행 상태, PRD 결정 로그, TDD/TASKS 입력 문서가 모두 ADR-0002를 가리킨다. README와 INDEX의 상태·한 줄 요약·갱신일은 `계획`/2026-11-05로 일치한다. ADR-0001 본문은 바꾸지 않았고 ADR-0002는 검토 중 `Proposed`다.
2. ADR-0002와 TDD §6은 response의 round/participation 고유성, draft/submitted 범위, `submitted_at`과 빈 submitted 범위로 미응답을 구분하는 저장 모델을 같은 의미로 정한다. 본인 원본만 DTO에 포함하고 공통 후보를 영속화하지 않는 경계도 T09 범위와 충돌하지 않는다.
3. TDD §7과 ADR-0002는 T07의 event-first lock·세션 actor·exact receipt·caller transaction rollback을 재사용하고, 신규 변경에만 current round/participant/deadline 검사를 적용한다. typed receipt 결과와 좁은 helper 추출은 기존 T07 공개 결과 타입을 미래 union으로 넓히지 않는다.
4. deadline 변경은 expiry로 취소된 미발송 요청만 재활성화하며 delivered·다른 취소 사유·cycle을 보존한다. 기간 변경은 전원 제출과 공통 후보 없음 조건 아래 새 round/요청을 원자적으로 만들고 draft만 자른 뒤 submitted를 초기화한다. 이는 요구사항의 기본 24시간, 미응답 유지, 기간 변경 시 전원 재요청과 맞는다.
5. TDD §9과 TASKS는 R1이 지적한 빈 제출/미응답, receipt input·kind 충돌과 rollback, expired-only 재활성화, draft-only 승계·이전 round 차단을 실제 PG로 검증하도록 명시했다. AC5는 실제 세션과 Server Function, DM round 링크, SSR/client navigation·모바일 직접 입력까지 포함한다.
6. API 연구는 FullCalendar/Temporal의 manifest·라이선스·peer와 공식 문서 근거를 설치 증거와 분리한다. lockfile, production build, SSR/client navigation은 구현 후 검증 항목으로 남아 있다.

## 실행 전 조건과 한계

- T07b 웹 변경이 main에 병합된 뒤 T08 구현을 시작한다. 이 판정은 문서 계약만 대상으로 하며, FullCalendar 설치·browser 조작·실제 Discord/Steam 제공자 동작을 증명하지 않는다.
- T08 구현 뒤에는 TDD §9과 전체 type/lint/test/build/production/browser 게이트를 별도 implementation verifier가 다시 실행해야 한다.
