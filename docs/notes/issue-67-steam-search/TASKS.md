# Task List — 한글 검색과 Steam 인기도

- **작업**: issue-67-steam-search
- **작성일**: 2026-11-17
- **입력 문서**: TDD.md · PRD.md · ADR-0001-steam-popularity.md
- **진행**: 4/4 완료

## 개요
계획 독립 검토 후 T1/T2/T3를 계약 기준으로 병렬 구현하고 T4를 직렬 검증한다.

## 태스크

### T1 — 메타데이터·공식 인기 수집
- **상태**: [x] 완료
- **설명(Overview)**: 메타데이터·공식 인기 수집.
- **산출물(Deliverable)**: schema/migration/seed/API/lease/worker/CLI/수집 시험
- **의존(Dependencies)**: 계획 PASS
- **수용기준(Acceptance)**: AC3/5
- **참조(References)**: PRD §7–8 · TDD §3–6/8–9 · ADR-0001
- **범위 밖(Out of scope)**: 실제 Discord 등록/전송, 운영 DB 초기화
- **팁(Tips)**: DB 시험은 단독 사용하고 기존 데이터·서버 경계를 보존한다.

### T2 — 공통 검색과 Discord 선택
- **상태**: [x] 완료
- **설명(Overview)**: 공통 검색과 Discord 선택.
- **산출물(Deliverable)**: SQL search/DTO/validator/자동완성/통합 시험
- **의존(Dependencies)**: T1 계약
- **수용기준(Acceptance)**: AC1/2/4
- **참조(References)**: PRD §7–8 · TDD §5–9 · ADR-0001
- **범위 밖(Out of scope)**: 실제 Discord 등록/전송, 운영 DB 초기화
- **팁(Tips)**: DB 시험은 단독 사용하고 기존 데이터·서버 경계를 보존한다.

### T3 — 웹 자동 검색과 한글 표시
- **상태**: [x] 완료
- **설명(Overview)**: 웹 자동 검색과 한글 표시.
- **산출물(Deliverable)**: GamePicker/공통 스타일/브라우저 시험
- **의존(Dependencies)**: T2 DTO 계약
- **수용기준(Acceptance)**: AC4
- **참조(References)**: PRD §7–8 · TDD §5/7/9 · ADR-0001
- **범위 밖(Out of scope)**: 실제 Discord 등록/전송, 운영 DB 초기화
- **팁(Tips)**: DB 시험은 단독 사용하고 기존 데이터·서버 경계를 보존한다.

### T4 — 회귀·독립 검증·PR·로컬 반영
- **상태**: [x] 완료
- **설명(Overview)**: 회귀·독립 검증·PR·로컬 반영.
- **산출물(Deliverable)**: 전체 검사/문서/CI/main/보존 migration/실제 Steam 조회
- **의존(Dependencies)**: T1–T3
- **수용기준(Acceptance)**: AC1–5
- **참조(References)**: PRD §7–8 · TDD §1–11 · ADR-0001
- **범위 밖(Out of scope)**: 실제 Discord 등록/전송, 운영 DB 초기화
- **팁(Tips)**: DB 시험은 단독 사용하고 기존 데이터·서버 경계를 보존한다.

## 검증 (Task List가 TDD를 완전히 덮는가)
- [x] PRD AC1/2↔T2, AC3↔T1, AC4↔T2/T3, AC5↔T1/T4.
- [x] TDD §1–2/10–11↔T4, §3–6/8↔T1/T2, §7↔T2/T3, §9↔T1–T4.

### 운영 후속 #145

- [x] AC1·AC2의 한글 정규화와 결과 순서를 DB·Discord에서 검증했다. [운영 결과](HANGUL-145.md)

## 2026-12-05 웹 검색 연속 페이지

- [ ] 실 DB fixture로 10→20→마지막, 동률·마지막 페이지, 키보드와 스크롤, 실패 후 재시도, 검색어 변경 중 늦은 응답, 양쪽 검색 진입점과 Discord 회귀를 검증한다.

## 2026-12-05 전체 카탈로그 한국 상점명

- [ ] 실제 상점 응답·원제 동일·누락·중복·재시도·재개와 한글/영문 검색을 검증한다. 적용 전후 동접 관리 행 수가 같고 운영 전체 스냅샷 처리 건수가 일치하는지 확인한다.

## 2026-12-05 리뷰 수를 활용한 검색 순위

- [ ] 리뷰가 많은 접두 후보가 중간 부분 일치보다 먼저 뜨고, 한글 상점명·수기 별칭·영문과 빈 검색이 모두 동작하는지 확인한다. 실데이터 viscera 순위와 전체 카탈로그 수집 건수를 확인한다.

## Discord 게임 후보 표시

- [x] 한글·원제와 비 Steam 게임 검색의 표시명 및 실제 선택값을 검증한다.
