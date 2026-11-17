# Task List — 입력 UX 개선

- **작업**: issue-61-input-ux
- **작성일**: 2026-11-17
- **입력 문서**: TDD.md · PRD.md · ADR-0001-input-controls.md
- **진행**: 5/5 완료

## 개요
T1 → T2/T3 → T4 → T5. 이슈 #58 실제 검증은 재개하지 않는다.

## 태스크

### T1 — 공통 입력 기반
- **상태**: [x] 완료
- **설명(Overview)**: 공통 입력 기반으로 입력 부담을 줄이고 기존 계약을 지킨다.
- **산출물(Deliverable)**: 신규 inputs/*, 스타일, 의존성, KST 경계 검증
- **의존(Dependencies)**: 계획 독립 검토 PASS
- **수용기준(Acceptance)**: AC1–3/5/6의 공통 계약과 경계값
- **참조(References)**: TDD §3–8 · PRD §8 · ADR-0001
- **범위 밖(Out of scope)**: Discord 실제 검증, DB/API 변경
- **팁(Tips)**: 기존 KST/오류/초안 계약과 디자인 토큰을 재사용한다.

### T2 — 모집·게임 검색 적용
- **상태**: [x] 완료
- **설명(Overview)**: 모집·게임 검색 적용으로 입력 부담을 줄이고 기존 계약을 지킨다.
- **산출물(Deliverable)**: parties/new의 controlled 기간→선택 종류 payload 어댑터, game-picker, 관련 E2E
- **의존(Dependencies)**: T1
- **수용기준(Acceptance)**: AC1/4: 프리셋·스테퍼·키보드·검색 경합
- **참조(References)**: TDD §5–7/9 · PRD §8 · ADR-0001
- **범위 밖(Out of scope)**: Discord 실제 검증, DB/API 변경
- **팁(Tips)**: 기존 KST/오류/초안 계약과 디자인 토큰을 재사용한다.

### T3 — 시간 조율 적용
- **상태**: [x] 완료
- **설명(Overview)**: 시간 조율 적용으로 입력 부담을 줄이고 기존 계약을 지킨다.
- **산출물(Deliverable)**: availability-editor/proposal-ui/reschedule-dialog, parties_.$eventId.availability.tsx와 parties_.$eventId.proposals.$proposalId.tsx의 각각 DeadlinePicker(미래/제안시작 상한 검증 보존), 관련 E2E
- **의존(Dependencies)**: T1
- **수용기준(Acceptance)**: AC2/3/6: 범위 손실 없음·기간·기한·초안·제출
- **참조(References)**: TDD §4–7/9 · PRD §8 · ADR-0001
- **범위 밖(Out of scope)**: Discord 실제 검증, DB/API 변경
- **팁(Tips)**: 기존 KST/오류/초안 계약과 디자인 토큰을 재사용한다.

### T4 — 디자인·통합 회귀
- **상태**: [x] 완료
- **설명(Overview)**: 디자인·통합 회귀으로 입력 부담을 줄이고 기존 계약을 지킨다.
- **산출물(Deliverable)**: DESIGN/component 문서, 검사 로그, 실제 스크린샷
- **의존(Dependencies)**: T2/T3
- **수용기준(Acceptance)**: AC5/6 및 AC1–4 회귀 전체 통과
- **참조(References)**: TDD §8–9 · PRD §8 · ADR-0001
- **범위 밖(Out of scope)**: Discord 실제 검증, DB/API 변경
- **팁(Tips)**: 기존 KST/오류/초안 계약과 디자인 토큰을 재사용한다.

### T5 — 독립 검증·PR 병합
- **상태**: [x] 완료
- **설명(Overview)**: 독립 검증·PR 병합으로 입력 부담을 줄이고 기존 계약을 지킨다.
- **산출물(Deliverable)**: VERIFICATION, PR/CI, README/INDEX 상태
- **의존(Dependencies)**: T4
- **수용기준(Acceptance)**: AC1–6 독립 검토, CI PASS 및 main 반영
- **참조(References)**: TDD §9–11 · PRD §8 · ADR-0001
- **범위 밖(Out of scope)**: Discord 실제 검증, DB/API 변경
- **팁(Tips)**: 기존 KST/오류/초안 계약과 디자인 토큰을 재사용한다.

## 검증 (Task List가 TDD를 완전히 덮는가)
- [x] TDD §1–2는 전체, §3–8은 T1–3, §9는 T1–5, §10–11은 T5가 확인한다.
- [x] AC1↔T1/T2, AC2↔T1/T3, AC3↔T1/T3, AC4↔T2, AC5↔T1/T4, AC6↔T3/T4/T5.

## 완료 근거

PR #62 → main `556fe4b` (2026-11-17). 최종 CI 서버 403/403, Chromium E2E 136/136 PASS, 재시도 없음. 독립 검토와 배포 WebKit 5/5 PASS. 세부 근거는 VERIFICATION.md와 findings/validation.md를 따른다.
