# 검증 기록 — T06 / #6

## 작업자 경계 구체화

- 독립 architect `t06_worker_boundary_advice`는 공통 handler/lease/provider 제어를 기록하기 전에는 BLOCK으로 판단했다. T06의 테스트 전용 handler, production unknown-kind 거부, T04 직접 확인 DM의 hash-only 경계, 동적 recipient snapshot, cycle 전체 deadline과 대상별 nonce를 보완한 계약은 CLEAR로 확인했다.
- 새 문서 검증 1라운드 `t06_refined_notes_verifier`: **FAIL**. paused_binding을 실제로 재평가할 주체와 상태 전이가 빠졌고 missed_after_reconnect의 상태/사유 구분이 불명확했다.
- runner의 매 polling 재평가가 미래/보류 작업을 잠그고 현재 연결 확인 후 상태·revision을 원자적으로 갱신하도록 명시했다. 늦은 재확인은 cancelled 상태의 missed_after_reconnect code로 종료한다. 확인 전 보류·제때 확인·늦은 확인·worker 자체 지연을 실제 PG 시험에서 구분한다. 새 verifier 확인 전 ADR-0002는 Proposed로 둔다.

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T06의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

아직 수행하지 않았다. 이 문서의 PASS는 계획 검토이며 앱 기능, 실제 제공자 연동, PR 병합을 의미하지 않는다. 구현 후 실행 명령·결과와 독립 verifier·코드 리뷰를 추가한다.

- 새 독립 verifier `t06_refined_notes_verifier_2`의 2라운드는 **PASS**다. runner의 재평가 소유권·원자적 상태 전이·확인 시각과 worker 지연 구분, 실제 PG 시험 계약을 확인했다. ADR-0002를 Accepted로 전이했다. 이 판정은 문서 검토이며 작업자 기능·실발송 완료가 아니다.

## 현재 계획 전환

#20의 Discord 단일 신원·완성형 웹 계약과 현재 문서 변경을 독립 검토 대상으로 추가한다. 이전 문서 PASS를 이번 변경의 검증으로 간주하지 않는다. 앱 구현은 재개하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## T06 구현과 독립 점검 — 2026-11-05

- T05a 검증 커밋에서 구현을 시작했다. 해당 PR #30은 main `a53496cb983537bf054624e040c49ea576629797`로 병합됐다. T06 공개 전에는 이 main 위에 T06 변경만 정리한다.
- 초기 backend의 전체 50개 시험/타입·린트·build 성공은 당시 두 outbox 시험만 포함했다. 이것을 AC3/AC5의 전체 근거로 사용하지 않고 실제 PG 회귀를 별도 구현한다.
- 독립 코드 리뷰는 readiness 재평가 호출, 만료 작업 처리, global429 헤더, 복구 명령 유효성, 실제 HTTP cycle 집계와 종료 신호 전달의 보완을 요구했다. source 수정을 진행하고 새 회귀로 확인한다. 이 단계는 구현 검증 PASS가 아니다.
- 추가 실제 PG 회귀에서 준비 상태가 바뀌지 않은 retry 작업의 대기 시각이 앞당겨짐을 재현했다. 같은 수신자의 변경 세대만 늦은 재확인 규칙을 적용하도록 명확히 했고, backoff 보존·만료 lease·재큐잉 한도와 실제 기본 worker 종료 경로를 함께 보완한다.
- UI executor는 본인의 안전한 실패 코드/시각만 조회하는 server function과 설정 안내를 추가했다. 타입·린트·build·diff와 실제 PG/브라우저 2/2를 통과했다. ready 상태는 실패 이력과 별도로 유지한다. 이 근거는 UI slice이며 이후 전체 통합 검증을 대신하지 않는다.
- 추가 회귀는 앱 transport를 직접 대역하는 대신 실제 Discord client와 제어된 외부 HTTP를 사용하도록 보강한다. 느린 Steam과 만기 DM은 실제 동기화/runner/PG를 조합해 지연을 측정한다. 최종 독립 verifier와 코드 리뷰 판정은 이후 기록한다.

### 고정 소스 리뷰와 추가 회귀

- 후속 리뷰에서 만료 leased 작업, 발송 batch 중단, 복구 명령의 cycle/늦은 재확인 경계와 안전한 failure DTO를 보완했다. 401 복구가 global429 기한을 없애지 않도록 수정하고 worker 로그는 고정된 안전 문구만 사용한다.
- 마지막 source 리뷰 `t06_notification_code_review`: **APPROVE**, 남은 지적 0개. 대상/세대가 바뀐 retry 대기 시각 보존, 이미 중단된 signal 처리, 미래 handler cancel/defer 저장과 예약 시각 경계까지 대조했다. 이 리뷰는 DB/브라우저 최종 실행을 대신하지 않는다.
- 회귀 executor는 추가 PG/worker **27/27**, 전체 타입·린트·diff 검사를 통과했다. 대부분의 상태 시험은 실제 PG와 주입한 Discord 인터페이스를 사용한 서비스 단위 근거다. AC5는 실제 PG·실제 Discord client·실제 Steam 동기화 함수를 조합하고 외부 HTTP만 대역해 한 페이지를 보류한 동안 DM 최초 시도가 예정 후 1분 안에 기록됨을 확인했다. 모든 시험을 실제 HTTP 통합으로 표현하지 않는다.
- 현재 소스를 고정하고 별도 `t06_notification_verifier_r1`이 전체 수용기준과 실행 게이트를 검증한다.

### 독립 구현 검증 1라운드 — PASS

- `t06_notification_verifier_r1`이 AC1–AC5 전체를 직접 대조해 **PASS**로 판정했다. 전용 PostgreSQL의 11개 파일 **75/75**, CI 방식 전체 브라우저 **25/25**, 타입·린트·디자인 생성·diff·build/production smoke가 모두 통과했다.
- 자격증명을 비운 production을 두 번 시작해 경로/asset을 확인했다. 컴파일된 worker의 test DB `--once`와 SIGTERM 종료, 실제 CLI의 provider reset 및 부적격 requeue 거부를 실행했다. migration 0000–0005와 snapshot/저널·빈 DB/재실행을 확인했다.
- lease 복구/늦은 결과 무시, 실제 HTTP 밖 transaction, 6회 cycle, 제공자 제한과 credential reset의 분리, 현재 수신자·동의 세대, 늦은 확인·미래 재평가·retry 보존, 안전한 본인 실패 화면과 AC5의 실제 PG/HTTP 경계 조합을 확인했다. 직접 제어 HTTP로 global429 header와 소수 2.5초 해석도 확인했다.
- 브라우저 출력에서 pg/PostgreSQL URL/outbox/Node crypto/bot token/Discord API 표식을 찾지 못했다. 실제 자격증명은 사용하지 않았고, provider registry는 T07 전까지 비어 있다. 실제 Steam/Discord b 검증 성공으로 기록하지 않는다.
- 최초 sandbox의 DB/IPC 접근은 EPERM이었으나, 전용 DB55433과 로컬 IPC 접근으로 같은 검사를 다시 실행해 통과했다. 자동 승인 거절이나 앱 결함으로 취급하지 않는다.

## PR #31 병합

- 공개 전 T06 커밋을 T05 squash main 위로 옮겼고 전후 tree `648c9bb5971e6f1caa5f4cae824d83236b879a4a`가 같아 검증된 소스를 보존했다.
- 정확한 head `50fb73d6ae253bc23f18f4f97026ee01a3a8b947`의 [CI 41876171452](https://github.com/mskwon1/game-schedule-arrange/actions/runs/41876171452)가 성공했다. PR #31은 squash `ab4e2f5d3c38c650039d2857e7fe8e0ebb3f90c2`로 main에 병합됐다. T06 로컬 수용기준과 병합을 완료했으며 제품별 실제 알림은 다음 업무에서 연결한다.

- 병합된 검증 build를 별도 localhost snapshot으로 반영하고 개발 DB에 추가 migration 0005만 적용했다. `/status` 200과 비로그인 `/settings` 로그인 이동을 확인했다. 실제 발송 worker는 시작하지 않았고 기존 회원/세션/동의 자료는 유지했다.
