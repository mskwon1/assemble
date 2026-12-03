# Task List — 시간 제안·전원 동의·거절 후 재조율

- **작업**: issue-9-proposal-consent
- **작성일**: 2026-11-04
- **입력 문서**: TDD.md · PRD.md · ADR-0001-implementation-boundary.md · ADR-0002-proposal-transitions.md · WEB-CONTRACT.md
- **진행**: 1/1 완료

## 개요

2026-11-05 사용자 재개 요청을 받아 검토된 계약 그대로 구현한다. 원 작업 공간과 다른 작업의 미완성 변경은 보존한다.

[GitHub #9](https://github.com/mskwon1/assemble/issues/9) 단위로 구현·검증·PR을 추적한다. 선행 이슈: #8. 계획의 수용기준을 줄이지 않는다.

## 태스크

### T09 — 시간 제안·전원 동의·거절 후 재조율
- **상태**: [x] 완료 — PR #38 병합
- **이전 중단 근거**: 2026-11-05 사용자 요청. schema·웹 컴포넌트 초안만 보존했으며 실제 제안/동의 실행 증거는 없다. [HANDOFF](HANDOFF.md)에서 이어간다.
- **설명(Overview)**: 방장이 제안한 정확한 시간에 현재 참가자 전원이 동의해야 약속을 확정한다.
- **산출물(Deliverable)**: 제안/응답 화면·ScheduleSummary/ResponseProgress, 제안·동의·거절·동의 기한 연장, 확정 안내.
- **의존(Dependencies)**: T08.
- **구현 계약**: ADR-0002/TDD §6–§7의 schema·현재 참여자 동의·receipt·원자적 outbox·기한/시작 경계와 WEB-CONTRACT의 제안·응답·복구 화면을 함께 구현한다. 새 구체화 검토와 T08 병합 조건을 충족했고 최종 구현 검증은 2라운드 PASS다.
- **검증 계약**: TDD §9의 AC별 실제 PG·브라우저 사례, 24시간/시작 cap·동일 시각 경계·늦은 명시적 reject, 탈퇴/연장 확정, paused/leased 만료 보존과 과거 링크, 네트워크 재시도, 360px·키보드·UTC/미국 시간대·SSR/client navigation을 포함한다.
- **직접 회귀**: TDD §9의 completed-expired 제안, 탈퇴 뒤 후보 재계산, reject 이후 실제 current availability 조회, leave의 final 반환/receipt, 전이 뒤 exact receipt 재생, 복구 가능한 outbox 여섯 상태 전체·expired-only 복원·중복 enqueue·transaction 중 HTTP 0회를 실제 PG로 검증한다. phase/포인터/명령 결과는 TDD §6 표와 일치해야 한다.
- **수용기준(Acceptance)**:
  - [x] 현재 회차의 제출과 후보를 검증해 방장이 제안하고 자신의 동의를 함께 기록한다. 일반 참가자는 제안할 수 없다.
  - [x] 방장 포함 현재 참가자 전원 동의 전에는 확정하지 않는다. 최소 인원 미달도 전원 조건을 만족하면 확정한다.
  - [x] 거절은 시간 입력 단계로 돌아가 방장의 새 제안을 받으며 이전 제안의 동의를 재사용하지 않는다. 이전 링크와 기한 초과 동의를 차단하고 연장/취소를 제공한다.
  - [x] 동의·거절·참가 취소가 경합해도 실제 현재 참가자 기준으로 일관되게 판정한다. 탈퇴 후 나머지가 모두 동의한 조건도 재계산한다.
  - [x] 동의 요청·재조율 요청·확정 안내를 상태 변경과 함께 예약하고 무효 요청은 발송하지 않는다. 홈에서 내 응답 과제를 확인한다.
- **참조(References)**: 이 폴더 TDD §1–11 · PRD AC1–AC5 · ADR-0001·0002 · WEB-CONTRACT. 원래 소유 범위는 전체 계획의 T09.
- **범위 밖(Out of scope)**: 캘린더·하루 전/1시간 전 리마인더, 확정 후 시간 변경.
- **팁(Tips)**: 어려운 시간 응답은 약속 전체 취소와 구분한다. 서버의 현재 proposal/participation ID 검증을 UI 비활성화로 대신하지 않는다.

## 검증 (Task List가 TDD를 완전히 덮는가)

- [x] TDD §1–11과 PRD AC 전체가 이 작업의 구현·독립 검증에 포함된다.

## 공통 시간표와 제안

- [x] P1–P3 계획 독립 검토 및 방장·참가자·제출 대기·공통 없음 화면 연결.
- [x] 실제 Chromium과 PostgreSQL로 기본 보기, 다른 시작 선택, 기한 만료 후 제안 권한, 자정·주 경계, 입력 보기 복귀, 취소·확인·응답 유실 재시도, 좁은 화면·키보드 확인.
