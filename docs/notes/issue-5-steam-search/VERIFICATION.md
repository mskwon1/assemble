# 검증 기록 — T05 / #5

## 공식 API 계약 구체화

- 독립 researcher `steam_api_evidence`가 공개/partner 호스트와 키 종류, 페이지 매개변수, 문서가 보장하지 않는 응답 필드를 구분했다. 실제 키 요청은 하지 않았다. 응답 가정과 실제 검증 대기는 API-RESEARCH.md에 기록했다.
- 구체화 문서 1라운드 `t05_refined_notes_verifier`: **FAIL**. 전체 스캔 완료 후 다음 주기의 커서 초기화가 빠졌다.
- 완료 트랜잭션에서 요청 커서를 확인한 뒤 cursor NULL 초기화·성공 시각·다음 실행 시각을 함께 기록한다. 실패 스캔은 커서를 유지한다. 다음 주기 첫 페이지의 변경 메타 갱신을 PG 시험에 추가했다. 실제 목록 수집은 T05b로 명시했다. 수정본은 새 verifier가 확인한다.
- 새 독립 verifier `t05_refined_notes_verifier_2`의 2라운드는 **PASS**다. 실패 재개와 새 전체 스캔 구분, 완료 트랜잭션·다음 주기 시험, 실제 키 확인 범위 보존과 README/INDEX 일치를 확인했다. 문서 계약 범위 미해결 사항은 없다.

## 문서 검토

- 2026-11-04, 독립 verifier `issue2_13_notes_verifier`, 1라운드 **PASS**.
- PRD 수용기준과 전체 계획 T05의 기준이 일치한다. TDD와 TASKS가 구현·시험 범위를 소유한다.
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

## 현재 계획 전환

#20의 Discord 단일 신원·완성형 웹 계약과 현재 문서 변경을 독립 검토 대상으로 추가한다. 이전 문서 PASS를 이번 변경의 검증으로 간주하지 않는다. 앱 구현은 재개하지 않았다.

## 현재 전환 문서의 판정

[계획 변경 #20의 독립 검증](../issue-20-discord-first-plan/VERIFICATION.md)은 수정 후 새 verifier의 2라운드 PASS다. 현재 계약 문서의 검증이며 앱 구현·실제 제공자 성공·기존 미완료 조건을 완료 처리하지 않는다.
