# 검증 기록 — T09 / #9

## 2026-11-05 구현 계약 구체화

main이 T08 서버 병합 `136b857`을 기준으로 ADR-0002/TDD/TASKS/WEB-CONTRACT를 작성했다. 별도 explore의 실제 schema·명령·조회·migration 경계 확인과 architect의 기한/시작 복구 권고를 반영했다. 새 제안 테이블과 화면은 아직 없으며 T08 전체 병합과 별도 문서 PASS 전 구현하지 않는다. 아래 과거 판정은 새 구체화의 PASS가 아니다.

기한을 시작까지 제한하고 이유를 표시하는 기본안, 기한/시작 뒤에도 명시적 reject로 재조율하는 기본안은 사용자 개별 확정 발언과 구분해 PRD/ADR에 기록했다. 미응답을 자동 동의·제외·취소하지 않는 요구는 유지한다.

- 새 문서 [1라운드](findings/plan-verification-r1.md)는 FAIL이다. events.phase·포인터·전이 뒤 반환/receipt 표와 누락된 직접 회귀시험을 추가했다. 웹 계약과 메타의 일치는 확인됐다. 보완 후 새 verifier의 2라운드를 진행하며 ADR0002는 아직 Proposed다.
- 새 `t09_contract_verifier_r2`의 [2라운드](findings/plan-verification-r2.md)는 **PASS**다. phase/포인터/전이 뒤 결과와 R1이 지적한 모든 직접 PG 회귀 기준이 해소됐다. main은 ADR0002 상태만 Accepted로 바꾸고 계획 상태를 유지한다. T08 전체 병합 후 실제 UI/API와 다시 대조하고 구현한다.

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T09의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

2026-11-05 명시적 재개 후 실제 소스와 시험을 작성했다. 아래는 최종 독립 판정 전 실행 근거다. 실제 제공자 발송과 PR 병합을 뜻하지 않는다.

- 별도 acceptance 담당: 실제 PostgreSQL `pnpm test` 19개 파일/132개 시험 PASS, typecheck/lint/diff check PASS. [추가 수용시험 근거](findings/proposal-acceptance.md).
- 웹 담당: 실제 Server Functions·PostgreSQL을 사용하는 제안 E2E 7개 및 전체 E2E 56개 PASS. 추가 시간대·권한 경계와 배포 빌드를 확인한 뒤 독립 verifier에게 넘긴다.
- [소스 검토](findings/source-review-resume.md): 첫 REQUEST CHANGES 이후 snapshot 조회·strict ISO·취소 terminal 표시를 수정했고 재검토 APPROVE다.
- 최종 `t09_final_verifier_r1`의 [1라운드 판정](findings/implementation-verification-r1.md)은 **FAIL**이다. 실제 132/56 시험·타입·린트·빌드·production smoke·디자인·bundle 게이트는 통과했지만, 교차 시간대의 저장값·hydration 전 잠금·응답자/terminal 접근·알림 이력 보존/복원 제외·경합의 정확한 결과를 직접 입증하지 못했다. 구현 담당이 해당 시험을 보강하고 새 verifier의 2라운드로 확인한다. 통과 전 완료 처리하거나 커밋하지 않는다.
- 보강 후 별도 `t09_final_verifier_r2`가 137개 서버/59개 브라우저와 전체 게이트를 실행했다. 최종 판정 전에 동시 탈퇴 시험의 잘못된 기대값을 확인했다. 확정 뒤 탈퇴하면 과거 확정 안내 행은 남을 수 있으므로 전체 행을 항상 2개로 단정할 수 없다. 구현 담당이 현재 수신 대상과 과거 이력을 나누고 실제 worker의 탈퇴자 발송 차단 및 두 실행 순서를 직접 입증하도록 수정한다. R2는 초기 지적·실행 결과를 보존하고 수정본을 다시 검증한 뒤 최종 판정한다.

## 구현 최종 판정 — 2026-11-05

- 새 `t09_final_verifier_r2`: [최종 PASS](findings/implementation-verification-r2.md). R1의 직접 증거 누락을 보완했고, R2에서 발견한 전체 알림 행 개수의 잘못된 기대값은 구현 담당이 수정한 뒤 검증자가 다시 실행했다. 두 라운드의 지적과 수정 경로를 보존한다.
- 최종 소스: 실제 PostgreSQL 20개 파일/138개 시험, 보정된 경계 시험 6개, 타입·린트·diff 검사 PASS. 동일 앱 코드의 브라우저 59개·빌드·production smoke·디자인 동기화·public bundle 경계 검사 PASS.
- 외부 Discord HTTP는 대역이며 실제 제공자 전달 성공을 주장하지 않는다. 캘린더/24h·1h 리마인더는 T10, 확정 시간 변경은 T12다. PR 병합/CI 근거는 확인 후 기록한다.

## 과거 계획 전환

#20의 Discord 단일 신원·완성형 웹 계약과 현재 문서 변경을 독립 검토 대상으로 추가한다. 이전 문서 PASS를 이번 변경의 검증으로 간주하지 않는다. 앱 구현은 재개하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 구현 선행조건 충족

T08 서버와 웹이 PR #34/#35로 main `0a4c4bb`에 병합됐고 별도 구현 verifier의 117/49 실행을 통과했다. 검토된 T09 계획을 `246aa43`으로 rebase하고 구현 브랜치 `feature/issue-9-proposal-consent`를 만들었다. 기존 ADR-0002 본문과 제품 계약은 바꾸지 않았다. 실제 T08의 시간 편집/변환/route/Server Functions 경로와 연결 지점을 확인했다. T09 앱·DB 실행 결과는 후속으로 별도 기록한다.

## PR / CI

- 구현 커밋 `1d59ca7`, 봇 비교 기록 `025849e`, [PR #38](https://github.com/mskwon1/assemble/pull/38). 정확한 최신 head의 GitHub CI를 확인한 뒤 병합한다.

- 최종 CI [41982974605](https://github.com/mskwon1/assemble/actions/runs/41982974605) SUCCESS는 정확한 head `6a7587105764f0856e40f8c0c2e02e9aa5fd8d37`이다. PR #38은 2026-11-05T06:53:38Z에 main `16af3b4f5f89baa0445a2de6244fdcfac0dcbafc`로 병합됐고 이슈 #9가 닫혔다.

## 2026-12-04 공통 주간 시간표

기존 방장 화면에서는 개인 달력 아래 공통 구간 목록을 확인한 뒤 별도 제안 폼에서 같은 날짜와 시작 시각을 선택했다. 새 화면은 전원이 제출하면 공통 주간 시간표를 먼저 열고 개인 편집과 방장 관리는 필요할 때 열도록 배치했다. [기존 화면](findings/common-week-before.png) · [주간 시간표](findings/common-week-desktop.png) · [360px 화면](findings/common-week-mobile.png)

격리된 PostgreSQL과 Chromium에서 입력·조회·제안·동의 관련 시험 38개를 통과했다. 2시간 게임의 금요일 21:00~자정 구간에서는 21:00, 21:30, 22:00부터 시작할 수 있었다. 일요일 23:30을 선택하면 월요일 01:30에 끝났다. 참가자는 같은 시간을 확인하고 닫을 수 있었고 전송 버튼은 방장에게만 보였다. 선택과 취소 후 제안 테이블은 비어 있었으며, 별도 시험에서 명시 전송 후 전원 동의와 응답 유실 시 동일 명령 재시도를 확인했다. [자정을 넘기는 제안 확인창](findings/common-week-confirm.png)

360px에서 시작 칸의 실측 폭과 높이가 각각 44px 이상이고 문서에 가로 넘침이 없었다. 키보드로 시작 칸을 열고 Escape로 닫으면 해당 칸으로 포커스가 돌아갔다. 입력 기한이 지난 회차에서도 방장의 유효한 제안과 개인 시간표 읽기 전용 보기를 확인했다.

[PR #159](https://github.com/mskwon1/assemble/pull/159)의 [전체 CI](https://github.com/mskwon1/assemble/actions/runs/47159185486)에서 브라우저 시험 178개와 운영 빌드 시험 1개가 통과했다. 운영 배포 후 Lambda 세 개의 코드 해시와 CloudFront의 시간표 자산을 대조했다. 운영 QA 서버의 Stardew Valley 모집은 5명 모두 제출 상태였다. 방장으로 12월 10일(목) 20:30 칸을 눌러 같은 날 22:30 종료와 응답 기한을 확인한 뒤 ‘다시 선택’을 눌렀다. 같은 시간표로 복귀하고 선택한 칸으로 키보드 포커스가 돌아왔다. 최종 전송·동의 흐름은 위의 격리된 PostgreSQL에서 검증했다.

## 2026-12-04 후속 화면 설계

독립 사전 검토 PASS. 기존 PRD·TDD·웹 계약·검증 태스크의 연결과 구현 경로를 확인했다. 종료 당시 권한 경계는 PostgreSQL에서 원본 timestamp와 참여 ID로 비교한다.

실제 PostgreSQL과 두 브라우저 세션에서 방장 자동 동의·다른 참가자 미응답, 동의 후 현황 새로고침과 확정, 거절 후 종료 당시 명단, 비참가자와 탈퇴자의 화면을 검증했다. [검증 화면](../../../src/assets/guide/agree.webp)
