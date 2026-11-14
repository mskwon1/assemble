# Task List — 가능한 시간 입력·공통 구간·기한 관리

- **작업**: issue-8-availability
- **작성일**: 2026-11-04
- **입력 문서**: TDD.md · PRD.md · ADR-0001-implementation-boundary.md · ADR-0002-response-storage-and-commands.md
- **진행**: 2/2 완료

## 개요

[GitHub #8](https://github.com/mskwon1/game-schedule-arrange/issues/8) 단위로 구현·검증·PR을 추적한다. 선행 이슈: #7. 계획의 수용기준을 줄이지 않는다.

## 태스크

### T08 — 가능한 시간 입력·공통 구간·기한 관리
- **상태**: [x] 완료
- **설명(Overview)**: 모집 기간 안의 가능 시간을 받고 방장이 연속 공통 구간을 확인한다.
- **산출물(Deliverable)**: AvailabilityEditor/TimeRangeField/공통 후보 목록, 회차별 제출·교집합 계산, 기간 변경·입력 기한 연장.
- **의존(Dependencies)**: T07.
- **구현 계약**: 초안/제출 저장 모델, 명령별 typed receipt, 기한 변경의 expired-only 재활성화, 전원 제출·후보 없음의 기간 변경은 ADR-0002를 따른다. T07 회귀를 유지하며 서버(T08a)와 웹(T08b)의 전체 기준 통과 후 완료 처리한다.
- **웹 재개**: 사용자가 추가 검토 1회를 허용했고 보완된 웹 계약은 3라운드 PASS다. 기존 서버 명령을 사용하는 FullCalendar·직접 입력·방장 관리·요청 링크를 구현한다. 정확한 초 단위 ISO와 교차 시간대 저장을 실제 브라우저로 검증한다.
- **웹 구현 검증**: main과 별도 verifier가 각각 117개 단위/PG·49개 Chromium 및 전체 게이트 통과, 독립 소스 APPROVE. PR #35의 CI 성공과 main `0a4c4bb` 병합을 확인해 1/1 완료로 기록한다.
- **서버 검증**: T08a는 독립 구현 검증 2라운드 PASS와 소스 재리뷰 APPROVE다. 실제 PG 표적 18개·전체 114개·기존 Chromium 32개 및 타입/린트/build/production/migration/bundle 검사를 통과했다. 웹 AC가 남아 전체 태스크와 이슈는 완료 처리하지 않는다.
- **수용기준(Acceptance)**:
  - [x] 30분 구간을 드래그와 직접 입력으로 추가·수정·삭제·제출한다. 기간 밖·잘못된 경계를 서버에서 거절하고 초안과 제출 수를 구분한다.
  - [x] 모든 현재 참가자가 제출한 뒤 필요한 연속 시간 이상의 교집합만 표시한다. 서로 떨어진 구간을 합산해 연속 가능 시간으로 판단하지 않는다.
  - [x] 기본 24시간 기한의 초과는 미응답으로 남고 방장은 연장/취소할 수 있다. 기본 정책대로 기한 초과 제출은 연장 후 허용한다.
  - [x] 공통 시간이 없어 기간을 바꾸면 전원 재요청과 이전 회차 무효화가 동작한다. 저장 실패는 초안을 보존하고 오래된 회차의 제출은 차단한다.
  - [x] 회원의 요청 카드와 DM 링크가 해당 공고의 현재 시간 입력 화면으로 연결된다. 한국 시간·월요일 시작·날짜 경계를 시험한다.
- **참조(References)**: 이 폴더 TDD §1–11 · PRD AC1–AC5 · ADR-0001. 원래 소유 범위는 전체 계획의 T08.
- **범위 밖(Out of scope)**: 일정 제안·동의·최종 확정, 사람별 Premium 리소스 뷰.
- **팁(Tips)**: 초안 저장과 서버 제출은 구분한다. 정확한 입력 경계·정규화 테스트는 실제 기간·플레이 시간 값으로 작성한다.
- **회귀 검증**: TDD §9의 AC1–AC5별 사례와 공통 명령 사례를 실행한다. 빈 제출/미응답, 다른 payload receipt 거부·동시 처리·외부 rollback, expired-only 재활성화와 delivered/한도 보존, 기간 변경의 draft-only 승계와 제출 초기화를 독립 verifier가 실제 PG로 확인한다.
- **작업자 경계 검증**: 일시 중지·unsupported·leased 요청의 만료 갱신과 상태/lease/cycle 보존, leased snapshot 이후 기한 변경의 전송 전 재검증을 실제 PG + 대역 Discord로 확인한다. terminal 실패·발송 완료는 유지한다.

## 검증 (Task List가 TDD를 완전히 덮는가)

- [x] TDD §1–11과 PRD AC 전체가 이 작업의 구현·독립 검증에 포함된다.

## 2026-11-14 후속 수정

- [x] ADR-0003 및 PRD 추가 요구의 독립 계획 검토 (R2 PASS).
- [x] 공유 연속 길이 검사와 서버 제출 원자성·오류 안내 구현. 초안/빈 응답/exact replay 유지.
- [x] 웹 즉시 안내·제출 차단 및 기존 없음 확인 경로 유지. 디자인 계약 동기화.
- [x] 실제 DB 회귀·브라우저 길이/빈 제출 시험, typecheck/lint/build/design/운영 smoke, 독립 구현 검토와 PR CI 통과 후 병합.

PR [#53](https://github.com/mskwon1/game-schedule-arrange/pull/53)은 최신 head `3dae379`의 [CI 43589363068](https://github.com/mskwon1/game-schedule-arrange/actions/runs/43589363068)에서 서버 365/365·브라우저 118/118(재시도/불안정 시험 없음) 및 타입/린트/빌드/production 검사를 통과하고 main `f80f420b795bab80a0140dfa4c4501d4f4b149f7`에 병합됐다. 이슈 #8의 후속 수정을 완료했다. 실제 D03 거절·재조율 등 잔여 제공자 시험은 해당 작업에서 계속 추적한다.
