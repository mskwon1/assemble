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

아직 수행하지 않았다. 이 문서의 PASS는 계획 검토이며 앱 기능, 실제 제공자 연동, PR 병합을 의미하지 않는다. 구현 후 실행 명령·결과와 독립 verifier·코드 리뷰를 추가한다.

## 현재 계획 전환

#20의 Discord 단일 신원·완성형 웹 계약과 현재 문서 변경을 독립 검토 대상으로 추가한다. 이전 문서 PASS를 이번 변경의 검증으로 간주하지 않는다. 앱 구현은 재개하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.

## 구현 선행조건 충족

T08 서버와 웹이 PR #34/#35로 main `0a4c4bb`에 병합됐고 별도 구현 verifier의 117/49 실행을 통과했다. 검토된 T09 계획을 `246aa43`으로 rebase하고 구현 브랜치 `feature/issue-9-proposal-consent`를 만들었다. 기존 ADR-0002 본문과 제품 계약은 바꾸지 않았다. 실제 T08의 시간 편집/변환/route/Server Functions 경로와 연결 지점을 확인했다. T09 앱·DB 실행 결과는 후속으로 별도 기록한다.
