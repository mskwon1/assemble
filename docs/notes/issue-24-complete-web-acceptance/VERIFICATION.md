# 검증 기록

계획 변경 #20의 독립 문서 검토 대상이다. 아직 현재 변경본의 판정은 없으며 앱 구현·실제 제공자 검증은 수행하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 2026-11-13 캘린더 시험 신뢰성 보완

범위는 `tests/e2e/reschedule.spec.ts`의 목표 월 이동이다. 구현자가 독립된 CI 모드 서버에서 retries=0으로 대상 흐름 10/10, 캘린더·재조율 11/11을 실행했다. 타입 검사와 diff 검사도 통과했다. [상세 명령·관찰](findings/calendar-readiness.md). 독립 검증과 PR CI 결과는 아래에 추가한다. W01 전체 완료나 과거 CI 원인 재현을 의미하지 않는다.

독립 구현 검증 R1 **PASS**: [판정·실행 근거](findings/calendar-verification-r1.md). verifier가 동일한 격리 DB에서 변경 E2E 1/1(retries=0), 타입·린트·diff 검사를 다시 통과했다. 검토 중 발견한 구현 기록의 오래된 “미실행” 문장만 실행 근거에 맞춰 정정했다.

## PR #45 CI 실패 — 보완 중

[run 43338404975](https://github.com/mskwon1/game-schedule-arrange/actions/runs/43338404975)의 `0fbccab` 검증은 타입·린트·backend·build·production 통과, 브라우저 90 passed/1 failed/1 flaky였다. `availability-calendar.spec.ts:12` 공통 시간 표시가 실패했다. deep-link 시험 timeout과 SSR/client 제목 공백 불일치도 관찰됐다. PR은 병합하지 않았으며 재현·최소 수정과 후속 독립 검증이 필요하다. 상세 근거는 `findings/calendar-ci-repair.md`에 후속 기록한다.

## CI 보완의 독립 구현 검증

[구현 R1](findings/calendar-ci-verification-r1.md)은 **FAIL**이다. 초기 렌더 불일치는 해결했지만 늦게 mount한 달력에 모바일 기본 보기와 초기 focused range가 적용되지 않는 회귀가 발견됐다. 최초 360/390/430px 일별 보기·1280px 주별 보기와 초기 focused range 적용 회귀를 추가한 뒤 새 verifier의 R2를 거친다. 구현자 관련 19/19 통과는 이 누락을 대체하지 않는다.

[구현 R2](findings/calendar-ci-verification-r2.md)는 **PASS**다. verifier가 초기 360/390/430px 일별 보기와1280px 주별 보기, 공통 시간과 hydration 검사를 retries=0으로 5/5 실행했다. 타입·린트·build·production·design·diff 검사도 통과했다. 구현자의 관련 29/29 증거는 [CI 보완 기록](findings/calendar-ci-repair.md)에 있다. 확정 캘린더의 별도 hydration 경고와 전체 W01은 남아 있으며 최신 PR CI를 다시 확인한다.

## 전체 로컬 검증 착수 게이트

[문서 R1](findings/web-plan-verification-r1.md)은 필수 진입점별 화면폭 증거가 불명확해 FAIL이었다. 화면/상태 전체 표, 실제 시험 파일명, 44px 측정 규칙과 캡처 경로를 보완한 뒤 새 verifier의 [문서 R2](findings/web-plan-verification-r2.md)가 PASS했다. 앱 기능 완료 판정은 아니다.

## PR #45 병합 근거

[CI run 43343673756](https://github.com/mskwon1/game-schedule-arrange/actions/runs/43343673756)의 head `1392161`에서 서버253/253·브라우저96/96이 통과했다(실패·flaky 보고 없음). PR #45를 main `039c6c762b9be57e3583aec51175beadc75a535e`에 병합했다. W01 전체 수용 검증은 후속이다.

## W01 전체 검사에서 확인한 추가 결함

44px 가로·세로 검사에서 확정 캘린더의 월 보기 버튼 폭이 약40.7px인 결함을 확인해 기존 touch-min 토큰으로 최소 너비를 보완한다. 확정 캘린더 FullCalendar NowTimer의 서버/브라우저 aria-current 차이도 관찰해 초기 client-ready mount로 보완한다. 이는 캡처 도구의 caret style 경고와 다른 실제 앱 결함이다. 최종 소스·전체 실행·독립 verifier 결과를 확인하기 전 W01 완료로 세지 않는다.

## 최종 통합 기준

D01 PR #46이 CI 서버293/293·브라우저96/96으로 통과해 main `8d9b61a`에 병합됐다. W01 미커밋 변경33개는 stash와 SHA-256 목록으로 보존한 뒤 해당 main으로 기준을 옮겼으며 모두 byte 동일함을 확인했다. 최종 독립 verifier는 이 통합 기준에서 전체 서버/브라우저 검사를 수행한다.

## 전체 구현 독립 검증 R1 — FAIL

[판정 기록](findings/web-implementation-verification-r1.md). 통합 서버38파일293개, 타입·린트·build·production·design 검사는 통과했고 브라우저 last-run은 passed였다. 그러나 실제4폭 측정에서 가능 시간 달력의 이전/다음42×36px, 오늘51.77×36px, 일/주38.89×36px이44×44기준에 미달했다. 기존 자동검사가 라이브러리 버튼을 빠뜨렸으므로 CSS와 해당 실측 회귀를 보완한 후 새 verifier R2를 거친다. 브라우저 실행 개수는 최종 R2의 보존된 리포트로 확정한다.

## R1 보완 후 작성자 검증

FullCalendar v7의 실제 버튼은 해시가 붙은 fc-classic 클래스이므로 기존 fc-button/fc-header-toolbar 선택자로는 크기를 제어하지 못했다. 달력 root 안의 button에 touch-min 토큰을 적용하고, 실제 라이브러리 버튼을 네 폭에서 모두 측정하도록 회귀를 보강했다. 범위 끝의 비활성 이동 버튼도 크기는 항상 검사하고 활성 버튼만 trial click한다. 최종 캡처 실행21/21, 실패·skip·flaky0이며 W01 PNG18개를 갱신했다. 타입·린트·build·design·diff 검사도 통과했다. 최종 독립 R2는 통합 서버/브라우저 리포트를 별도 파일에 보존한다.

## 전체 구현 독립 검증 R2 — FAIL / 병합 보류

[최종 판정](findings/web-implementation-verification-r2.md). 서버38파일293개와 정적·production·design 검사는 통과했다. 보존된 브라우저 JSON은117통과/1실패이며 대상 재현도6통과/1실패였다. `availability-calendar.spec.ts:90`의 드래그 이동 후 저장 구간 검증이 같은 방식으로 실패한다. 실제 앱 회귀인지 시험 좌표/타이밍 문제인지는 입증되지 않았으므로 어느 쪽으로도 단정하지 않는다. 44px 보완과21개 반응형 검사는 통과했지만 전체 W01 완료나 병합 근거로 대체하지 않는다. 정식2라운드 한도에 따라 수정안·캡처·실패 근거를 보존하고 W01을 보류한다.

## 사용자 재개 요청 — 별도 원인 확인 주기

main `0210991`의 새 작업 트리에 기존 수정 파일6개를 SHA-256 동일하게 복사했다. 이전 작업 트리/실패 근거/bundle은 보존한다. 새로운 진단은 동일 fixture와 브라우저로 기준 버전과 수정안을 비교하며, 원인이 입증되기 전 앱 회귀/시험 문제 중 어느 쪽으로도 판정하지 않는다.

## 드래그 보완 v2 작성자 대상 검증

- 툴바 전용 selector만 적용:27/28, 기존 이동 저장 실패 유지. 실패를 숨기지 않고 후보를 기각했다.
- 전용 selector와 실제 height528 prop: 드래그1/1 및 availability+W01 acceptance28/28, retry0. 타입·lint·build·design 검사 통과.
- 일반 sandbox의 전체 서버 실행은 loopback EPERM으로 실패해 회귀 근거로 사용하지 않는다. 승인된 격리 DB lease 반환 후 elevated 실행으로 전체 검증한다.
- 이 결과는 아직 전체 W01 통과나 독립 검증을 뜻하지 않는다.

## 드래그 보완 v2 전체 작성자 회귀

- 승인된 IPv6 격리 DB에서 baseline14개 마이그레이션 재구성:2/2.
- 서버 전체:38files293/293 (38.27s), `/private/tmp/w01-v2-author-backend.log`.
- 브라우저 전체:118/118, skipped0/flaky0/retry0 (1.6m), `/private/tmp/w01-v2-author-browser.json` 및 `.log`.
- 현재 height528·toolbar scope·546px 준비 영역 수정까지 포함한 소스이며 독립 구현 검토는 아직 진행 전이다.

## 드래그 보완 v2 독립 구현 R1 — PASS

[독립 보고서](findings/v2-implementation-verification-r1.md): fresh migration2/2, backend293/293, browser118/118 retry0/flaky0, 타입·lint·build·production·design·diff PASS. 360/1280 최신 화면을 시각 확인했다. 이전 FAIL 기록은 보존하며 이 새 주기의 검증 결과로 PR을 진행한다. 실제 기기·배포·Discord 실연동은 각각 후속 범위다.

PR #48 CI43361178631: 서버293/293·브라우저118/118, flaky/retry 표기 없음. main b9c38e0 병합 확인. CI 로그는 `/private/tmp/w01-pr48-ci.log`.
