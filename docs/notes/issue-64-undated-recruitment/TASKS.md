# Task List — 미정 모집과 설명

- **작업**: issue-64-undated-recruitment
- **작성일**: 2026-11-17
- **입력 문서**: TDD.md · PRD.md · ADR-0001-undecided-period.md
- **진행**: 4/5 완료

## 개요
T1 → T2 → T3/T4 → T5. 독립 계획 검토 후 구현하며 DB 시험은 한 실행 주체만 사용한다.

## 태스크

### T1 — 저장·타입 계약
- **상태**: [x] 완료
- **설명(Overview)**: 미정 모집과 설명을 기존 상태 흐름에 안전하게 연결한다.
- **산출물(Deliverable)**: schema/migration/journal, 기간 union, description 정규화
- **의존(Dependencies)**: 계획 PASS
- **수용기준(Acceptance)**: AC1/6: 데이터 보존·DB 불변 조건·설명 경계
- **참조(References)**: TDD §3/5/6/8/9 · PRD §7–8 · ADR-0001
- **범위 밖(Out of scope)**: 실제 Discord 전송·명령 등록, 실제 DB 초기화
- **팁(Tips)**: 기존 서버 경계·이벤트 잠금·공통 입력·에러/재시도를 재사용한다.

### T2 — 모집·기간 지정 명령
- **상태**: [x] 완료
- **설명(Overview)**: 미정 모집과 설명을 기존 상태 흐름에 안전하게 연결한다.
- **산출물(Deliverable)**: create/close/join/set-period/reopen, DTO·server wrapper, 통합/경합 시험
- **의존(Dependencies)**: T1
- **수용기준(Acceptance)**: AC1–4: 기존 receipt·방장·회차/요청 정확히 한 번
- **참조(References)**: TDD §4–9 · PRD §7–8 · ADR-0001
- **범위 밖(Out of scope)**: 실제 Discord 전송·명령 등록, 실제 DB 초기화
- **팁(Tips)**: 기존 서버 경계·이벤트 잠금·공통 입력·에러/재시도를 재사용한다.

### T3 — 웹 생성·설명·기간 대기 화면
- **상태**: [x] 완료
- **설명(Overview)**: 미정 모집과 설명을 기존 상태 흐름에 안전하게 연결한다.
- **산출물(Deliverable)**: 공통 textarea·생성·목록/상세·기간 지정 dialog·소비자 분기와 E2E
- **의존(Dependencies)**: T1/T2 인터페이스 확정
- **수용기준(Acceptance)**: AC1/3/5: 미정 생성→대기→기간 지정→입력 범위
- **참조(References)**: TDD §5/7/8/9 · PRD §7–8 · ADR-0001
- **범위 밖(Out of scope)**: 실제 Discord 전송·명령 등록, 실제 DB 초기화
- **팁(Tips)**: 기존 서버 경계·이벤트 잠금·공통 입력·에러/재시도를 재사용한다.

### T4 — Discord 호환과 안내
- **상태**: [x] 완료
- **설명(Overview)**: 미정 모집과 설명을 기존 상태 흐름에 안전하게 연결한다.
- **산출물(Deliverable)**: optional 생성 옵션·설명·미정 표시·대기 안내·로컬 명령/알림 시험
- **의존(Dependencies)**: T1/T2 인터페이스 확정
- **수용기준(Acceptance)**: AC2/5: 가짜 날짜·조기 요청·설명 멘션 없이 처리
- **참조(References)**: TDD §5/7/8/9 · PRD §7–8 · ADR-0001
- **범위 밖(Out of scope)**: 실제 Discord 전송·명령 등록, 실제 DB 초기화
- **팁(Tips)**: 기존 서버 경계·이벤트 잠금·공통 입력·에러/재시도를 재사용한다.

### T5 — 통합 검증·기록·PR
- **상태**: [~] 진행중
- **설명(Overview)**: 미정 모집과 설명을 기존 상태 흐름에 안전하게 연결한다.
- **산출물(Deliverable)**: 디자인/요구/아키텍처 갱신, 전체 회귀·독립 검토·CI·main·데이터 보존 migration
- **의존(Dependencies)**: T2–T4
- **수용기준(Acceptance)**: AC1–6: 검증 통과·main 반영·기록 완료
- **참조(References)**: TDD §1–11 · PRD §7–8 · ADR-0001
- **범위 밖(Out of scope)**: 실제 Discord 전송·명령 등록, 실제 DB 초기화
- **팁(Tips)**: 기존 서버 경계·이벤트 잠금·공통 입력·에러/재시도를 재사용한다.

## 검증 (Task List가 TDD를 완전히 덮는가)
- [x] AC1↔T1/T2/T3, AC2↔T2/T4, AC3/4↔T2/T3, AC5↔T3/T4, AC6↔T1/T5.
- [x] TDD §1–2/10–11은 전체 범위, §3–8은 T1–T4, §9는 T1–T5 검증으로 연결한다.
