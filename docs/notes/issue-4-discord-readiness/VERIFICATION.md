# 검증 기록 — T04 / #4

## 연결 확정 흐름 구체화

- 독립 researcher는 Discord HTTP 계약을, architect `t04_link_boundary_advice`는 Better Auth 1.7.16 배포 소스의 실제 호출 순서를 확인했다. 최종 intent 상태안은 architect CLEAR다. 이는 실제 연결·수신 성공 주장이 아니다.
- 구체화 문서 독립 검증 1라운드 `t04_refined_notes_verifier`: **FAIL**. validation/finalize의 허용 상태와 after hook의 intent 출처가 충분히 엄격하지 않았고 README/PRD 색인에 새 문서가 빠졌다.
- validation은 `started → validated` 및 같은 ID의 validated 재호출만 허용하고, finalize는 validated 또는 완전히 일치하는 completed no-op만 허용하도록 명시했다. callback은 변경될 수 있는 cookie 대신 자기 OAuth server context의 intent를 사용한다. 새 시도로 대체된 이전 callback과 검증 전 finalize 거부를 시험 계약에 추가했다.
- README 문서 표와 PRD 결정 로그에 ADR-0002/API-RESEARCH를 연결했다. 수정본은 새 verifier가 확인한다. 원래 T04b 실제 DM 기준은 그대로 미완료다.
- 새 독립 verifier `t04_refined_notes_verifier_2`의 2라운드는 **PASS**다. 상태별 허용 전이·callback의 server context 출처·배포 소스 create/update 후크·문서 색인과 README/INDEX 일치를 확인했다. 문서 범위 미해결 사항은 없다.

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T04의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
- 템플릿 섹션, README 메타, INDEX 상태·요약·날짜, 링크, ADR 대안·되돌리기를 확인했다. 미래 코드 경로는 구현 예정으로 구분했다.
- `git diff --check` 통과. 디자인 기준 생성 검사도 부모 세션에서 통과했다.

## 구현 검증

아직 수행하지 않았다. 이 문서의 PASS는 계획 검토이며 앱 기능, 실제 제공자 연동, PR 병합을 의미하지 않는다. 구현 후 실행 명령·결과와 독립 verifier·코드 리뷰를 추가한다.

## 제공자 설정 전 실행 범위 검토

- 2026-11-04, 독립 verifier `provider_split_notes_verifier`, 1라운드 **PASS**.
- 기존 전체 계획 TDD §3에 따라 a(로컬 구현/자동 검증)와 b(실제 제공자 확인)를 나눴다. PRD 원래 AC는 수정하지 않았다. a PR은 Refs로 연결하고 b까지 완료하기 전에는 이슈를 닫지 않는다.
- 외부 HTTP만 대역 처리하며 제품의 인증·수신 필수 조건은 유지한다. 설정이 없을 때 가짜 성공을 허용하지 않는다.
- T03의 Better Auth 1.7.16 소스에서 Kakao subject, no-email explicit Discord link, 자동 연결 거부와 기존 Discord 로그인 거부 hook, server OAuth context를 실제 확인했다.
- 원래 실제 Kakao/Discord/Steam 검증은 여전히 미실행이다.

## 구현 중 계약 명시

- 기존 현재 연결·일회용 확인 요구를 구현하면서 GET의 무소비, 확인 버튼 POST, 동의 철회와 challenge 무효화의 원자성, 늦은 HTTP 결과의 challenge/revision 경계를 TDD에 명시했다. 원래 수용기준이나 인증 방식을 바꾸지 않으며 독립 구현 검증에 포함한다.

## Discord 중심 계획 전환

현재 PRD/TDD/TASKS는 #20에서 변경됐다. 위의 과거 PASS는 당시 Kakao/별도 연결 계약에 한정된다. 새 목표의 구현·실제 연동 검증은 미실행이다. 변경 전 원문은 history/에 보존한다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.
