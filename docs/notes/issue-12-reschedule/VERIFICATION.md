# 검증 기록 — T12 / #12

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T12의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

아직 수행하지 않았다. 이 문서의 PASS는 계획 검토이며 앱 기능, 실제 제공자 연동, PR 병합을 의미하지 않는다. 구현 후 실행 명령·결과와 독립 verifier·코드 리뷰를 추가한다.

## 현재 계획 전환

#20의 Discord 단일 신원·완성형 웹 계약과 현재 문서 변경을 독립 검토 대상으로 추가한다. 이전 문서 PASS를 이번 변경의 검증으로 간주하지 않는다. 앱 구현은 재개하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 2026-11-05 구체화 문서 독립 검토

- 독립 verifier `t12_plan_verifier_r1`, 1라운드 **PASS (착수 조건 있음)**. PRD AC1–AC4 ↔ TDD §6/§9 ↔ TASKS ↔ WEB-CONTRACT의 전이·충원 경합·exact receipt·이력 보존·기한/알림 무효화·웹 검증 연결을 확인했다.
- scoped `git diff --check`, ADR-0001 원문 비교, README 6줄 메타와 INDEX 요약/상태/날짜, 상대 링크가 통과했다. ADR-0002의 입력 제한은 사용자가 별도 확정한 값과 구분한 작성자 기본안이다.
- T09 PR #38의 소스와 138개 PG/59개 브라우저 시험 기록을 근거로 검토했다. 이번 문서 검토에서 앱 시험을 다시 실행한 것은 아니다.
- ADR-0002는 상태 줄만 Accepted로 변경했다. 기존 Accepted ADR-0001 본문은 그대로 유지했다.
- **남은 착수 조건**: T10a/T11 병합 후 실제 helper와 충원·finalizer API를 대조한다. 이 PASS는 T12 앱 동작·제공자 발송·PR 병합 완료를 뜻하지 않는다.

## 착수 조건 충족 — 최종 병합 소스

2026-11-05 T11 PR #40 병합 main `167b294fe1f892fc0fa8206bad226bdd8e7c5581`에서 독립 explore `t12_source_alignment`와 main이 실제 source/계약을 대조했다. 최초 제안의 교집합 검사 재사용 금지, 3개 kind 전체의 이전 알림 취소/lease 경계, current final ID·동일 event 잠금, 공통 ScheduleTimeFacts와 별도 변경 폼의 경계를 TDD에 기록했다. 기존 독립 조건부 PASS의 남은 소스 대조 조건을 충족했다. 새 제품 결정 또는 Accepted ADR 본문 변경은 없다. 앱 구현은 이 확인 뒤 시작한다.

## 구현 착수와 초기 시험

- 백엔드 명령·알림 무효화와 웹 dialog를 별도 executor가 구현했다. main이 고정 loopback `55433/game_schedule_test`에서 최초 PG 2/2를 직접 통과했다. 이것은 전체 수용기준 검증이 아니며 전체 상태/경합/웹 시험을 별도 보강 중이다.
- 초기 child 실행은 시험 초기화의 삭제를 우려한 자동 승인 검토로 거절됐다. main은 compose의 tmpfs 전용 시험 DB와 강제 DB명·포트 가드를 대조하고, read-only로 members=0/events=0/non_fixture_users=0을 확인한 뒤 명시한 시험 명령의 승인을 받아 실행했다. 실제 개발 DB 55432나 개인 환경 설정은 읽거나 변경하지 않았다.

## 구현 담당 검증과 소스 검토

- 최초 소스 검토는 REQUEST CHANGES였다. UI command ID에 ISO 밀리초의 마침표가 포함돼 서버 검증을 통과하지 못했고, stale 응답의 최신 상태 안내와 응답 기한 표시가 빠져 있었다. 작성자가 UUID/입력 fingerprint 재시도, T12 전용 stale·시간 오류, 최신 상태 링크와 예상 KST 기한을 수정했고 재검토는 SOURCE APPROVE다. 이후 main의 shared 메시지 대조에서 T09 pending 제안 문구를 보존하도록 내부 stale 문자열을 T12 전용으로 좁혔다.
- 백엔드 작성자 시험은 전용 PG 17/17, 전체 25개 파일 182/182다. 실제 blocked PID를 확인한 충원/변경 순서 경합, 3종 이전 알림 worker HTTP=0, 6개 회복 가능 상태와 lease 무효화, 정확한 기한/리마인더 경계, 재시도·rollback·재조율 초안 보존을 확인했다. 상세는 findings/backend-tests.md에 둔다.
- main은 현재 소스로 typecheck/lint/build/production smoke/design check와 공개 bundle의 Node/DB 경계 검사를 통과했다. 이후 전용 오류 문자열만 좁힌 변경은 작성자가 다시 typecheck/lint/diff를 통과했고 최종 독립 검증에서 빌드를 다시 확인한다.
- 최초 브라우저 시험의 client만 2099년인 시계 설정은 서버의 실제 기한과 어긋났다. 테스트 작성자가 이를 제거하고 현재 KST를 기준으로 미래 날짜를 계산하는 fixture로 교체했다. selector 오류도 실제 화면의 계약에 맞춰 수정했다. 변경 후 전용 브라우저 5/5를 통과했으며 전체 회귀와 독립 검증은 진행 중이다.

## 최종 작성자 검증 근거

main은 `/private/tmp/t12-final-e2e.exit`의 0과 로그의 **77 passed (57.0s)**를 직접 읽었다. 실제 생성 규칙인 KST 월요일~월요일 7일 기간과 동적 미래 날짜를 사용한 최종 시험이다. 전용 5/5, 전체 77/77, 최종 타입·린트·diff PASS가 작성자 근거이며, 독립 verifier의 판정과 구분한다. main은 360px의 변경 전/후 일정과 native dialog 스크롤로 확인 버튼에 도달하는 캡처를 직접 확인했다. 원 작업 공간의 기존 파일 SHA256 60/60도 변함없다.

## 독립 구현 검증 R1 — PASS

`t12_implementation_verifier_r1`의 [상세 판정](findings/implementation-verification-r1.md)을 main이 읽었다. 독립 실행의 실제 PG 17/17·전체 182/182, 전용 브라우저 5/5·전체 77/77와 타입/린트/build/production/design/diff/public-bundle 검사가 모두 통과했다. PRD AC1–AC4의 로컬 구현 증거 누락은 없다. E2E의 기존 ResizeObserver/router 경고와 의도적인 응답 유실 오류 출력은 남아 있으며 zero-warning 실행이나 외부 제공자 발송 성공으로 확대하지 않는다.

## PR 연결

검증한 구현을 `30385db`로 커밋하고 개인 origin에 PR #42를 만들었다. 이 PR 연결을 포함한 최종 head의 CI 성공을 확인한 뒤 병합한다. 현재 작업 상태는 리뷰다.

## 병합 확인

최종 head `8618c60308e1ffa273c0400ca87ab930de483701`의 CI 42013001649 SUCCESS 뒤 PR #42를 2026-11-05T10:50:23Z에 main `9bdb22d4d59ddb6ea1d4fde6a5eabd2c80124ff5`로 병합했다. GitHub #12는 10:50:25Z CLOSED로 전환됐음을 확인했다. README/INDEX/TASKS를 완료로 맞췄다.
